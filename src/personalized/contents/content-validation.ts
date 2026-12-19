import { BadGatewayException } from '@nestjs/common';
import { normalizeReferenceTerm } from '../../retrieval/retrieval.service';
import { readingGenres } from './content.types';
import type {
  GeneratedBody,
  GenerationInput,
  RagReference,
  TranscriptText,
  ValidatedContent,
} from './content.types';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(value, key))
  ) {
    throw new BadGatewayException('LLM trả học liệu sai cấu trúc.');
  }
  return value;
}

function text(value: unknown, max: number): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    [...value.trim()].length > max
  ) {
    throw new BadGatewayException(
      'LLM trả học liệu có trường văn bản không hợp lệ.',
    );
  }
  return value.trim();
}

function english(value: unknown, max: number): string {
  const result = text(value, max);
  if (
    !/[a-z]+/i.test(result) ||
    !normalizeReferenceTerm(result).includes(' ')
  ) {
    throw new BadGatewayException('LLM chưa trả đủ nội dung tiếng Anh.');
  }
  return result;
}

function includesTerm(text: string, term: string): boolean {
  const normalized = normalizeReferenceTerm(term);
  return normalized.length > 0 && ` ${text} `.includes(` ${normalized} `);
}

function transcript(value: unknown): TranscriptText[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 24) {
    throw new BadGatewayException('Transcript cần từ 2 đến 24 lượt nói.');
  }
  const lines = value.map((line: unknown) => {
    const data = record(line, ['speaker', 'text', 'translation']);
    return {
      speaker: text(data.speaker, 60),
      text: english(data.text, 1000),
      translation: text(data.translation, 1500),
    };
  });
  if (
    new Set(
      lines.map((line) => normalizeReferenceTerm(line.speaker)).filter(Boolean),
    ).size < 2
  ) {
    throw new BadGatewayException('Hội thoại cần ít nhất hai người nói.');
  }
  const labels = new Map<string, string>();
  for (const { speaker } of lines) {
    const key = normalizeReferenceTerm(speaker);
    if (!key || (labels.has(key) && labels.get(key) !== speaker))
      throw new BadGatewayException('Inconsistent speaker');
    labels.set(key, speaker);
  }
  return lines;
}

function verifySources(
  sourceUses: unknown,
  passages: string[],
  input: GenerationInput,
) {
  if (!Array.isArray(sourceUses) || sourceUses.length > input.sources.length) {
    throw new BadGatewayException('Danh sách nguồn LLM trả về không hợp lệ.');
  }
  const references: RagReference[] = [];
  const evidenceList: ValidatedContent['validation']['sourceUses'] = [];
  for (const item of sourceUses as unknown[]) {
    const data = record(item, ['referenceId', 'evidence']);
    const referenceId = text(data.referenceId, 100);
    const evidence = text(data.evidence, 500);
    const normalized = normalizeReferenceTerm(evidence);
    const source = input.sources.find(
      (candidate) => candidate.reference.reference_id === referenceId,
    );
    if (
      !source ||
      references.some((ref) => ref.reference_id === referenceId) ||
      !passages.some((passage) => includesTerm(passage, evidence)) ||
      !source.keywords.some((keyword) => includesTerm(normalized, keyword))
    ) {
      throw new BadGatewayException(
        'Không xác minh được bằng chứng trích nguồn trong học liệu.',
      );
    }
    references.push(source.reference);
    evidenceList.push({ referenceId, evidence });
  }
  return { references, evidenceList };
}

export function validateGeneratedContents(
  raw: unknown,
  input: GenerationInput,
  isMockContent: boolean,
  usage?: { inputTokens: number; outputTokens: number },
): ValidatedContent[] {
  const { items } = record(raw, ['items']);
  if (!Array.isArray(items) || items.length !== input.count) {
    throw new BadGatewayException('LLM trả sai số học liệu được yêu cầu.');
  }
  const seen = new Set<string>();
  return items.map((item: unknown) => {
    const reading = input.activityType === 'reading';
    const data = record(
      item,
      reading
        ? ['title', 'genre', 'passage', 'translation', 'sourceUses']
        : ['title', 'transcriptLines', 'sourceUses'],
    );
    const title = text(data.title, 200);
    let contentText: string[];
    let activityBody: Partial<GeneratedBody>;
    if (reading) {
      const genre = readingGenres.find((item) => item === data.genre);
      if (!genre) {
        throw new BadGatewayException('Thể loại Reading không hợp lệ.');
      }
      const passage = english(data.passage, 6000);
      activityBody = {
        genre,
        passage,
        translation: text(data.translation, 9000),
      };
      contentText = [passage];
    } else {
      const transcriptLines = transcript(data.transcriptLines);
      activityBody = { transcriptLines };
      contentText = transcriptLines.map((line) => line.text);
    }

    const normalized = contentText.map(normalizeReferenceTerm);
    const key = normalized.join(' ');
    if (seen.has(key)) throw new BadGatewayException('Duplicate content');
    seen.add(key);
    const covered = input.words.filter((word) =>
      normalized.some((passage) => includesTerm(passage, word.term)),
    );
    const targets = input.words.filter((word) => word.role === 'target');
    const coveredTargets = covered.filter((word) => word.role === 'target');
    const percentage = targets.length
      ? (coveredTargets.length * 100) / targets.length
      : null;
    if (
      percentage !== null &&
      input.minCoveragePercent !== undefined &&
      coveredTargets.length * 100 < targets.length * input.minCoveragePercent
    ) {
      throw new BadGatewayException(
        `Học liệu dùng ${coveredTargets.length}/${targets.length} từ mục tiêu, chưa đạt ${input.minCoveragePercent}% đã lưu trong phiên.`,
      );
    }
    const { references, evidenceList } = verifySources(
      data.sourceUses,
      normalized,
      input,
    );
    return {
      type: reading ? 'reading' : 'dialogue',
      part: input.targetParts.length === 1 ? input.targetParts[0] : null,
      title,
      body: {
        ...activityBody,
        topic: input.topic,
        difficulty: input.difficulty,
        targetParts: input.targetParts,
        references,
        coverageWords: [...new Set(covered.map((word) => word.term))],
        isMockContent,
      },
      validation: {
        generation: {
          version: 'toeic-v2',
          provider: isMockContent ? 'mock' : 'openai',
          retrieval: references.length
            ? 'cited'
            : input.sources.length
              ? 'unused'
              : 'no_match',
          coveredReviewWordIds: covered
            .filter((w) => w.role === 'review')
            .map((w) => w.id),
          usage,
        },
        targetWordCount: targets.length,
        coveredTargetWordIds: coveredTargets.map((word) => word.id),
        coveragePercent:
          percentage === null ? null : Math.round(percentage * 100) / 100,
        minCoveragePercent: input.minCoveragePercent ?? null,
        sourceUses: evidenceList,
      },
    };
  });
}
