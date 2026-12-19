import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUnsignedBigIntId } from './unsigned-bigint-id';
import { VocabularyAnalysisService } from './vocabulary-analysis.service';
import {
  CreateVocabularySetDto,
  CreateVocabularyWordDto,
  UpdateVocabularySetDto,
  UpdateVocabularyWordDto,
} from './vocabulary.dto';
import type { VocabularyWord } from './vocabulary.entities';
import { parseVocabularyExcel } from './vocabulary-excel';
import type { VocabularyExcelFile } from './vocabulary-excel';
import type { DeleteVocabularyResult } from './vocabulary.repository';
import { VocabularyRepository } from './vocabulary.repository';

type VocabularyResource = 'set' | 'word';

@Injectable()
export class VocabularyService {
  constructor(
    private readonly repository: VocabularyRepository,
    private readonly analysis: VocabularyAnalysisService,
  ) {}

  listSets(userId: string) {
    return this.repository.listSets(userId);
  }

  createSet(userId: string, dto: CreateVocabularySetDto) {
    return this.repository.createSet(userId, dto);
  }

  async getSet(userId: string, id: string) {
    this.requireId(id, 'set');
    return this.requireFound(await this.repository.findSet(userId, id), 'set');
  }

  async updateSet(userId: string, id: string, dto: UpdateVocabularySetDto) {
    this.requireId(id, 'set');
    return this.requireFound(
      await this.repository.updateSet(userId, id, dto),
      'set',
    );
  }

  async deleteSet(userId: string, id: string): Promise<void> {
    this.requireId(id, 'set');
    this.requireDeleted(await this.repository.deleteSet(userId, id), 'set');
  }

  async listWords(userId: string, id: string) {
    this.requireId(id, 'set');
    return this.requireFound(
      await this.repository.listWords(userId, id),
      'set',
    );
  }

  async addWord(userId: string, id: string, dto: CreateVocabularyWordDto) {
    this.requireId(id, 'set');
    return this.requireUniqueWord(
      this.requireFound(await this.repository.addWord(userId, id, dto), 'set'),
    );
  }

  async importExcel(
    userId: string,
    id: string,
    file?: VocabularyExcelFile,
    mode: unknown = 'skip',
  ) {
    if (mode !== 'skip' && mode !== 'update')
      throw new BadRequestException('INVALID_IMPORT_MODE');
    await this.getSet(userId, id);
    const { rows, issues } = await parseVocabularyExcel(file);
    const { duplicates, updated } = this.requireFound(
      await this.repository.importWords(userId, id, rows, mode),
      'set',
    );

    return {
      set_id: id,
      imported_count: rows.length - duplicates.length - updated,
      updated_count: updated,
      duplicate_count: duplicates.length,
      invalid_count: issues.length,
      issues: [
        ...issues,
        ...duplicates.map((row) => ({
          row,
          code: 'duplicate',
          reason: 'Word already exists in this vocabulary set',
        })),
      ].sort((first, second) => first.row - second.row),
    };
  }

  async analyzeSet(userId: string, id: string) {
    this.requireId(id, 'set');
    const set = this.requireFound(
      await this.repository.replaceSetAnalysis(userId, id, (term) =>
        this.analysis.assess(term),
      ),
      'set',
    );
    if (!set.words.length) {
      throw new BadRequestException('Bộ từ chưa có từ vựng để phân tích.');
    }
    return this.analysis.summarize(set);
  }

  async getSetAnalysis(userId: string, id: string) {
    this.requireId(id, 'set');
    const set = this.requireFound(
      await this.repository.findSetWithAnalysis(userId, id),
      'set',
    );
    return this.analysis.summarize(set);
  }

  async enrichWord(userId: string, id: string) {
    this.requireId(id, 'word');
    const word = this.requireFound(
      await this.repository.findOwnedWord(userId, id),
      'word',
    );
    return this.analysis.suggest(word.id, word.word);
  }

  async updateWord(userId: string, id: string, dto: UpdateVocabularyWordDto) {
    this.requireId(id, 'word');
    return this.requireUniqueWord(
      this.requireFound(
        await this.repository.updateWord(userId, id, dto),
        'word',
      ),
    );
  }

  async deleteWord(userId: string, id: string): Promise<void> {
    this.requireId(id, 'word');
    this.requireDeleted(await this.repository.deleteWord(userId, id), 'word');
  }

  private requireId(id: string, resource: VocabularyResource): void {
    if (!isUnsignedBigIntId(id)) {
      throw new NotFoundException(`Vocabulary ${resource} not found`);
    }
  }

  private requireFound<T>(result: T | null, resource: VocabularyResource): T {
    if (result === null) {
      throw new NotFoundException(`Vocabulary ${resource} not found`);
    }
    return result;
  }

  private requireUniqueWord(
    result: VocabularyWord | 'duplicate',
  ): VocabularyWord {
    if (result === 'duplicate') {
      throw new ConflictException('Word already exists in this vocabulary set');
    }
    return result;
  }

  private requireDeleted(
    result: DeleteVocabularyResult,
    resource: VocabularyResource,
  ): void {
    const outcome = this.requireFound(result, resource);
    if (outcome === 'not-empty') {
      throw new ConflictException('Vocabulary set still contains words');
    }
    if (outcome === 'referenced') {
      throw new ConflictException(
        `Vocabulary ${resource} is referenced by other data`,
      );
    }
  }
}
