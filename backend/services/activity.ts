// Learning streaks: the days a person did some learning (finished a lesson, took a quiz, answered a
// review question or handed in a project), counted in their own time zone.
import { pool } from './database';

// The browser sends its UTC offset (as Date.getTimezoneOffset gives it: minutes, positive west of UTC).
export const tzOf = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? Math.max(-900, Math.min(900, Math.round(n))) : 0; };
export const localDay = (tz: number, at = Date.now()) => new Date(at - tz * 60_000).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);

export const recordActivity = async (userId: string, tz: number) => {
  await pool.query('INSERT IGNORE INTO activity_days (userId, day) VALUES (?, ?)', [userId, localDay(tz)]);
};

export const getStreak = async (userId: string, tz: number) => {
  const [rows]: any[] = await pool.query("SELECT DATE_FORMAT(day, '%Y-%m-%d') AS d FROM activity_days WHERE userId = ? ORDER BY day DESC", [userId]);
  const days = new Set<string>(rows.map((r: any) => r.d));
  const today = localDay(tz);
  // A streak still counts today until the day is over, if yesterday was active.
  let current = 0;
  for (let d = days.has(today) ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) current++;
  let best = 0, run = 0, prev = '';
  for (const d of [...days].sort()) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  const week = Array.from({ length: 7 }, (_, i) => { const d = addDays(today, i - 6); return { day: d, active: days.has(d) }; });
  return { current, best, today: days.has(today), total: days.size, week };
};

export const getHeatmap = async (userId: string, tz: number, numDays = 84) => {
  const clamped = Math.max(7, Math.min(365, numDays));
  const today = localDay(tz);
  const startDay = addDays(today, -(clamped - 1));
  const startMs = Date.parse(startDay + 'T00:00:00Z') - 86_400_000;

  const [actRows]: any[] = await pool.query(
    "SELECT DATE_FORMAT(day, '%Y-%m-%d') AS d FROM activity_days WHERE userId = ? AND day >= ?",
    [userId, startDay],
  );
  const [lpRows]: any[] = await pool.query(
    'SELECT completedAt FROM lesson_progress WHERE userId = ? AND completedAt >= ?',
    [userId, startMs],
  );
  const [qpRows]: any[] = await pool.query(
    'SELECT updatedAt FROM quiz_progress WHERE userId = ? AND updatedAt >= ?',
    [userId, startMs],
  );

  const counts = new Map<string, number>();
  for (const r of actRows) counts.set(r.d, Math.max(1, counts.get(r.d) || 0));
  for (const r of lpRows) {
    const d = localDay(tz, Number(r.completedAt));
    counts.set(d, (counts.get(d) || 0) + 1);
  }
  for (const r of qpRows) {
    const d = localDay(tz, Number(r.updatedAt));
    counts.set(d, (counts.get(d) || 0) + 2);
  }

  const cells = Array.from({ length: clamped }, (_, i) => {
    const day = addDays(startDay, i);
    return { day, count: counts.get(day) || 0 };
  });
  const todayCount = counts.get(today) || 0;
  const activeDays = cells.filter(c => c.count > 0).length;
  return { today, todayCount, activeDays, cells };
};
