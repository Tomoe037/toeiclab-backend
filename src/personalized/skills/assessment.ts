// AI assessment foundation. No provider is wired in production: the API reports
// `assessmentUnavailable` and never fabricates scores or TOEIC scaled scores.
export const writingCriteria = [
  'grammar',
  'vocabulary',
  'coherence',
  'taskCompletion',
] as const;
export const speakingCriteria = [
  'pronunciation',
  'fluency',
  'grammar',
  'relevance',
] as const;
export type WritingCriterion = (typeof writingCriteria)[number];
export type SpeakingCriterion = (typeof speakingCriteria)[number];
export type WritingInput = {
  taskId: string;
  type: string;
  prompt: string;
  text: string;
};
export type SpeakingInput = {
  taskId: string;
  type: string;
  transcript?: string;
};
export type CriterionScore = {
  criterion: string;
  score: number;
  max: number;
  feedback: string;
};
export interface AssessmentProvider {
  readonly available: boolean;
  assessWriting(input: WritingInput): Promise<CriterionScore[]>;
  assessSpeaking(input: SpeakingInput): Promise<CriterionScore[]>;
}
export const ASSESSMENT_PROVIDER = Symbol('ASSESSMENT_PROVIDER');
export class NoAssessmentProvider implements AssessmentProvider {
  readonly available = false;
  assessWriting(): Promise<CriterionScore[]> {
    return Promise.reject(new Error('ASSESSMENT_UNAVAILABLE'));
  }
  assessSpeaking(): Promise<CriterionScore[]> {
    return Promise.reject(new Error('ASSESSMENT_UNAVAILABLE'));
  }
}
export function unavailable(kind: 'writing' | 'speaking') {
  return {
    status: 'assessmentUnavailable' as const,
    available: false,
    graded: false,
    reason: 'AI assessment provider is not configured',
    criteria: [...(kind === 'writing' ? writingCriteria : speakingCriteria)],
    scores: null,
    estimatedToeicScore: null,
    ...(kind === 'speaking'
      ? { pronunciationVerified: false, audioAnalyzed: false }
      : {}),
  };
}
export async function assess(
  provider: AssessmentProvider,
  kind: 'writing' | 'speaking',
  input: WritingInput & SpeakingInput,
) {
  if (!provider.available) return unavailable(kind);
  try {
    const scores = await (kind === 'writing'
      ? provider.assessWriting(input)
      : provider.assessSpeaking(input));
    return {
      ...unavailable(kind),
      status: 'graded' as const,
      available: true,
      graded: true,
      reason: null,
      scores,
    };
  } catch {
    return unavailable(kind);
  }
}
