import type { Settle } from '../../subscription/subscription.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GeneratedMedia } from './media.entity';
import type { GeneratedMediaMetadata } from './media.types';

@Injectable()
export class MediaRepository {
  constructor(
    @InjectRepository(GeneratedMedia)
    private readonly media: Repository<GeneratedMedia>,
  ) {}

  listByContent(userId: string, contentId: string): Promise<GeneratedMedia[]> {
    return this.ownedQuery(userId)
      .andWhere('media.content_id = :contentId', { contentId })
      .orderBy('media.id', 'ASC')
      .getMany();
  }

  findAudioByContent(
    userId: string,
    contentId: string,
    role = 'dialogue_audio',
  ): Promise<GeneratedMedia | null> {
    return this.ownedQuery(userId)
      .andWhere('media.content_id = :contentId', { contentId })
      .andWhere('media.type = :type', { type: 'audio' })
      .andWhere('media.role = :role', { role })
      .orderBy('media.id', 'DESC')
      .getOne();
  }

  findOneById(userId: string, mediaId: string): Promise<GeneratedMedia | null> {
    return this.ownedQuery(userId)
      .andWhere('media.id = :mediaId', { mediaId })
      .getOne();
  }

  async saveAudioRecord(
    input: {
      userId: string;
      contentId: string;
      role: string;
      metadata: GeneratedMediaMetadata;
    },
    settle?: Settle,
  ): Promise<GeneratedMedia> {
    return this.media.manager.transaction(async (m) => {
      const owned = await m.query<unknown[]>(
        'SELECT c.id FROM generated_contents c JOIN learning_sessions s ON s.id=c.session_id JOIN vocabulary_sets v ON v.id=s.set_id WHERE c.id=? AND s.user_id=? AND v.user_id=? FOR UPDATE',
        [input.contentId, input.userId, input.userId],
      );
      if (!owned.length) throw new NotFoundException();
      const prior = await m.getRepository(GeneratedMedia).find({
        where: {
          content_id: input.contentId,
          role: input.role,
          type: 'audio',
        },
      });
      const same = prior.find(
        (x) => x.metadata?.contentHash === input.metadata.contentHash,
      );
      if (same) {
        await settle?.(m, { tts: 0 });
        return same;
      }
      const entity = this.media.create({
        content_id: input.contentId,
        question_id: null,
        type: 'audio',
        role: input.role,
        url: '/api/personalized/media/pending/stream',
        metadata: input.metadata,
      });
      const saved = await m.save(entity);
      saved.url = `/api/personalized/media/${saved.id}/stream`;
      await settle?.(m, { tts: 1 });
      return m.save(saved);
    });
  }

  private ownedQuery(userId: string) {
    return this.media
      .createQueryBuilder('media')
      .innerJoin('media.content', 'content')
      .innerJoin('content.session', 'learning_session')
      .innerJoin('learning_session.set', 'vocabulary_set')
      .where(
        'learning_session.user_id = :userId AND vocabulary_set.user_id = :userId',
        { userId },
      );
  }
}
