import { studyCalendar, studyWindow } from './study-calendar';
const now = new Date('2026-01-04T17:00:00Z');
const today = '2026-01-05';
describe('study calendar', () => {
  it('distinguishes a new learner from missing data', () => {
    expect(studyCalendar([], now)).toMatchObject({
      currentStreak: 0,
      longestStreak: 0,
      lastQualifiedStudyDate: null,
      studiedToday: false,
    });
  });
  it('counts one day for repeated submissions', () =>
    expect(studyCalendar([today, today], now).learningDays).toBe(1));
  it('keeps yesterday alive across weeks', () => {
    expect(studyCalendar(['2026-01-03', '2026-01-04'], now)).toMatchObject({
      currentStreak: 2,
      daysStudiedThisWeek: 0,
    });
  });
  it('breaks after a missed day', () =>
    expect(studyCalendar(['2026-01-03'], now).currentStreak).toBe(0));
  it('separates longest and active runs across year and month', () => {
    expect(
      studyCalendar([today, '2026-01-01', '2025-12-31', '2026-01-02'], now),
    ).toMatchObject({
      longestStreak: 3,
      currentStreak: 1,
      daysStudiedThisWeek: 1,
    });
  });
  it('rolls over at midnight UTC+7', () => {
    const yesterday = new Date(+now - 1);
    expect(studyCalendar([today], yesterday).studiedToday).toBe(false);
    expect(studyCalendar([today], now).studiedToday).toBe(true);
    expect(studyCalendar([], yesterday).weeklyCalendar[0].date).toBe(
      '2025-12-29',
    );
    expect(studyCalendar([], now).weeklyCalendar[1].studied).toBeNull();
  });
  it.each(['today', '7d', '30d'] as const)(
    'uses half-open %s bounds',
    (range) => {
      const { start, end } = studyWindow(range, now);
      expect(+end - Number(start)).toBe(
        (range === 'today' ? 1 : parseInt(range)) * 86400000,
      );
      expect(+end).toBe(+now + 86400000);
    },
  );
  it('includes leap day', () =>
    expect(
      studyWindow(
        { from: '2024-02-29', to: '2024-02-29' },
        now,
      ).start?.toISOString(),
    ).toBe('2024-02-28T17:00:00.000Z'));
  it.each(['2025-02-29', '2026-01-06', '2020-01-01'])(
    'rejects invalid range %s',
    (from) => expect(() => studyWindow({ from, to: today }, now)).toThrow(),
  );
});
