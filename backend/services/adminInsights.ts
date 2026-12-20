import { pool } from './database';

export async function adminInsights(days: 7 | 30) {
  const today = new Date().toISOString().slice(0, 10);
  const start = Date.parse(today) - (days - 1) * 86400000;
  const first = new Date(start).toISOString().slice(0, 10);
  // Date-only activity follows each learner's recorded day. Timestamp events are bucketed in UTC.
  const [rows]: any[] = await pool.query(
    `SELECT DATE_FORMAT(day, '%Y-%m-%d') AS d, COUNT(*) AS active, 0 AS lessons, 0 AS reviews,
       0 AS correct, 0 AS calls, 0 AS cost FROM activity_days WHERE day BETWEEN ? AND ? GROUP BY day
     UNION ALL SELECT DATE_FORMAT(DATE_ADD('1970-01-01', INTERVAL FLOOR(completedAt/86400000) DAY), '%Y-%m-%d'),
       0, COUNT(*), 0, 0, 0, 0 FROM lesson_progress WHERE completedAt>=? GROUP BY 1
     UNION ALL SELECT DATE_FORMAT(DATE_ADD('1970-01-01', INTERVAL FLOOR(reviewedAt/86400000) DAY), '%Y-%m-%d'),
       0, 0, COUNT(*), SUM(correct), 0, 0 FROM review_log WHERE reviewedAt>=? GROUP BY 1
     UNION ALL SELECT DATE_FORMAT(day, '%Y-%m-%d'), 0, 0, 0, 0, SUM(calls), SUM(cost)
       FROM ai_usage WHERE day BETWEEN ? AND ? GROUP BY day`,
    [first, today, start, start, first, today]);
  const daily = Array.from({ length: days }, (_, i) => ({
    day: new Date(start + i * 86400000).toISOString().slice(0, 10),
    active: 0, lessons: 0, reviews: 0, correct: 0, calls: 0, cost: 0,
  }));
  for (const row of rows) {
    const day = daily.find(d => d.day === row.d);
    if (day) for (const k of ['active', 'lessons', 'reviews', 'correct', 'calls', 'cost'] as const) day[k] += Number(row[k]);
  }
  const [[summary]]: any[] = await pool.query(
    `SELECT (SELECT COUNT(DISTINCT userId) FROM activity_days WHERE day BETWEEN ? AND ?) AS active,
      (SELECT COUNT(*) FROM review_cards WHERE lapses>0 AND stage<2) AS weak,
      (SELECT COUNT(*) FROM ai_jobs WHERE status='running') AS running,
      (SELECT COUNT(*) FROM ai_jobs WHERE status='failed' AND updatedAt>=?) AS failed,
      (SELECT COUNT(*) FROM ai_jobs WHERE status='done' AND updatedAt>=?) AS done`,
    [first, today, Date.now() - 86400000, Date.now() - 86400000]);
  return { daily, active: Number(summary.active), weak: Number(summary.weak), running: Number(summary.running),
    done: Number(summary.done), failed: Number(summary.failed), at: Date.now() };
}
