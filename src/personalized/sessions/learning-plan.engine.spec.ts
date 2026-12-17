import { LearningPlanEngine } from './learning-plan.engine';
import type { LearningPlanConfigDto } from './session.dto';

const config: LearningPlanConfigDto = {
  currentLevel: 'Intermediate',
  targetToeic: 800,
  dailyMinutes: 10,
  difficulty: 'medium',
  totalQuestions: 40,
  passageCount: 5,
  dialogCount: 5,
  targetWordCoveragePercent: 75,
  maxNewWords: 8,
  includeReviewFromPreviousSessions: true,
  mode: 'custom',
  customPartCounts: { 3: 30, 7: 30 },
  selectedActivities: ['flashcard', 'quiz', 'toeic-practice', 'review'],
};

const evidence = {
  setId: '1',
  status: 'analyzed' as const,
  mainTopic: 'Lịch hẹn',
  recommendedParts: [3] as [3],
  partBuckets: [
    {
      part: 3 as const,
      averageScore: 94,
      wordCount: 1,
      questionTypes: [],
      sampleTerms: ['reschedule'],
    },
  ],
  knowledgeFocus: [],
  summary: '',
  isStale: false,
  isDemoProposal: true,
  analyzedAt: '2026-01-01T00:00:00.000Z',
};

describe('LearningPlanEngine', () => {
  const engine = new LearningPlanEngine();

  it('filters unsuitable custom Parts and keeps complete groups within the time budget', () => {
    const { proposal, activities } = engine.build('1', 1, evidence, config, 1);
    expect(proposal.recommendedParts).toEqual([3]);
    expect(proposal.totalQuestions).toBe(6);
    expect(proposal.allocations[2]).toMatchObject({
      groupSize: 3,
      groupCount: 2,
    });
    expect(proposal.allocations[6]).toMatchObject({
      questionCount: 0,
      selected: false,
    });
    expect(proposal.usedHistory).toBe(false);
    expect(proposal.estimatedMinutes).toBe(
      activities.reduce((sum, activity) => sum + activity.estimatedMinutes, 0),
    );
    expect(proposal.estimatedMinutes).toBeLessThanOrEqual(config.dailyMinutes);
  });

  it('distinguishes absent analysis from a completed analysis with no Parts and no timestamp', () => {
    const missing = engine.build('1', 1, null, config, 0);
    const empty = engine.build(
      '1',
      1,
      {
        ...evidence,
        recommendedParts: [],
        partBuckets: [],
        analyzedAt: '',
      },
      config,
      0,
    );

    expect(missing.proposal.warnings[0]).toContain('chưa được phân tích');
    expect(empty.proposal.warnings[0]).toContain(
      'đã được phân tích nhưng chưa có Part',
    );
    expect(empty.proposal.recommendedParts).toEqual([]);
    expect(empty.proposal.totalQuestions).toBe(0);
    expect(empty.proposal.selectedActivities).toEqual(['flashcard', 'quiz']);
  });
});
