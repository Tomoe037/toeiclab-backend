import type { Settle } from '../../subscription/subscription.service';
import { BadGatewayException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { LearningSession } from '../sessions/session.entities';
import { SessionRepository } from '../sessions/session.repository';
import { GeneratedContent } from './content.entity';
import type { ContentActivity, ValidatedContent } from './content.types';

type DraftType = ValidatedContent['type'];
type Counts = Record<DraftType, number>;
const contentTypes: DraftType[] = ['reading', 'dialogue'];

@Injectable()
export class ContentRepository {
  constructor(
    @InjectRepository(GeneratedContent)
    private readonly contents: Repository<GeneratedContent>,
    private readonly sessions: SessionRepository,
  ) {}

  list(userId: string, sessionId: string, activityType?: ContentActivity) {
    const types = activityType
      ? [activityType === 'reading' ? 'reading' : 'dialogue']
      : contentTypes;
    return this.ownedQuery(userId)
      .andWhere('content.session_id = :sessionId', { sessionId })
      .andWhere('content.type IN (:...types)', { types })
      .getMany();
  }

  findOne(userId: string, id: string) {
    return this.ownedQuery(userId)
      .andWhere('content.id = :id', { id })
      .andWhere('content.type IN (:...types)', { types: contentTypes })
      .getOne();
  }

  saveMissing(
    userId: string,
    sessionId: string,
    counts: Counts,
    drafts: ValidatedContent[],
    matchesSnapshot: (session: LearningSession) => boolean,
    settle?: Settle,
  ) {
    return this.sessions.withOwnedSession(
      userId,
      sessionId,
      async (sessions, locked) => {
        const repo = sessions.manager.getRepository(GeneratedContent);
        const saved = await repo.find({
          where: { session_id: sessionId, type: In(contentTypes) },
          order: { id: 'ASC' },
        });
        const missing = contentTypes.map((type) =>
          Math.max(
            0,
            counts[type] - saved.filter((item) => item.type === type).length,
          ),
        );
        if (missing.every((count) => count === 0)) {
          return saved;
        }

        const current = await this.sessions.findOne(
          userId,
          sessionId,
          sessions,
          true,
        );
        if (!current || !matchesSnapshot(current)) {
          throw new BadGatewayException(
            'Dữ liệu phiên đã thay đổi khi sinh học liệu. Hãy thử lại.',
          );
        }

        const pending = contentTypes.flatMap((type, index) =>
          drafts
            .filter((draft) => draft.type === type)
            .slice(0, missing[index]),
        );
        if (pending.length !== missing.reduce((sum, count) => sum + count, 0)) {
          throw new BadGatewayException(
            'Số học liệu cần tạo đã thay đổi. Hãy thử lại.',
          );
        }
        const added = await repo.save(
          pending.map((draft) =>
            repo.create({ ...draft, session_id: sessionId }),
          ),
        );
        if (locked.status !== 'completed') {
          await sessions.update(locked.id, { status: 'ready' });
        }
        await settle?.(sessions.manager, {
          reading: added.filter((x) => x.type === 'reading').length,
          dialogue: added.filter((x) => x.type === 'dialogue').length,
        });
        return [...saved, ...added];
      },
    );
  }

  private ownedQuery(userId: string) {
    return this.contents
      .createQueryBuilder('content')
      .innerJoinAndSelect('content.session', 'learning_session')
      .innerJoin('learning_session.set', 'vocabulary_set')
      .where(
        'learning_session.user_id = :userId AND vocabulary_set.user_id = :userId',
        { userId },
      )
      .orderBy('content.id', 'ASC');
  }
}
