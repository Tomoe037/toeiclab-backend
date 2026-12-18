import { Injectable } from '@nestjs/common';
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

  async saveAudioRecord(input: {
    contentId: string;
    role: string;
    metadata: GeneratedMediaMetadata;
  }): Promise<GeneratedMedia> {
    const entity = this.media.create({
      content_id: input.contentId,
      question_id: null,
      type: 'audio',
      role: input.role,
      url: '/api/personalized/media/pending/stream',
      metadata: input.metadata,
    });
    const saved = await this.media.save(entity);
    saved.url = `/api/personalized/media/${saved.id}/stream`;
    return this.media.save(saved);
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
