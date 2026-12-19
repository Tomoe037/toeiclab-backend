import { details, lexicalKeys, mergeWord } from './lexical';
import { SubscriptionService } from '../subscription/subscription.service';
import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, QueryFailedError, Repository } from 'typeorm';
import type { PartAssessment } from './vocabulary-analysis.service';
import {
  CreateVocabularySetDto,
  CreateVocabularyWordDto,
  UpdateVocabularySetDto,
  UpdateVocabularyWordDto,
} from './vocabulary.dto';
import {
  VocabularyPartMapping,
  VocabularySet,
  VocabularyWord,
} from './vocabulary.entities';
import type { VocabularyLexicalDetails } from './vocabulary.entities';
import type { VocabularyImportRow } from './vocabulary-excel';

export type DeleteVocabularyResult =
  'deleted' | 'not-empty' | 'referenced' | null;

@Injectable()
export class VocabularyRepository {
  constructor(
    @InjectRepository(VocabularySet)
    private readonly sets: Repository<VocabularySet>,
    private readonly plans: SubscriptionService,
  ) {}

  listSets(userId: string): Promise<VocabularySet[]> {
    return this.sets.find({
      where: { user_id: userId },
      order: { id: 'DESC' },
    });
  }

  createSet(
    userId: string,
    dto: CreateVocabularySetDto,
  ): Promise<VocabularySet> {
    return this.sets.manager.transaction(async (m) => {
      if (this.plans.enabled) await this.plans.lock(m, userId);
      await this.plans.inventory(m, userId, 'sets', 1);
      const repo = m.getRepository(VocabularySet);
      return repo.save(
        repo.create({
          user_id: userId,
          title: dto.title,
          topic: dto.topic ?? null,
          source: 'manual',
        }),
      );
    });
  }

  findSet(userId: string, id: string): Promise<VocabularySet | null> {
    return this.sets.findOneBy({ id, user_id: userId });
  }

  findSetWithAnalysis(userId: string, id: string, sets = this.sets) {
    return sets
      .createQueryBuilder('vocabulary_set')
      .leftJoinAndSelect('vocabulary_set.words', 'vocabulary_word')
      .leftJoinAndSelect('vocabulary_word.part_mappings', 'part_mapping')
      .where('vocabulary_set.id = :id AND vocabulary_set.user_id = :userId', {
        id,
        userId,
      })
      .orderBy('vocabulary_word.id', 'ASC')
      .addOrderBy('part_mapping.part', 'ASC')
      .getOne();
  }

  findOwnedWord(userId: string, id: string): Promise<VocabularyWord | null> {
    return this.sets.manager.getRepository(VocabularyWord).findOneBy({
      id,
      set: { user_id: userId },
    });
  }

  replaceSetAnalysis(
    userId: string,
    id: string,
    assess: (term: string) => PartAssessment[],
  ): Promise<VocabularySet | null> {
    return this.withOwnedSet(userId, id, async (sets, set) => {
      const words = sets.manager.getRepository(VocabularyWord);
      const setWords = await words.findBy({ set_id: set.id });
      if (!setWords.length) {
        set.words = [];
        return set;
      }

      const mappings = sets.manager.getRepository(VocabularyPartMapping);
      const rows = setWords.flatMap((word) =>
        assess(word.word).map((assessment) => ({
          ...assessment,
          word_id: word.id,
        })),
      );
      await mappings
        .createQueryBuilder()
        .delete()
        .where(
          'word_id IN (SELECT id FROM vocabulary_words WHERE set_id = :setId)',
          {
            setId: set.id,
          },
        )
        .execute();
      await mappings.save(rows, { chunk: 500, reload: false });
      await words.update({ set_id: set.id }, { analysis_status: 'ready' });
      return this.findSetWithAnalysis(userId, set.id, sets);
    });
  }

  updateSet(userId: string, id: string, dto: UpdateVocabularySetDto) {
    return this.withOwnedSet(userId, id, (sets, set) =>
      sets.save(sets.merge(set, dto)),
    );
  }

  deleteSet(userId: string, id: string): Promise<DeleteVocabularyResult> {
    return this.handleDelete(
      this.withOwnedSet(userId, id, async (sets, set) => {
        const words = sets.manager.getRepository(VocabularyWord);
        if (await words.existsBy({ set_id: set.id })) {
          return 'not-empty';
        }

        await sets.delete(set.id);
        return 'deleted';
      }),
    );
  }

  async listWords(
    userId: string,
    id: string,
  ): Promise<VocabularyWord[] | null> {
    const set = await this.sets
      .createQueryBuilder('vocabulary_set')
      .leftJoinAndSelect('vocabulary_set.words', 'vocabulary_word')
      .where('vocabulary_set.id = :id AND vocabulary_set.user_id = :userId', {
        id,
        userId,
      })
      .orderBy('vocabulary_word.id', 'ASC')
      .getOne();

    return set?.words ?? null;
  }

  addWord(
    userId: string,
    id: string,
    dto: CreateVocabularyWordDto,
  ): Promise<VocabularyWord | 'duplicate' | null> {
    return this.withOwnedSet(userId, id, async (sets, set) => {
      const result = await this.insertWord(
        sets.manager.getRepository(VocabularyWord),
        set.id,
        dto,
      );
      if (result !== 'duplicate')
        await this.plans.inventory(sets.manager, userId, 'vocabulary', 0);
      return result;
    });
  }

  importWords(
    userId: string,
    id: string,
    rows: VocabularyImportRow[],
    mode: 'skip' | 'update' | 'fill' = 'skip',
  ) {
    return this.withOwnedSet(userId, id, async (sets, set) => {
      const words = sets.manager.getRepository(VocabularyWord);
      const duplicates: number[] = [];
      let updated = 0;
      const seen = new Set<string>();
      for (const entry of rows) {
        const key = entry.word.word.normalize('NFKC').toLowerCase();
        if (seen.has(key)) {
          duplicates.push(entry.row);
          continue;
        }
        seen.add(key);
        if (mode !== 'skip') {
          const existing = await words.findOneBy({
            set_id: set.id,
            word: entry.word.word,
          });
          if (existing) {
            const patch = { ...entry.word } as UpdateVocabularyWordDto;
            delete patch.word;
            delete patch.ipa;
            await words.save(
              mergeWord(
                existing,
                patch,
                mode === 'fill' ? undefined : entry.lexical_details,
                mode === 'fill',
              ),
            );
            updated++;
            continue;
          }
        }
        if (mode === 'fill' && !entry.word.meaning)
          throw new ConflictException('STALE_PREVIEW');
        const result = await this.insertWord(
          words,
          set.id,
          entry.word,
          entry.lexical_details,
        );
        if (result === 'duplicate') {
          duplicates.push(entry.row);
        }
      }

      if (rows.length > duplicates.length + updated)
        await this.plans.inventory(sets.manager, userId, 'vocabulary', 0);
      return { duplicates, updated };
    });
  }

  updateWord(
    userId: string,
    id: string,
    dto: UpdateVocabularyWordDto,
  ): Promise<VocabularyWord | 'duplicate' | null> {
    return this.withOwnedWord(userId, id, async (words, word) => {
      if (dto.word !== undefined && dto.word !== word.word) {
        if (await this.wordExists(words, word.set_id, dto.word, word.id)) {
          return 'duplicate';
        }
        word.analysis_status = 'pending';
      }

      return words.save(mergeWord(word, dto));
    });
  }

  deleteWord(userId: string, id: string): Promise<DeleteVocabularyResult> {
    return this.handleDelete(
      this.withOwnedWord<'deleted'>(userId, id, async (words, word) => {
        await words.delete(word.id);
        return 'deleted';
      }),
    );
  }

  withOwnedSet<T>(
    userId: string,
    id: string,
    operation: (
      sets: Repository<VocabularySet>,
      set: VocabularySet,
    ) => Promise<T>,
  ): Promise<T | null> {
    return this.sets.manager.transaction(async (manager) => {
      if (this.plans.enabled) await this.plans.lock(manager, userId);
      const sets = manager.getRepository(VocabularySet);
      // Acquire the set lock before changing its words or attaching them to a session.
      const set = await sets.findOne({
        where: { id, user_id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      return set === null ? null : operation(sets, set);
    });
  }

  private async withOwnedWord<T>(
    userId: string,
    id: string,
    operation: (
      words: Repository<VocabularyWord>,
      word: VocabularyWord,
    ) => Promise<T>,
  ): Promise<T | null> {
    const location = await this.sets.manager
      .getRepository(VocabularyWord)
      .findOne({
        select: { id: true, set_id: true },
        where: { id, set: { user_id: userId } },
      });
    if (!location) {
      return null;
    }

    return this.withOwnedSet(userId, location.set_id, async (sets, set) => {
      const words = sets.manager.getRepository(VocabularyWord);
      const word = await words.findOne({
        where: { id, set_id: set.id },
        lock: { mode: 'pessimistic_write' },
      });
      return word === null ? null : operation(words, word);
    });
  }

  private wordExists(
    words: Repository<VocabularyWord>,
    setId: string,
    word: string,
    excludeId?: string,
  ): Promise<boolean> {
    return words.existsBy({
      set_id: setId,
      word,
      ...(excludeId === undefined ? {} : { id: Not(excludeId) }),
    });
  }

  private async insertWord(
    words: Repository<VocabularyWord>,
    setId: string,
    dto: CreateVocabularyWordDto,
    lexicalDetails?: VocabularyLexicalDetails,
  ): Promise<VocabularyWord | 'duplicate'> {
    if (await this.wordExists(words, setId, dto.word)) {
      return 'duplicate';
    }

    return words.save(
      words.create({
        set_id: setId,
        word: dto.word,
        meaning: dto.meaning ?? null,
        ipa: dto.ipa_us ?? dto.ipa_uk ?? dto.ipa ?? null,
        word_type: dto.word_type ?? null,
        example: dto.example ?? null,
        lexical_details:
          lexicalDetails || lexicalKeys.some((k) => dto[k] !== undefined)
            ? details(null, dto, lexicalDetails)
            : undefined,
      }),
    );
  }

  private async handleDelete(
    operation: Promise<Exclude<DeleteVocabularyResult, 'referenced'>>,
  ): Promise<DeleteVocabularyResult> {
    try {
      return await operation;
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code ===
          'ER_ROW_IS_REFERENCED_2'
      ) {
        return 'referenced';
      }
      throw error;
    }
  }
}
