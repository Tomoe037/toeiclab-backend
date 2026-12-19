import { classifyReview, scheduleReview } from './scheduler';
const zero = new Date('2026-01-01T10:00:00+07:00');
const first = scheduleReview(null, 'GOOD', zero);
const due = new Date(first.nextReviewAt);
const next = scheduleReview(first, 'GOOD', due);
describe('fixed-v1', () => {
  it('leaves an unseen word new', () =>
    expect(classifyReview(null, zero)).toBe('new'));
  it('starts D1 after first recall', () =>
    expect(first.nextReviewAt).toBe('2026-01-01T17:00:00.000Z'));
  it('advances GOOD through absolute days then maintenance', () => {
    let state = first;
    for (const d of [2, 4, 7, 14, 44, 74]) {
      state = scheduleReview(state, 'GOOD', new Date(state.nextReviewAt));
      expect(Date.parse(state.nextReviewAt) - due.getTime()).toBe(
        (d - 1) * 86400000,
      );
    }
    expect(state.correct).toBe(7);
  });
  it('restarts on AGAIN', () =>
    expect(
      scheduleReview(next, 'AGAIN', new Date(next.nextReviewAt)),
    ).toMatchObject({ stage: 1, incorrect: 1, correct: 2 }));
  it('keeps HARD at D2 for tomorrow', () =>
    expect(
      scheduleReview(next, 'HARD', new Date(next.nextReviewAt)),
    ).toMatchObject({ stage: 2, nextReviewAt: '2026-01-03T17:00:00.000Z' }));
  it('skips D2 on EASY', () =>
    expect(scheduleReview(first, 'EASY', due).stage).toBe(4));
  it('requires at least the next calendar day', () =>
    expect(scheduleReview(null, 'AGAIN', new Date(+due - 1)).nextReviewAt).toBe(
      first.nextReviewAt,
    ));
  it('rejects invalid grades', () =>
    expect(() => scheduleReview(null, 'good', zero)).toThrow());
  it('moves the anchor when late', () => {
    const late = new Date('2026-01-10T10:00:00+07:00');
    expect(classifyReview(next, late)).toBe('overdue');
    expect(scheduleReview(next, 'GOOD', late).nextReviewAt).toBe(
      '2026-01-11T17:00:00.000Z',
    );
  });
  it('includes midnight', () => expect(classifyReview(first, due)).toBe('due'));
  it('rejects a second immediate grade', () =>
    expect(() => scheduleReview(next, 'GOOD', due)).toThrow());
  it('uses only supplied clock and state', () =>
    expect(scheduleReview(Object.freeze(first), 'GOOD', due)).toEqual(next));
  it.each([
    { correct: -1 },
    { anchorDay: 0 },
    { nextReviewAt: 'bad' },
    { lastReviewedAt: 'bad' },
  ])('rejects inconsistent state %#', (bad) =>
    expect(() => classifyReview({ ...first, ...bad }, due)).toThrow(),
  );
});
