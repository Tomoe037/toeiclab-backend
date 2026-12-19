import { SubscriptionService } from '../../subscription/subscription.service';
import { OnboardingRepository } from '../onboarding/onboarding.repository';
import type { Context, Evidence } from './smart';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { VocabularySet } from '../vocabulary.entities';
import { VocabularyRepository } from '../vocabulary.repository';
import { LearningSession, LearningSessionWord } from './session.entities';
import type { SessionSettings } from './session.entities';

type Draft = {
  settings: SessionSettings;
  targetWordIds: string[];
  reviewWordIds: string[];
};

@Injectable()
export class SessionRepository {
  constructor(
    @InjectRepository(LearningSession)
    private readonly sessions: Repository<LearningSession>,
    private readonly vocabulary: VocabularyRepository,
    private readonly plans: SubscriptionService,
    private readonly profiles: OnboardingRepository,
  ) {}

  create(
    userId: string,
    setId: string,
    prepare: (set: VocabularySet, ctx: Context) => Draft,
  ) {
    return this.vocabulary.withOwnedSet(userId, setId, async (sets) => {
      const set = await this.vocabulary.findSetWithAnalysis(
        userId,
        setId,
        sets,
      );
      if (!set) {
        return null;
      }

      const m = sets.manager;
      const profile = await this.profiles.read(userId, m);
      const words = await m.query<Evidence[]>(
        `SELECT CAST(w.id AS CHAR) id,CAST(COALESCE(p.revision,0) AS DOUBLE) revision,
DATE_FORMAT(r.due_at,'%Y-%m-%d %H:%i:%s') due,IF(r.due_at<DATE(UTC_TIMESTAMP()+INTERVAL 7 HOUR)-INTERVAL 7 HOUR,1,0) overdue,
(SELECT COUNT(*) FROM review_event_words i JOIN review_events e ON e.id=i.event_id WHERE i.progress_id=p.id AND e.user_id=? AND i.revision+3>p.revision AND i.rating IN ('AGAIN','HARD')) hard
FROM vocabulary_words w LEFT JOIN vocabulary_progress p ON p.word_id=w.id
LEFT JOIN review_schedules r ON r.pending_progress=p.id AND r.due_at<=UTC_TIMESTAMP()
WHERE w.set_id=? ORDER BY w.id`,
        [userId, setId],
      );
      const draft = prepare(set, {
        words,
        profile: profile.status === 'completed' ? profile.preferences : {},
        access: await this.plans.snapshot(userId, m),
      });
      const sessions = sets.manager.getRepository(LearningSession);
      const session = await sessions.save(
        sessions.create({
          user_id: userId,
          set_id: setId,
          settings: draft.settings,
          mode: draft.settings.config?.mode,
          status: 'draft',
        }),
      );
      const links = sets.manager.getRepository(LearningSessionWord);
      await links.save(
        [
          ...draft.targetWordIds.map((wordId) =>
            links.create({
              session_id: session.id,
              word_id: wordId,
              role: 'target',
            }),
          ),
          ...draft.reviewWordIds.map((wordId) =>
            links.create({
              session_id: session.id,
              word_id: wordId,
              role: 'review',
            }),
          ),
        ],
        { chunk: 500, reload: false },
      );
      return this.findOne(userId, session.id, sessions);
    });
  }

  list(userId: string) {
    return this.ownedQuery(this.sessions, userId).getMany();
  }

  findOne(
    userId: string,
    id: string,
    sessions = this.sessions,
    detail = false,
  ) {
    return this.ownedQuery(sessions, userId, detail)
      .andWhere('learning_session.id = :id', { id })
      .getOne();
  }

  async update(
    userId: string,
    id: string,
    update: (session: LearningSession) => void,
  ) {
    return this.withOwnedSession(userId, id, async (sessions, row) => {
      update(row);
      await sessions.save(row);
      return this.findOne(userId, id, sessions);
    });
  }

  async withOwnedSession<T>(
    userId: string,
    id: string,
    operation: (
      sessions: Repository<LearningSession>,
      row: LearningSession,
    ) => Promise<T>,
  ): Promise<T | null> {
    const location = await this.sessions.findOne({
      select: { id: true, set_id: true },
      where: { id, user_id: userId, set: { user_id: userId } },
    });
    if (!location) {
      return null;
    }

    return this.vocabulary.withOwnedSet(
      userId,
      location.set_id,
      async (sets, set) => {
        const sessions = sets.manager.getRepository(LearningSession);
        const row = await sessions.findOne({
          where: { id, user_id: userId, set_id: set.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!row) {
          return null;
        }
        row.set = set;
        return operation(sessions, row);
      },
    );
  }

  private ownedQuery(
    sessions: Repository<LearningSession>,
    userId: string,
    detail = false,
  ) {
    const query = sessions
      .createQueryBuilder('learning_session')
      .innerJoinAndSelect(
        'learning_session.set',
        'vocabulary_set',
        'vocabulary_set.user_id = :userId',
      )
      .leftJoinAndSelect('learning_session.word_links', 'session_word')
      .where('learning_session.user_id = :userId', { userId })
      .orderBy('learning_session.id', 'DESC')
      .addOrderBy('session_word.id', 'ASC');
    const ownedWord = 'vocabulary_word.set_id = learning_session.set_id';
    return detail
      ? query.leftJoinAndSelect(
          'session_word.word',
          'vocabulary_word',
          ownedWord,
        )
      : query
          .leftJoin('session_word.word', 'vocabulary_word', ownedWord)
          .addSelect('vocabulary_word.id');
  }
}
