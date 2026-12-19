import { SubscriptionService } from '../../subscription/subscription.service';
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RetrievalService } from '../../retrieval/retrieval.service';
import type { ToeicPart } from '../../retrieval/toeic-references';
import { isUnsignedBigIntId } from '../unsigned-bigint-id';
import type { LearningSession } from '../sessions/session.entities';
import { SessionRepository } from '../sessions/session.repository';
import { ContentLlmProvider } from './content-llm.provider';
import { ContentRepository } from './content.repository';
import { completedContentJob, contentResponse } from './content-response';
import { contentActivities } from './content.types';
import type { ContentActivity, GenerationInput } from './content.types';
import { validateGeneratedContents } from './content-validation';

const compatibleParts: Record<ContentActivity, ToeicPart[]> = {
  reading: [5, 6, 7],
  listening: [2, 3],
};

@Injectable()
export class ContentService {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly contents: ContentRepository,
    private readonly retrieval: RetrievalService,
    private readonly llm: ContentLlmProvider,
    private readonly plans?: SubscriptionService,
  ) {}

  async generate(userId: string, id: string) {
    const session = await this.requireSession(userId, id, true);
    const inputs = contentActivities.map((activity) =>
      this.generationInput(session, activity),
    );
    if (
      inputs.some(
        ({ count }) => !Number.isInteger(count) || count < 0 || count > 5,
      )
    ) {
      throw new BadRequestException(
        'Số học liệu phải là số nguyên từ 0 đến 5.',
      );
    }
    if (inputs.every(({ count }) => count === 0)) {
      throw new BadRequestException(
        'Cần chọn ít nhất một bài đọc hoặc hội thoại.',
      );
    }
    const snapshot = JSON.stringify(inputs);
    const requested = {
      reading: inputs[0].count,
      dialogue: inputs[1].count,
    };
    // Older sessions may contain items generated when a zero count was ignored.
    const enabled = ({ type }: { type: string }) =>
      type === 'reading' ? requested.reading > 0 : requested.dialogue > 0;
    const existing = (await this.contents.list(userId, id)).filter(enabled);
    const missing = inputs
      .map((input) => {
        const type = input.activityType === 'reading' ? 'reading' : 'dialogue';
        return {
          ...input,
          count: Math.max(
            0,
            input.count - existing.filter((row) => row.type === type).length,
          ),
        };
      })
      .filter((input) => input.count > 0);

    if (!missing.length) {
      return {
        job: completedContentJob(id, existing),
        contents: existing.map((row) => contentResponse(row, session.set_id)),
      };
    }
    if (!inputs[0].words.length) {
      throw new BadGatewayException(
        'Phiên chưa có từ mục tiêu hoặc từ ôn để sinh học liệu.',
      );
    }
    const generate = async (
      settle?: import('../../subscription/subscription.service').Settle,
    ) => {
      const batches = await Promise.all(
        missing.map(async (input) => {
          const result = await this.llm.generate(input);
          return validateGeneratedContents(
            result.output,
            input,
            result.isMockContent,
          );
        }),
      );
      const saved = await this.contents.saveMissing(
        userId,
        id,
        requested,
        batches.flat(),
        (current) =>
          JSON.stringify(
            contentActivities.map((activity) =>
              this.generationInput(current, activity),
            ),
          ) === snapshot,
        settle,
      );
      if (!saved) {
        throw new NotFoundException('Learning session not found');
      }
      const result = saved.filter(enabled);
      return {
        job: completedContentJob(id, result),
        contents: result.map((row) => contentResponse(row, session.set_id)),
      };
    };
    return this.plans
      ? this.plans.run(
          userId,
          'generate-' + id,
          Object.fromEntries(
            missing.map((i) => [
              i.activityType === 'reading' ? 'reading' : 'dialogue',
              i.count,
            ]),
          ),
          generate,
        )
      : generate();
  }
  async list(userId: string, id: string, activityType?: ContentActivity) {
    const session = await this.requireSession(userId, id);
    const rows = await this.contents.list(userId, id, activityType);
    return rows.map((row) => contentResponse(row, session.set_id));
  }

  async get(userId: string, id: string) {
    const row = isUnsignedBigIntId(id)
      ? await this.contents.findOne(userId, id)
      : null;
    if (!row) {
      throw new NotFoundException('Generated content not found');
    }
    return contentResponse(row, row.session.set_id);
  }

  private async requireSession(userId: string, id: string, detail = false) {
    const session = isUnsignedBigIntId(id)
      ? await this.sessions.findOne(userId, id, undefined, detail)
      : null;
    if (!session) {
      throw new NotFoundException('Learning session not found');
    }
    return session;
  }

  private generationInput(
    session: LearningSession,
    activityType: ContentActivity,
  ): GenerationInput {
    const config = session.settings?.config;
    const parts = compatibleParts[activityType];
    const targetParts = (
      session.settings?.planProposal?.recommendedParts ?? []
    ).filter((part) => parts.includes(part));
    const topic = session.set.topic?.trim() || session.set.title;
    const words = session.word_links.flatMap(({ word, role }) =>
      word
        ? [{ id: word.id, term: word.word, meaning: word.meaning, role }]
        : [],
    );
    const query = { parts, keywords: words.map((word) => word.term) };
    const topical = this.retrieval.search({ ...query, topic });
    const matches = topical.length ? topical : this.retrieval.search(query);
    matches.sort(
      (a, b) =>
        Number(targetParts.includes(b.reference.part)) -
          Number(targetParts.includes(a.reference.part)) || b.score - a.score,
    );
    const sources = matches
      .slice(0, 3)
      .map(({ reference, matchedKeywords }) => ({
        reference: {
          reference_id: reference.id,
          title: reference.topic,
          source_type: 'toeic_pattern' as const,
          topic: reference.topic,
          part: reference.part,
          excerpt: reference.excerpt,
          source_url: reference.formatSource,
          is_demo_illustration: true as const,
        },
        keywords: matchedKeywords,
      }));
    const configuredCount =
      activityType === 'reading' ? config?.passageCount : config?.dialogCount;
    return {
      activityType,
      count: configuredCount ?? 1,
      topic,
      currentLevel: config?.currentLevel ?? 'Intermediate',
      difficulty: config?.difficulty ?? 'medium',
      targetToeic: config?.targetToeic,
      minCoveragePercent: config?.targetWordCoveragePercent,
      targetParts,
      words,
      sources,
    };
  }
}
