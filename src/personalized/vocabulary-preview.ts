import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import {
  RetrievalService,
  normalizeReferenceTerm,
} from '../retrieval/retrieval.service';
import { DevUserGuard, type PersonalizedRequest } from './dev-user.guard';
import { ContentLlmProvider } from './contents/content-llm.provider';
import { isRecord } from './contents/content-validation';
import { fields, extraKey } from './lexical';
import { CreateVocabularyWordDto } from './vocabulary.dto';
import { VocabularyService } from './vocabulary.service';
import { VocabularyRepository } from './vocabulary.repository';
import { extractTerms } from './vocabulary-extraction';
import {
  VOCABULARY_EXCEL_MAX_BYTES,
  type VocabularyExcelFile,
  type VocabularyImportRow,
} from './vocabulary-excel';
export function terms(input: unknown) {
  if (!Array.isArray(input) || !input.length || input.length > 100)
    throw new BadRequestException('EXPECTED_1_TO_100_TERMS');
  const unique = new Map<string, string>();
  for (const raw of input as unknown[]) {
    if (typeof raw !== 'string') throw new BadRequestException('INVALID_TERM');
    const word = raw.normalize('NFKC').trim().replace(/\s+/gu, ' ');
    if (
      !word ||
      [...word].length > 200 ||
      /@|https?:/i.test(word) ||
      Array.from(word).some((character) => character.charCodeAt(0) <= 0x1f)
    )
      throw new BadRequestException('INVALID_TERM');
    if (!unique.has(word.toLowerCase())) unique.set(word.toLowerCase(), word);
  }
  return [...unique.values()];
}
export function validateEnrichment(raw: unknown, words: string[]) {
  if (
    !isRecord(raw) ||
    Object.keys(raw).length !== 1 ||
    !Array.isArray(raw.items) ||
    raw.items.length !== words.length
  )
    throw new BadGatewayException('INVALID_ENRICHMENT');
  return raw.items.map((item: unknown, i) => {
    if (
      !isRecord(item) ||
      item.word !== words[i] ||
      Object.keys(item).length !== fields.length + 1 ||
      fields.some(
        (k) =>
          item[k] !== null &&
          (typeof item[k] !== 'string' ||
            !item[k].trim() ||
            item[k].length > 2000),
      )
    )
      throw new BadGatewayException('INVALID_ENRICHMENT');
    const dto = plainToInstance(CreateVocabularyWordDto, item);
    if (validateSync(dto).length)
      throw new BadGatewayException('INVALID_ENRICHMENT');
    return dto;
  });
}
type Preview = {
  owner: string;
  set: string;
  expires: number;
  rows: VocabularyImportRow[];
};
type PreviewItem = {
  row: number;
  existing: boolean;
  ready: boolean;
  suggestion: CreateVocabularyWordDto;
  referenceCandidates: string[];
  verified: boolean;
};
@Injectable()
export class VocabularyPreview {
  private pending = new Map<string, Preview>();
  constructor(
    private words: VocabularyService,
    private repo: VocabularyRepository,
    private rag: RetrievalService,
    private llm: ContentLlmProvider,
  ) {}
  async preview(owner: string, set: string, body: unknown) {
    if (!isRecord(body) || Object.keys(body).length !== 1)
      throw new BadRequestException('EXPECTED_TERMS');
    const input = terms(body.terms);
    const current = new Map(
      (await this.words.listWords(owner, set)).map((w) => [
        w.word.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase(),
        w,
      ]),
    );
    const mock = this.llm.availability().mode === 'mock';
    const rows: VocabularyImportRow[] = [];
    const items: PreviewItem[] = [];
    for (let offset = 0; offset < input.length; offset += 10) {
      const chunk = input.slice(offset, offset + 10);
      const jobs = chunk.map((word) => {
        const existing = current.get(word.toLowerCase());
        const details = existing?.lexical_details;
        const missing = fields.filter(
          (k) =>
            !(k === 'meaning' || k === 'word_type' || k === 'example'
              ? existing?.[k]
              : details?.[k]) &&
            !Object.keys(details?.extra_columns ?? {}).some(
              (label) => extraKey(label) === k,
            ),
        );
        const hits = this.rag
          .search({ keywords: [word] })
          .filter((h) => h.exactKeywords.length)
          .slice(0, 2);
        const glossary = hits
          .map((h) => h.reference.glossary?.[normalizeReferenceTerm(word)])
          .find(Boolean);
        return {
          word,
          missing,
          referenceIds: hits.map((h) => h.reference.id),
          context: hits.map((h) => h.reference.excerpt),
          glossary,
        };
      });
      const raw = mock
        ? {
            items: jobs.map(({ word, glossary: g }) => ({
              word,
              ...Object.fromEntries(fields.map((k) => [k, null])),
              meaning: g?.meaning ?? null,
              word_type: g?.partOfSpeech ?? null,
              example: g?.example ?? null,
              example_translation: g?.exampleTranslation ?? null,
            })),
          }
        : await this.llm.vocabulary(
            jobs.map(({ word, missing, context }) => ({
              word,
              missing,
              context,
            })),
            fields,
          );
      const result = validateEnrichment(raw, chunk);
      result.forEach((dto, i) => {
        const job = jobs[i],
          before = current.get(dto.word.toLowerCase());
        for (const k of fields)
          if (!job.missing.includes(k) || !dto[k]) delete dto[k];
        const ready =
          !!(before?.meaning?.trim() || dto.meaning) &&
          Object.keys(dto).length > 1;
        const row = offset + i + 1;
        items.push({
          row,
          existing: !!before,
          ready,
          suggestion: dto,
          referenceCandidates: job.referenceIds,
          verified: false,
        });
        if (ready)
          rows.push({
            row,
            word: dto,
            lexical_details: {
              ipa_us: dto.ipa_us ?? null,
              ipa_uk: dto.ipa_uk ?? null,
              extra_columns: {},
            },
          });
      });
    }
    const expires = Date.now() + 600000;
    for (const [id, p] of this.pending)
      if (p.expires <= Date.now() || (p.owner === owner && p.set === set))
        this.pending.delete(id);
    if (this.pending.size >= 100)
      throw new BadRequestException('PREVIEW_CAPACITY');
    const previewId = randomUUID();
    this.pending.set(previewId, { owner, set, expires, rows });
    return {
      previewId,
      expiresAt: new Date(expires).toISOString(),
      isMock: mock,
      items,
    };
  }
  async confirm(owner: string, set: string, body: unknown) {
    if (
      !isRecord(body) ||
      typeof body.previewId !== 'string' ||
      !Array.isArray(body.rows) ||
      !body.rows.length ||
      body.rows.length > 100 ||
      Object.keys(body).length !== 2
    )
      throw new BadRequestException('EXPECTED_PREVIEW_AND_ROWS');
    const p = this.pending.get(body.previewId);
    if (!p || p.owner !== owner || p.set !== set || p.expires <= Date.now())
      throw new NotFoundException('PREVIEW_NOT_FOUND');
    const selected = p.rows.filter((r) =>
      (body.rows as unknown[]).includes(r.row),
    );
    if (selected.length !== body.rows.length)
      throw new BadRequestException('INVALID_PREVIEW_ROWS');
    const result = await this.repo.importWords(owner, set, selected, 'fill');
    if (!result) throw new NotFoundException();
    this.pending.delete(body.previewId);
    return {
      imported_count:
        selected.length - result.updated - result.duplicates.length,
      updated_count: result.updated,
      duplicate_count: result.duplicates.length,
    };
  }
}
@Controller('api/personalized/sets/:id')
@UseGuards(DevUserGuard)
export class PreviewController {
  constructor(
    private service: VocabularyPreview,
    private words: VocabularyService,
  ) {}
  @Post('enrichment/preview') @HttpCode(200) preview(
    @Req() r: PersonalizedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.service.preview(r.userId, id, body);
  }
  @Post('enrichment/confirm') @HttpCode(200) confirm(
    @Req() r: PersonalizedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.service.confirm(r.userId, id, body);
  }
  @Post('extract')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: VOCABULARY_EXCEL_MAX_BYTES, files: 1, fields: 0 },
    }),
  )
  async extract(
    @Req() r: PersonalizedRequest,
    @Param('id') id: string,
    @UploadedFile() file?: VocabularyExcelFile,
  ) {
    await this.words.getSet(r.userId, id);
    return { terms: terms(await extractTerms(file)) };
  }
}
