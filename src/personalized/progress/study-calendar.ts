const DAY = 86400000;
const VN = 7 * 3600000;
export type StudyPeriod =
  'today' | '7d' | '30d' | 'all' | { from: string; to: string };

function key(day: number) {
  return new Date(day * DAY).toISOString().slice(0, 10);
}
function ordinal(date: string) {
  const n = Date.parse(date + 'T00:00:00Z') / DAY;
  if (
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    !Number.isInteger(n) ||
    key(n) !== date
  )
    throw new RangeError('Invalid calendar date');
  return n;
}
function localDay(now: Date) {
  if (!Number.isFinite(+now)) throw new RangeError('Invalid clock');
  return Math.floor((+now + VN) / DAY);
}
export function studyWindow(period: StudyPeriod, now: Date) {
  const today = localDay(now);
  let first: number | null,
    last = today;
  switch (period) {
    case 'today':
      first = today;
      break;
    case '7d':
      first = today - 6;
      break;
    case '30d':
      first = today - 29;
      break;
    case 'all':
      first = null;
      break;
    default:
      first = ordinal(period.from);
      last = ordinal(period.to);
      if (first > last || last > today || last - first >= 366)
        throw new RangeError('Invalid study range');
  }
  return {
    start: first === null ? null : new Date(first * DAY - VN),
    end: new Date((last + 1) * DAY - VN),
  };
}

export function studyCalendar(dates: string[], now: Date) {
  const today = localDay(now);
  const days = new Set(dates.map(ordinal).filter((n) => n <= today));
  const monday = today - ((new Date(today * DAY).getUTCDay() + 6) % 7);
  const weeklyCalendar = Array.from({ length: 7 }, (_, i) => ({
    date: key(monday + i),
    studied: monday + i > today ? null : days.has(monday + i),
  }));
  let longestStreak = 0,
    currentStreak = 0,
    last: number | undefined;
  for (const day of days) {
    if (last === undefined || last < day) last = day;
    if (days.has(day - 1)) continue;
    let end = day;
    while (days.has(end + 1)) end++;
    const length = end - day + 1;
    longestStreak = Math.max(longestStreak, length);
    if (end >= today - 1) currentStreak = length;
  }
  return {
    currentStreak,
    longestStreak,
    studiedToday: days.has(today),
    learningDays: days.size,
    lastQualifiedStudyDate: last === undefined ? null : key(last),
    weeklyCalendar,
    daysStudiedThisWeek: weeklyCalendar.filter((d) => d.studied).length,
  };
}
