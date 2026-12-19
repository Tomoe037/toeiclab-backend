// One calendar day starts at midnight in Vietnam.
const day = 86400000;
const offset = 7 * 3600000;
const milestones = [1, 2, 4, 7, 14] as const;
type Stage = (typeof milestones)[number] | 30;
export const ratings = ['AGAIN', 'HARD', 'GOOD', 'EASY'] as const;
export type Rating = (typeof ratings)[number];
export type ReviewSubmission = {
  submissionId: string;
  rating: Rating;
  expectedRevision: number;
};
export type ReviewState = {
  version: 'fixed-v1';
  stage: Stage;
  anchorDay: number;
  lastReviewedAt: string;
  nextReviewAt: string;
  correct: number;
  incorrect: number;
};
function localDay(ms: number) {
  return Math.floor((ms + offset) / day);
}
function deadline(anchor: number, stage: Stage) {
  return new Date((anchor + stage) * day - offset).toISOString();
}
function validate(state: ReviewState) {
  const { stage, anchorDay, lastReviewedAt, nextReviewAt, correct, incorrect } =
    state;
  const last = Date.parse(lastReviewedAt);
  if (
    state.version !== 'fixed-v1' ||
    ![...milestones, 30].includes(stage) ||
    !Number.isSafeInteger(anchorDay) ||
    !Number.isFinite(last) ||
    new Date(last).toISOString() !== lastReviewedAt ||
    anchorDay > localDay(last) ||
    deadline(anchorDay, stage) !== nextReviewAt ||
    Date.parse(nextReviewAt) <= last ||
    ![correct, incorrect, correct + incorrect + 1].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    correct + incorrect === 0
  )
    throw new RangeError('Invalid review state');
}
export function classifyReview(state: ReviewState | null, now: Date) {
  const ms = now.getTime();
  if (!Number.isFinite(ms)) throw new RangeError('Invalid clock');
  if (!state) return 'new';
  validate(state);
  if (ms < Date.parse(state.lastReviewedAt))
    throw new RangeError('Clock moved backwards');
  const due = Date.parse(state.nextReviewAt);
  return ms < due
    ? 'early'
    : localDay(ms) === localDay(due)
      ? 'due'
      : 'overdue';
}

export function scheduleReview(
  state: ReviewState | null,
  rating: unknown,
  now: Date,
): ReviewState {
  if (!ratings.some((r) => r === rating))
    throw new RangeError('Invalid rating');
  if (classifyReview(state, now) === 'early')
    throw new RangeError('Review not due');
  const today = localDay(now.getTime());
  let stage: Stage = 1;
  let anchorDay = today;
  if (state && rating !== 'AGAIN') {
    if (rating === 'HARD') {
      stage = state.stage;
      anchorDay = today + 1 - stage;
    } else if (state.stage === 30 || state.stage === 14) {
      stage = 30;
    } else {
      const i = milestones.findIndex((n) => n === state.stage);
      stage = milestones[Math.min(4, i + (rating === 'EASY' ? 2 : 1))];
      anchorDay = state.anchorDay;
      if (anchorDay + stage <= today) anchorDay = today - state.stage;
    }
  }
  return {
    version: 'fixed-v1',
    stage,
    anchorDay,
    lastReviewedAt: now.toISOString(),
    nextReviewAt: deadline(anchorDay, stage),
    correct: (state?.correct ?? 0) + Number(rating !== 'AGAIN'),
    incorrect: (state?.incorrect ?? 0) + Number(rating === 'AGAIN'),
  };
}
