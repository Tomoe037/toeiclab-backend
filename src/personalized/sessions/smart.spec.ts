import { personalize, type Context } from './smart';
import type { LearningPlanConfigDto } from './session.dto';
import { period } from '../../subscription/subscription.service';
const config: LearningPlanConfigDto = {
  currentLevel: 'Intermediate',
  mode: 'smart',
  dailyMinutes: 20,
  passageCount: 1,
  dialogCount: 1,
  targetToeic: 600,
  maxNewWords: 10,
  difficulty: 'medium',
  totalQuestions: 5,
  targetWordCoveragePercent: 50,
  includeReviewFromPreviousSessions: true,
};
function context(): Context {
  return {
    profile: {},
    access: {
      plan: 'FREE',
      status: 'default',
      expiresAt: null,
      features: [],
      enforcement: false,
    },
    words: [],
  };
}
describe('Smart inputs', () => {
  it('uses explicit level and target without onboarding', () =>
    expect(personalize(config, context()).config).toMatchObject({
      currentLevel: 'Intermediate',
      targetToeic: 600,
    }));
  it('uses completed preferences, preserves SW scale and caps the budget', () => {
    const ctx = context();
    ctx.profile = {
      examTrack: 'toeic_sw',
      targetScore: 350,
      preferredActivities: ['quiz'],
      dailyMinutes: 10,
      proficiency: 'beginner',
    };
    expect(personalize(config, ctx).config).toMatchObject({
      currentLevel: 'Foundation',
      dailyMinutes: 10,
      targetToeic: 600,
      selectedActivities: ['quiz'],
    });
  });
  it('orders overdue and repeated difficulty without changing evidence', () => {
    const ctx = context();
    ctx.words = Array.from({ length: 25 }, (_, i) => ({
      id: String(i + 1),
      revision: 3,
      due: '2026-01-01',
      overdue: i < 2 ? 1 : 0,
      hard: i === 1 ? 2 : 0,
    }));
    const prior = structuredClone(ctx);
    const plan = personalize(config, ctx);
    expect(plan.reviews.slice(0, 2)).toEqual(['2', '1']);
    expect(plan.reasons[0].codes).toContain('FREQUENTLY_FORGOTTEN');
    expect(new Set(plan.reviews).size).toBe(20);
    expect(plan.remaining).toBe(0);
    expect(ctx).toEqual(prior);
    expect(personalize(config, ctx)).toEqual(plan);
  });
  it('keeps basic practice with no AI quota', () => {
    const ctx = context();
    ctx.access.enforcement = true;
    expect(
      personalize({ ...config, selectedActivities: ['reading'] }, ctx).config,
    ).toMatchObject({
      selectedActivities: ['flashcard'],
      passageCount: 0,
      dialogCount: 0,
    });
  });
  it('resets on Monday midnight in Vietnam', () => {
    expect(period(new Date('2026-01-04T16:59:59Z'), true).resetAt).toBe(
      '2026-01-04T17:00:00.000Z',
    );
    expect(period(new Date('2026-01-04T17:00:00Z')).resetAt).toBe(
      '2026-01-05T17:00:00.000Z',
    );
  });
});
