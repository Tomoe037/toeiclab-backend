import { BadRequestException } from '@nestjs/common';
import { overviewTimezone, pickActive } from './overview.controller';

describe('overview timezone', () => {
  it('uses the local calendar by default', () => {
    expect(overviewTimezone({})).toBe('Asia/Ho_Chi_Minh');
    expect(overviewTimezone({ tz: 'America/New_York' })).toBe(
      'America/New_York',
    );
  });
  it.each([
    { userId: '9' },
    { tz: ['UTC', 'UTC'] },
    { tz: 'unknown' },
    { tz: '' },
  ])('rejects %j', (query) => {
    expect(() => overviewTimezone(query)).toThrow(BadRequestException);
  });
});

describe('pickActive (no JSON_TABLE)', () => {
  const mk = (id: string, last: string, cur: string, acts: object[]) => ({
    sessionId: id,
    setId: '9',
    setTitle: 'Set',
    settings: JSON.stringify({
      status: 'in_progress',
      lastStudiedAt: last,
      currentActivityType: cur,
      activities: acts,
    }),
  });
  it('orders by lastStudiedAt, id, then current activity, then position', () => {
    const rows = [
      mk('5', '2026-01-01T00:00:00.000Z', 'quiz', [
        { type: 'quiz', status: 'pending' },
      ]),
      mk('7', '2026-02-01T00:00:00.000Z', 'quiz', [
        { type: 'flashcard', status: 'pending' },
        { type: 'quiz', status: 'needs_review' },
        { type: 'reading', status: 'completed' },
      ]),
      mk('8', '2026-02-01T00:00:00.000Z', 'quiz', [
        { type: 'quiz', status: 'completed' },
      ]),
    ];
    expect(pickActive(rows)).toEqual({
      sessionId: '7',
      setId: '9',
      title: 'Set',
      currentActivityType: 'quiz',
      lastStudiedAt: '2026-02-01T00:00:00.000Z',
    });
    expect(pickActive([])).toBeUndefined();
  });
});
