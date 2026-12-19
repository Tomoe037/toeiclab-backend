import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  applyOnboarding,
  initialOnboarding,
  onboardingSummary,
} from './onboarding';

const now = new Date('2026-12-18T00:00:00Z');
const later = new Date(now.getTime() + 1000);
const prefs = {
  examTrack: 'toeic_lr',
  targetScore: 700,
  noExamDate: true,
  purposes: ['graduation'],
  proficiency: 'unknown',
  dailyMinutes: 30,
  studyFrequency: 'weekend',
  preferredActivities: ['quiz'],
};
function finish(changes: object = {}) {
  return applyOnboarding(
    initialOnboarding(),
    { complete: true, preferences: { ...prefs, ...changes } },
    now,
  );
}
describe('proposed account onboarding', () => {
  it('resumes a partial snapshot and leaves omitted fields intact', () => {
    const empty = initialOnboarding();
    const first = applyOnboarding(
      empty,
      { currentStep: 2, preferences: { examTrack: 'toeic_lr' } },
      now,
    );
    const next = applyOnboarding(
      structuredClone(first),
      { preferences: { targetScore: 500 } },
      later,
    );
    expect(next.preferences).toEqual({
      examTrack: 'toeic_lr',
      targetScore: 500,
    });
    expect(next.currentStep).toBe(2);
    expect(first.completedSteps).toEqual([1]);
    expect(empty.preferences).toEqual({});
    expect(onboardingSummary(next).learningGoal).toBeNull();
  });
  it('allows clearing nullable fields in a single patch', () => {
    const previous = finish({
      proficiency: 'has_score',
      currentScore: 500,
      noExamDate: false,
      examDate: '2028-02-29',
    });
    const changed = applyOnboarding(
      previous,
      {
        preferences: {
          currentScore: null,
          proficiency: 'beginner',
          examDate: null,
          noExamDate: true,
        },
      },
      later,
    );
    expect(changed.preferences.currentScore).toBeNull();
    expect(changed.preferences.examDate).toBeNull();
  });
  it('preserves completion across retries and later goal edits', () => {
    const done = finish();
    expect(done.completedSteps).toEqual([1, 2, 3, 4, 5, 6]);
    expect(
      applyOnboarding(done, { complete: true, preferences: prefs }, later),
    ).toBe(done);
    const edit = applyOnboarding(
      done,
      { preferences: { targetScore: 800 } },
      later,
    );
    expect(edit.completedAt).toEqual(done.completedAt);
    expect(edit.updatedAt).not.toEqual(done.updatedAt);
    expect(onboardingSummary(edit)).toMatchObject({
      onboardingComplete: true,
      learningGoal: { targetScore: 800 },
    });
    expect(() =>
      applyOnboarding(edit, { complete: true, preferences: prefs }, later),
    ).toThrow(ConflictException);
    expect(() =>
      applyOnboarding(edit, { preferences: { purposes: [] } }, later),
    ).toThrow(BadRequestException);
  });
  it.each([
    {},
    null,
    { userId: '1' },
    { role: 'ADMIN' },
    { currentStep: 7 },
    { currentStep: 3 },
    { complete: true },
    { completedSteps: [1] },
    { preferences: { user_id: '2' } },
    { preferences: { dailyMinutes: null } },
    JSON.parse('{"__proto__":{}}') as unknown,
  ])('rejects invalid patch %#', (body: unknown) => {
    expect(() => applyOnboarding(initialOnboarding(), body, now)).toThrow(
      BadRequestException,
    );
  });
  it.each([
    { examTrack: 'toeic_sw', targetScore: 401 },
    {
      examTrack: 'toeic_sw',
      targetScore: 400,
      proficiency: 'has_score',
      currentScore: 401,
    },
    { targetScore: 991 },
    { targetScore: 9 },
    { targetScore: '700' },
    { proficiency: 'has_score' },
    { currentScore: 500 },
    { dailyMinutes: 181 },
    { dailyMinutes: 9 },
    { purposes: [] },
    { preferredActivities: [] },
    { preferredActivities: ['quiz', 'quiz'] },
    { studyFrequency: 'sometimes' },
    { noExamDate: false },
    { noExamDate: false, examDate: '2027-02-29' },
    { examDate: '2027-02-28' },
  ])('rejects invalid completion %#', (changes) => {
    expect(() => finish(changes)).toThrow(BadRequestException);
  });
  it('accepts FE score boundaries and optional topics', () => {
    expect(
      finish({ examTrack: 'toeic_sw', targetScore: 400, dailyMinutes: 10 })
        .status,
    ).toBe('completed');
    expect(
      finish({
        examTrack: 'toeic_4skills',
        targetScore: 990,
        dailyMinutes: 180,
      }).status,
    ).toBe('completed');
  });
});
