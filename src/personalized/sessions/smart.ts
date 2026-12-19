import type { LearningPlanConfigDto } from './session.dto';
import type { LearningPreferences } from '../onboarding/onboarding.dto';
import type { SubscriptionService } from '../../subscription/subscription.service';
export type Evidence = {
  id: string;
  revision: number;
  due: string | null;
  overdue: number;
  hard: number;
};
export type Context = {
  words: Evidence[];
  profile: LearningPreferences;
  access: Awaited<ReturnType<SubscriptionService['snapshot']>>;
};
export function personalize(input: LearningPlanConfigDto, ctx: Context) {
  const p = ctx.profile,
    config = { ...input };
  config.dailyMinutes = Math.min(input.dailyMinutes, p.dailyMinutes ?? 180);
  if (p.examTrack !== 'toeic_sw' && p.targetScore)
    config.targetToeic = p.targetScore;
  if (p.proficiency === 'beginner') config.currentLevel = 'Foundation';
  const available = (name: 'reading' | 'dialogue' | 'tts') =>
    ctx.access.enforcement
      ? (ctx.access.features.find((f) => f.feature === name)?.remaining ?? 0)
      : Infinity;
  config.passageCount = Math.min(input.passageCount, available('reading'));
  config.dialogCount = Math.min(input.dialogCount, available('dialogue'));
  const due = ctx.words
    .filter((w) => w.due && input.includeReviewFromPreviousSessions)
    .sort(
      (a, b) =>
        Number(b.overdue) - Number(a.overdue) ||
        Number(b.hard >= 2) - Number(a.hard >= 2) ||
        a.due!.localeCompare(b.due!) ||
        a.id.localeCompare(b.id),
    );
  const budget = config.dailyMinutes;
  const reviews = due.slice(0, budget);
  const preferred = input.selectedActivities?.length
    ? input.selectedActivities
    : p.preferredActivities;
  const selected = new Set(
    preferred?.length
      ? preferred
      : ([
          'flashcard',
          'quiz',
          'reading',
          'listening',
          'shadowing',
          'toeic-practice',
        ] as const),
  );
  if (!config.passageCount) selected.delete('reading');
  if (!config.dialogCount) {
    selected.delete('listening');
    selected.delete('shadowing');
  }
  if (!available('tts')) selected.delete('shadowing');
  selected.delete('review');
  if (!selected.size) selected.add('flashcard');
  config.selectedActivities = reviews.length
    ? ['review', ...selected]
    : [...selected];
  if (reviews.length && budget === 1) config.selectedActivities = ['review'];
  const reasons = reviews.map((w) => ({
    wordId: w.id,
    codes: [
      Number(w.overdue) ? 'OVERDUE_REVIEW' : 'DUE_REVIEW',
      ...(w.hard >= 2 ? ['FREQUENTLY_FORGOTTEN'] : []),
    ],
  }));
  return {
    config,
    reviews: reviews.map((w) => w.id),
    remaining: budget - reviews.length,
    reasons,
    context: {
      plan: ctx.access.plan,
      examTrack: p.examTrack,
      currentScore: p.currentScore,
      proficiency: p.proficiency,
      studyFrequency: p.studyFrequency,
      examDate: p.examDate,
      preferredTopics: p.preferredTopics,
      codes: [
        ...(preferred?.some((a) => config.selectedActivities?.includes(a))
          ? ['USER_PREFERENCE']
          : []),
        ...(due.length > budget || config.dailyMinutes < input.dailyMinutes
          ? ['DAILY_TIME_BUDGET']
          : []),
      ],
    },
  };
}
