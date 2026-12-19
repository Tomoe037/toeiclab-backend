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
  const practice = await manager.query<
    {
      date: string;
      mode: string;
      setId: string;
      attempts: number;
      correct: number;
      total: number;
    }[]
  >(
    `SELECT DATE_FORMAT(a.submitted_at+INTERVAL 7 HOUR,'%Y-%m-%d') date,a.answers->>'$.mode' mode,CAST(v.id AS CHAR) setId,
  CAST(COUNT(*) AS DOUBLE) attempts,CAST(SUM(a.answers->>'$.result.correct') AS DOUBLE) correct,CAST(SUM(a.answers->>'$.result.total') AS DOUBLE) total
  FROM practice_attempts a JOIN learning_sessions l ON l.id=a.session_id JOIN vocabulary_sets v ON v.id=l.set_id
  WHERE l.user_id=? AND v.user_id=? AND a.submitted_at<=? AND a.status='submitted' AND a.answers->>'$.version'='1'
  AND JSON_LENGTH(a.answers->'$.answers')>0
  GROUP BY 1,2,3 ORDER BY 1`,
    args,
  );
  // Finished exam attempts (separate table, so never counted twice with practice).
  const exams =
    process.env.EXAM_STORE === 'mysql'
      ? await manager.query<
          { date: string; attempts: number; correct: number; total: number }[]
        >(
          `SELECT DATE_FORMAT(DATE_ADD('1970-01-01',INTERVAL (CAST(snapshot->>'$.submittedAt' AS UNSIGNED)/1000+25200) SECOND),'%Y-%m-%d') date,
  CAST(COUNT(*) AS DOUBLE) attempts,CAST(SUM(snapshot->>'$.result.correct') AS DOUBLE) correct,CAST(SUM(snapshot->>'$.result.total') AS DOUBLE) total
  FROM exam_attempts WHERE user_id=? AND snapshot->>'$.kind' IS NULL AND status IN ('submitted','expired') AND snapshot->>'$.submittedAt' IS NOT NULL
  AND CAST(snapshot->>'$.submittedAt' AS UNSIGNED)<=? AND JSON_LENGTH(snapshot->'$.answers')>0
  GROUP BY 1 ORDER BY 1`,
          [owner, now.getTime()],
        )
      : [];
  const index = new Map(daily.map((d) => [d.date, d]));
  for (const p of [...practice, ...exams]) {
    const entry = index.get(p.date) ?? {
      date: p.date,
      activities: 0,
      ratings: 0,
    };
    entry.activities += p.attempts;
    index.set(p.date, entry);
  }
  daily.splice(
    0,
    daily.length,
    ...[...index.values()].sort((a, b) => a.date.localeCompare(b.date)),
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
    practice,
    exams,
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
  const { daily, calendar, practice, exams } = await readCalendar(
    manager,
    owner,
    now,
  );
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
  const dates = new Set(days.map((d) => d.date));
  const groups = practice.filter((p) => dates.has(p.date));
  const counts = groups.reduce(
    (a, p) => ({
      attempts: a.attempts + p.attempts,
      correct: a.correct + p.correct,
      total: a.total + p.total,
    }),
    { attempts: 0, total: 0, correct: 0 },
  );
  const examTotals = exams
    .filter((e) => dates.has(e.date))
    .reduce(
      (a, e) => ({
        attempts: a.attempts + e.attempts,
        correct: a.correct + e.correct,
        total: a.total + e.total,
      }),
      { attempts: 0, correct: 0, total: 0 },
    );
  return {
    library,
    calendar,
    exam: {
      ...examTotals,
      accuracy: examTotals.total
        ? Math.round((examTotals.correct * 10000) / examTotals.total) / 100
        : null,
    },
    period: {
      ...totals,
      days,
      learningDays: days.length,
      activities: days.reduce((n, d) => n + d.activities, 0),
    },
    practiceAttempts: counts.attempts || null,
    correctAnswers: counts.total ? counts.correct : null,
    incorrectAnswers: counts.total ? counts.total - counts.correct : null,
    objective: {
      ...counts,
      accuracy: counts.total
        ? Math.round((counts.correct * 10000) / counts.total) / 100
        : null,
      groups,
    },
    durationMinutes: null,
  };
}
