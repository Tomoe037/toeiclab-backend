import { personalize } from './smart';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUnsignedBigIntId } from '../unsigned-bigint-id';
import { ContentRepository } from '../contents/content.repository';
import {
  completedContentJob,
  contentResponse,
} from '../contents/content-response';
import { VocabularyAnalysisService } from '../vocabulary-analysis.service';
import { LearningPlanEngine } from './learning-plan.engine';
import type { CreateSessionDto, UpdateSessionDto } from './session.dto';
import type { LearningSession, SessionSettings } from './session.entities';
import { SessionRepository } from './session.repository';
import type { ActivityType } from './session.types';

const activityLabels: Record<
  ActivityType,
  [title: string, description: string, path: string]
> = {
  flashcard: [
    'Học Flashcard',
    'Ôn từ vựng mục tiêu bằng thẻ hai mặt.',
    'flashcard',
  ],
  quiz: ['Kiểm tra ghi nhớ', 'Kiểm tra khả năng nhớ từ và nghĩa.', 'quiz'],
  reading: ['Reading', 'Luyện đọc theo từ vựng mục tiêu.', 'reading'],
  listening: ['Listening', 'Luyện nghe theo từ vựng mục tiêu.', 'listening'],
  shadowing: ['Shadowing', 'Luyện nói nhại theo bài nghe.', 'shadowing'],
  'toeic-practice': [
    'Luyện TOEIC',
    'Luyện các Part phù hợp đã phân bổ.',
    'practice',
  ],
  review: ['Ôn tập', 'Ôn lại từ đã học.', ''],
};

@Injectable()
export class SessionService {
  constructor(
    private readonly repository: SessionRepository,
    private readonly analysis: VocabularyAnalysisService,
    private readonly engine: LearningPlanEngine,
    private readonly contents: ContentRepository,
  ) {}

  async create(userId: string, input: CreateSessionDto) {
    if (!isUnsignedBigIntId(input.setId)) {
      throw new NotFoundException('Vocabulary set not found');
    }
    if (
      input.proposal.setId !== input.setId ||
      input.proposal.mode !== input.config.mode
    ) {
      throw new BadRequestException(
        'Bản xem trước phải khớp bộ từ và chế độ phiên.',
      );
    }
    const created = await this.repository.create(
      userId,
      input.setId,
      (set, ctx) => {
        if (!set.words.length) {
          throw new BadRequestException(
            'Bộ từ cần có ít nhất một từ để tạo phiên học.',
          );
        }
        const setWords = new Set(set.words.map((word) => word.id));
        const requestedReview = input.reviewWordIds;
        if (requestedReview?.some((id) => !setWords.has(id))) {
          throw new BadRequestException(
            'Các từ ôn tập phải thuộc bộ từ đã chọn.',
          );
        }
        const smart =
          input.config.mode === 'smart' ? personalize(input.config, ctx) : null;
        const config = smart?.config ?? input.config;
        const dueWordIds = ctx.words
          .filter((w) => w.due)
          .sort((a, b) => a.due!.localeCompare(b.due!))
          .map((w) => w.id);
        const reviewWordIds = smart
          ? smart.reviews
          : input.config.includeReviewFromPreviousSessions
            ? [...new Set(requestedReview ?? dueWordIds)]
            : [];
        const { proposal, activities } = this.engine.build(
          set.id,
          set.words.length,
          this.analysis.summarize(set),
          config,
          reviewWordIds.length,
        );
        const priorityParts = new Set(proposal.recommendedParts);
        const review = new Set(reviewWordIds);
        const fresh = new Set(
          ctx.words.filter((w) => !w.revision).map((w) => w.id),
        );
        const targetWordIds = set.words
          .filter((word) => !review.has(word.id))
          .map((word) => ({
            id: word.id,
            priority: word.part_mappings.some(
              (mapping) =>
                mapping.priority !== 'low' && priorityParts.has(mapping.part),
            ),
          }))
          .sort(
            (a, b) =>
              (smart ? Number(fresh.has(b.id)) - Number(fresh.has(a.id)) : 0) ||
              Number(b.priority) - Number(a.priority),
          )
          .slice(0, Math.min(config.maxNewWords, smart?.remaining ?? Infinity))
          .map((word) => word.id);
        const title = input.title ?? `Lộ trình · ${set.title}`;
        return {
          settings: {
            roadmapType: 'personalized',
            title,
            planTitle: title,
            status: 'in_progress',
            currentActivityType: activities[0].type,
            lastStudiedAt: new Date().toISOString(),
            config,
            recommendation: smart
              ? {
                  ...smart.context,
                  words: [
                    ...smart.reasons,
                    ...targetWordIds
                      .filter((id) => fresh.has(id))
                      .map((wordId) => ({ wordId, codes: ['NEW_VOCABULARY'] })),
                  ],
                }
              : undefined,
            planProposal: proposal,
            activities,
          },
          targetWordIds,
          reviewWordIds,
        };
      },
    );
    if (!created) {
      throw new NotFoundException('Vocabulary set not found');
    }
    return this.toSession(created);
  }

  async list(userId: string) {
    return (await this.repository.list(userId))
      .map((row) => this.toSession(row))
      .sort((a, b) => b.lastStudiedAt.localeCompare(a.lastStudiedAt));
  }

  async detail(userId: string, id: string) {
    this.requireId(id);
    const row = this.requireSession(
      await this.repository.findOne(userId, id, undefined, true),
    );
    const settings = this.readSettings(row);
    const session = this.toSession(row);
    const contents = await this.contents.list(userId, id);
    const createdAt = row.set.created_at.toISOString();
    const config = settings.config;
    const plan = config
      ? {
          id: session.planId,
          setId: row.set_id,
          title: settings.planTitle,
          goalSummary: `${config.currentLevel} · Mục tiêu ${config.targetToeic} · ${session.planProposal?.totalQuestions ?? 0} câu`,
          priorityParts: session.priorityParts,
          activitySequence: settings.activities.map(
            (activity) => activity.type,
          ),
          isActive: session.status !== 'completed',
          createdAt: session.startedAt,
        }
      : null;
    return {
      session,
      set: {
        id: row.set.id,
        userId: row.set.user_id,
        title: row.set.title,
        topic: row.set.topic ?? '',
        description: '',
        recommendedParts: session.priorityParts,
        source: row.set.source,
        createdAt,
        updatedAt: createdAt,
      },
      plan,
      words: row.word_links.flatMap(({ word }) =>
        word
          ? [
              {
                word: {
                  id: word.id,
                  setId: word.set_id,
                  term: word.word,
                  meaning: word.meaning ?? '',
                  partOfSpeech: word.word_type ?? '',
                  phonetic: word.ipa ?? undefined,
                  example: word.example ?? '',
                  topic: row.set.topic ?? '',
                },
              },
            ]
          : [],
      ),
      activities: settings.activities.map((activity, index) => {
        const [title, description, path] = activityLabels[activity.type];
        return {
          ...activity,
          id: `act-${row.id}-${activity.type}`,
          sessionId: row.id,
          title,
          description,
          order: index + 1,
          href:
            activity.type === 'review'
              ? '/ca-nhan-hoa/on-tap'
              : `/ca-nhan-hoa/hoc/${row.id}/${path}`,
        };
      }),
      contents: contents.map((item) => contentResponse(item, row.set_id)),
      attempts: [],
      job: contents.length ? completedContentJob(id, contents) : null,
      listeningProgress: null,
      shadowingProgress: [],
    };
  }

  async update(userId: string, id: string, patch: UpdateSessionDto) {
    this.requireId(id);
    const row = await this.repository.update(userId, id, (current) => {
      if (!Object.keys(patch).length) {
        return;
      }
      const settings = this.readSettings(current);
      const includes = (type: ActivityType) =>
        settings.activities.some((activity) => activity.type === type);
      if (patch.currentActivityType && !includes(patch.currentActivityType)) {
        throw new BadRequestException(
          'Hoạt động đang học phải thuộc phiên này.',
        );
      }
      const activityUpdate = patch.activityUpdate;
      if (activityUpdate && !includes(activityUpdate.type)) {
        throw new BadRequestException(
          'Hoạt động cần cập nhật phải thuộc phiên này.',
        );
      }
      current.settings = {
        ...current.settings,
        ...settings,
        title: patch.title ?? settings.title,
        currentActivityType:
          patch.currentActivityType ?? settings.currentActivityType,
        status: patch.status ?? settings.status,
        lastStudiedAt: new Date().toISOString(),
        activities: activityUpdate
          ? settings.activities.map((activity) =>
              activity.type === activityUpdate.type
                ? { ...activity, status: activityUpdate.status }
                : activity,
            )
          : settings.activities,
      };
      if (patch.status === 'completed') {
        current.status = 'completed';
      } else if (patch.status && current.status === 'completed') {
        current.status = 'draft';
      }
    });
    return this.toSession(this.requireSession(row));
  }

  private readSettings(row: LearningSession): SessionSettings {
    const stored = row.settings ?? {};
    const title = stored.title ?? `Lộ trình · ${row.set.title}`;
    const activities = stored.activities ?? [];
    return {
      roadmapType: 'personalized',
      title,
      planTitle: stored.planTitle ?? title,
      status:
        row.status === 'completed'
          ? 'completed'
          : (stored.status ?? 'not_started'),
      currentActivityType:
        stored.currentActivityType ?? activities[0]?.type ?? 'flashcard',
      lastStudiedAt: stored.lastStudiedAt ?? row.created_at.toISOString(),
      activities,
      config: stored.config,
      recommendation: stored.recommendation,
      planProposal: stored.planProposal,
    };
  }

  private toSession(row: LearningSession) {
    const settings = this.readSettings(row);
    const config = settings.config;
    const words = row.word_links.filter(
      (link) => link.word?.id === link.word_id,
    );
    return {
      id: row.id,
      setId: row.set_id,
      planId: row.id,
      title: settings.title,
      priorityParts: settings.planProposal?.recommendedParts ?? [],
      currentActivityType: settings.currentActivityType,
      status: settings.status,
      startedAt: row.created_at.toISOString(),
      lastStudiedAt: settings.lastStudiedAt,
      targetLevelLabel: config
        ? `${config.currentLevel} → ${config.targetToeic}`
        : undefined,
      estimatedMinutes: settings.planProposal?.estimatedMinutes,
      targetWordIds: words
        .filter((item) => item.role === 'target')
        .map((item) => item.word_id),
      reviewWordIds: words
        .filter((item) => item.role === 'review')
        .map((item) => item.word_id),
      config,
      planProposal: settings.planProposal,
      recommendation: settings.recommendation,
    };
  }

  private requireId(id: string): void {
    if (!isUnsignedBigIntId(id)) {
      throw new NotFoundException('Learning session not found');
    }
  }

  private requireSession(row: LearningSession | null): LearningSession {
    if (!row) {
      throw new NotFoundException('Learning session not found');
    }
    return row;
  }
}
