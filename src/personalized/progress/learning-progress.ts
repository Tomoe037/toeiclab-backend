import type { EntityManager } from 'typeorm';
import { studyCalendar, studyWindow, type StudyPeriod } from './study-calendar';

// Reuse the caller's repeatable-read snapshot. Only graded items qualify.
const source = ` FROM review_events e
 JOIN review_event_words i ON i.event_id=e.id
 JOIN vocabulary_progress p ON p.id=i.progress_id
 JOIN vocabulary_words w ON w.id=p.word_id
 JOIN vocabulary_sets s ON s.id=w.set_id
 WHERE e.user_id=? AND s.user_id=? AND e.created_at<=?`;
export const utc = (date: Date) =>
  date.toISOString().slice(0, 23).replace('T', ' ');
export async function readCalendar(
  manager: Pick<EntityManager, 'query'>,
  owner: string,
  now: Date,
) {
  const args = [owner, owner, utc(now)];
  const daily = await manager.query<
    { date: string; activities: number; ratings: number }[]
  >(
    `SELECT DATE_FORMAT(e.created_at+INTERVAL 7 HOUR,'%Y-%m-%d') AS date,
 CAST(COUNT(DISTINCT e.id) AS DOUBLE) activities,CAST(COUNT(*) AS DOUBLE) ratings
 ${source} GROUP BY 1 ORDER BY 1`,
    args,
  );
  const calendar = studyCalendar(
    daily.map((row) => row.date),
    now,
  );
  const activity = new Map(daily.map((row) => [row.date, row.activities]));
  const weeklyCalendar = calendar.weeklyCalendar.map((d) => ({
    ...d,
    activities: d.studied === null ? null : (activity.get(d.date) ?? 0),
  }));
  return {
    daily,
    calendar: {
      ...calendar,
      weeklyCalendar,
      weeklyActivities: weeklyCalendar.reduce(
        (n, d) => n + (d.activities ?? 0),
        0,
      ),
    },
  };
}
export async function learningProgress(
  manager: Pick<EntityManager, 'query'>,
  owner: string,
  now: Date,
  period: StudyPeriod = 'all',
) {
  const { start, end } = studyWindow(period, now);
  const args = [owner, owner, utc(now)];
  const { daily, calendar } = await readCalendar(manager, owner, now);
  const [totals] = await manager.query<
    {
      vocabularyStudied: number;
      vocabularyReviewed: number;
      completedReviews: number;
      reviewSessions: number;
    }[]
  >(
    `SELECT CAST(COUNT(DISTINCT w.id) AS DOUBLE) vocabularyStudied,
 CAST(COUNT(DISTINCT IF(i.revision>1,w.id,NULL)) AS DOUBLE) vocabularyReviewed,
 CAST(COUNT(IF(i.revision>1,1,NULL)) AS DOUBLE) completedReviews,
 CAST(COUNT(DISTINCT e.session_id) AS DOUBLE) reviewSessions
 ${source} AND e.created_at<? ${start ? 'AND e.created_at>=?' : ''}`,
    [...args, utc(end), ...(start ? [utc(start)] : [])],
  );
  const [library] = await manager.query<
    { totalVocabulary: number; dueVocabulary: number | null }[]
  >(
    `SELECT CAST(COUNT(DISTINCT w.id) AS DOUBLE) totalVocabulary,
 IF(COUNT(r.id)=0,NULL,CAST(COUNT(DISTINCT IF(r.status='pending' AND r.due_at<=?,w.id,NULL)) AS DOUBLE)) dueVocabulary
 FROM vocabulary_sets s JOIN vocabulary_words w ON w.set_id=s.id
 LEFT JOIN vocabulary_progress p ON p.word_id=w.id LEFT JOIN review_schedules r ON r.progress_id=p.id
 WHERE s.user_id=?`,
    [utc(now), owner],
  );
  const days = daily.filter((row) => {
    const t = Date.parse(row.date + 'T00:00:00+07:00');
    return (!start || t >= +start) && t < +end;
  });
  return {
    library,
    calendar,
    period: {
      ...totals,
      days,
      learningDays: days.length,
      activities: days.reduce((n, d) => n + d.activities, 0),
    },
    practiceAttempts: null,
    correctAnswers: null,
    incorrectAnswers: null,
    durationMinutes: null,
  };
}
