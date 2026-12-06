// Learning streaks: the days a person did some learning (finished a lesson, took a quiz, answered a
// review question or handed in a project), counted in their own time zone.
import { pool } from './database';

// The browser sends its UTC offset (as Date.getTimezoneOffset gives it: minutes, positive west of UTC).
export const tzOf = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? Math.max(-900, Math.min(900, Math.round(n))) : 0; };
export const localDay = (tz: number, at = Date.now()) => new Date(at - tz * 60_000).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);

const FREEZES_PER_WEEK = 2;

export const recordActivity = async (userId: string, tz: number) => {
  await pool.query('INSERT IGNORE INTO activity_days (userId, day) VALUES (?, ?)', [userId, localDay(tz)]);
};

export const getStreak = async (userId: string, tz: number) => {
  const [rows]: any[] = await pool.query("SELECT DATE_FORMAT(day, '%Y-%m-%d') AS d FROM activity_days WHERE userId = ? ORDER BY day DESC", [userId]);
  const [freezeRows]: any[] = await pool.query("SELECT DATE_FORMAT(day, '%Y-%m-%d') AS d FROM streak_freezes WHERE userId = ? ORDER BY day DESC", [userId]);
  const days = new Set<string>(rows.map((r: any) => r.d));
  const freezes = new Set<string>(freezeRows.map((r: any) => r.d));
  const covered = new Set<string>([...days, ...freezes]);

  const today = localDay(tz);
  const yesterday = addDays(today, -1);
  const twoDaysAgo = addDays(today, -2);

  // Rolling 7-day freeze budget (today back 6 days).
  let usedThisWeek = 0;
  for (let i = 0; i < 7; i++) {
    if (freezes.has(addDays(today, -i))) usedThisWeek++;
  }
  const freezesLeft = Math.max(0, FREEZES_PER_WEEK - usedThisWeek);

  // A streak still counts today until the day is over, if yesterday was active or frozen.
  // Freezes keep the streak unbroken, while counting active learning days (or covered days).
  let current = 0;
  for (let d = covered.has(today) ? today : yesterday; covered.has(d); d = addDays(d, -1)) {
    if (days.has(d) || freezes.has(d)) current++;
  }
  let best = 0, run = 0, prev = '';
  for (const d of [...covered].sort()) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    return { day: d, active: days.has(d), frozen: !days.has(d) && freezes.has(d) };
  });

  // Can rescue yesterday if yesterday wasn't active/frozen, 2 days ago WAS covered, and user has a freeze left.
  const canRescueYesterday = !covered.has(yesterday) && covered.has(twoDaysAgo) && freezesLeft > 0;

  return {
    current,
    best,
    today: days.has(today),
    frozenToday: !days.has(today) && freezes.has(today),
    total: days.size,
    week,
    freezesLeft,
    freezesMax: FREEZES_PER_WEEK,
    canRescueYesterday,
  };
};

export const freezeStreakDay = async (userId: string, tz: number, target: 'today' | 'yesterday' = 'today') => {
  const before = await getStreak(userId, tz);
  const today = localDay(tz);
  const day = target === 'yesterday' ? addDays(today, -1) : today;
  if (target === 'today' && (before.today || before.frozenToday)) return before;
  if (target === 'yesterday' && !before.canRescueYesterday) {
    throw Object.assign(new Error('Yesterday does not need a streak freeze.'), { status: 400 });
  }
  if (before.freezesLeft <= 0) {
    throw Object.assign(new Error('You have used both of your weekly Streak Freezes.'), { status: 400 });
  }
  await pool.query('INSERT IGNORE INTO streak_freezes (userId, day, createdAt) VALUES (?, ?, ?)', [userId, day, Date.now()]);
  return getStreak(userId, tz);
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
