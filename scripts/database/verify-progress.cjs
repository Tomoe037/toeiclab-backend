// Only called by verify-review for fresh synthetic accounts on the UUID-checked trial.
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const {
  learningProgress,
} = require('../../src/personalized/progress/learning-progress');
module.exports = function verifyProgress(sql, call, a, b) {
  const base = '/api/personalized/';
  const metrics = (who, suffix = '', status = 200) =>
    call(who, 'GET', base + 'progress?include=metrics' + suffix, status);
  const overview = () => call(a, 'GET', base + 'overview', 200);
  const manager = { query: (statement, params) => sql(statement, ...params) };
  const read = (id, now = new Date(), period = 'all') =>
    learningProgress(manager, id, now, period);
  return {
    async empty(id) {
      assert.deepEqual(
        Object.keys(await call(a, 'GET', base + 'progress', 200)).sort(),
        ['items', 'nextCursor'],
      );
      assert.equal((await metrics(a)).metrics.calendar.currentStreak, 0);
      for (const query of [
        '&range=unknown',
        '&range=custom&from=2025-02-29&to=2025-03-01',
        '&from=2026-01-01',
        '&wordId=1',
        '&range=custom&from=2026-01-01&to=2025-01-01',
      ])
        await metrics(a, query, 400);
      const m = await read(id);
      assert.equal(m.library.totalVocabulary, 2);
      assert.equal(m.library.dueVocabulary, null);
      assert.equal(m.calendar.learningDays, 0);
      assert.equal(m.durationMinutes, null);
    },
    async first(id) {
      for (const range of ['today', '7d', '30d', 'all']) {
        const data = await metrics(a, '&range=' + range + '&limit=1');
        assert.equal(data.items.length, 1);
        assert.equal(data.metrics.period.activities, 2);
        assert.equal(data.metrics.calendar.currentStreak, 1);
      }
      assert.equal((await metrics(b)).metrics.period.activities, 0);
      assert.equal((await overview()).streak, 1);
      const m = await read(id);
      assert.equal(m.period.activities, 2);
      assert.equal(m.period.vocabularyReviewed, 0);
      assert.equal(m.library.dueVocabulary, 0);
    },
    async check(id, other, revision) {
      const before = await read(id);
      assert.equal(before.period.activities, revision + 1);
      assert.equal(before.period.completedReviews, revision);
      assert.equal(before.period.reviewSessions, 1);
      assert.equal(before.period.vocabularyReviewed, 2);
      assert.equal(before.period.vocabularyStudied, 2);
      assert.equal(before.correctAnswers, null);
      assert.equal((await read(other)).period.activities, 0);
      // The start event has no grades. Leave it on a separate day to prove it is excluded.
      const events = await sql(
        'SELECT id FROM review_events WHERE user_id=? ORDER BY id',
        id,
      );
      assert.equal(events.length, revision + 2);
      const dates = [
        '2025-12-31 16:59:59.999',
        '2025-12-31 17:00:00.000',
        '2026-01-01 17:00:00.000',
      ];
      for (const [i, event] of events.entries()) {
        await sql(
          'UPDATE review_events SET created_at=? WHERE id=? AND user_id=?',
          dates[i] ?? '2026-01-02 17:00:00.000',
          event.id,
          id,
        );
      }
      const filtered = await metrics(
        a,
        '&range=custom&from=2026-01-01&to=2026-01-01',
      );
      assert.equal(filtered.items.length, 1);
      assert.equal(filtered.metrics.period.activities, 1);
      assert.equal(filtered.metrics.calendar.longestStreak, 2);
      const dash = await overview();
      assert.equal(dash.longestStreak, 2);
      assert.equal(dash.streak, 0);
      const now = new Date('2026-01-02T17:00:00Z');
      const result = await read(id, now, 'today');
      assert.equal(result.calendar.learningDays, 3);
      assert.equal(result.calendar.currentStreak, 1);
      assert.equal(result.calendar.longestStreak, 2);
      assert.equal(result.calendar.weeklyActivities, revision + 1);
      assert.equal(result.period.activities, revision - 1);
      assert.equal(result.period.days[0].ratings, revision);
      assert.equal(
        (await read(id, new Date(+now - 1))).calendar.currentStreak,
        2,
      );
      await sql(
        'UPDATE review_events SET created_at=DATE(UTC_TIMESTAMP()+INTERVAL 7 HOUR)-INTERVAL 1 DAY WHERE user_id=?',
        id,
      );
      const yesterday = await overview();
      assert.equal(yesterday.streak, 1);
      assert.equal(yesterday.studiedToday, false);
      assert.deepEqual(
        yesterday.weeklyCalendar,
        (await metrics(a)).metrics.calendar.weeklyCalendar,
      );
      console.log(
        'PASS scoped metrics, deduplication, calendar, midnight and isolation',
      );
    },
  };
};
