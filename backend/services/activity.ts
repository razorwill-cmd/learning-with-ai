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
  const [rows]: any[] = await pool.query("SELECT DATE_FORMAT(day, '%Y-%m-%d') AS d FROM activity_days WHERE userId = ? ORDER BY day DESC LIMIT 800", [userId]);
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
