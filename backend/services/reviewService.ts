import { PoolConnection } from 'mysql2/promise';
import { QuizQuestion } from '../types';
import { pool } from './database';

// Spaced review. Each quiz question a person has answered becomes a card that returns at growing intervals.
const DAY = Number(process.env.REVIEW_DAY_MS) || 24 * 60 * 60 * 1000;
const INTERVALS = [1, 3, 7, 14, 30, 60, 120]; // days, by stage
const SESSION = 20;

// A little early, so reviewing each evening does not slip later every day.
const dueAfter = (stage: number, now: number) => Math.round(now + INTERVALS[stage] * DAY - DAY / 6);
const parse = (v: any): QuizQuestion[] => (typeof v === 'string' ? JSON.parse(v || '[]') : v) || [];
const bad = (message: string) => Object.assign(new Error(message), { status: 400 });

type Db = Pick<PoolConnection, 'query'>;

// Called after a quiz. Right answers start at 3 days, wrong ones at 1 day. Cards that already exist keep
// their schedule, unless the answer was wrong this time. A wrong answer counts as a miss (lapses), as in Review.
export const addCards = async (db: Db, userId: string, moduleId: string, results: boolean[]) => {
  const now = Date.now();
  for (const [position, right] of results.entries()) {
    const stage = right ? 1 : 0;
    await db.query(`INSERT INTO review_cards (userId, moduleId, position, stage, dueAt, lapses) VALUES (?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE dueAt = IF(?, dueAt, LEAST(dueAt, VALUES(dueAt))), stage = IF(?, stage, 0), lapses = lapses + IF(?, 0, 1)`,
      [userId, moduleId, position, stage, dueAfter(stage, now), right ? 0 : 1, right, right, right]);
  }
};

// Quiz questions this person answered wrong last time in this course, newest first: lessons revisit them.
export const weakSpots = async (userId: string, planId: string, max = 6): Promise<{ question: string; answer: string }[]> => {
  const [rows]: any[] = await pool.query(`SELECT c.position, m.quiz FROM review_cards c JOIN plan_modules m ON m.id = c.moduleId
    WHERE c.userId = ? AND m.planId = ? AND c.lapses > 0 AND c.stage = 0 ORDER BY c.dueAt DESC LIMIT ?`, [userId, planId, max]);
  return rows.map((r: any) => parse(r.quiz)[r.position]).filter(Boolean).map((q: QuizQuestion) => ({ question: String(q.question).slice(0, 300), answer: String(q.options[q.correctOptionIndex] ?? '').slice(0, 200) }));
};

// Only courses the person is still part of.
const MINE = `FROM review_cards c JOIN plan_modules m ON m.id = c.moduleId JOIN learning_plans p ON p.id = m.planId
  WHERE c.userId = ? AND (p.ownerId = ? OR JSON_CONTAINS(p.collaborators, CAST(? AS JSON))) AND c.position < JSON_LENGTH(m.quiz)`;
const mine = (userId: string) => [userId, userId, JSON.stringify(userId)];

const shuffle = <T>(list: T[]): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const keepOrder = (q: QuizQuestion) => q.options.some(o => /\b(all|none|both|neither) of\b|\b(both|neither) [A-D]\b/i.test(o));

// Weak spots: questions missed (in a quiz or in Review) and not yet answered right twice in a row since.
const WEAK = 'AND c.lapses > 0 AND c.stage <= 1';

// With weakOnly, the session is just the weak spots, due or not (answers before they're due are practice).
export const getReview = async (userId: string, tzMinutes: number, weakOnly = false) => {
  const now = Date.now();
  const [rows]: any[] = weakOnly
    ? await pool.query(`SELECT c.moduleId, c.position, c.stage, m.title AS moduleTitle, p.id AS planId, p.title AS planTitle, m.quiz ${MINE} ${WEAK} ORDER BY c.lapses DESC, c.dueAt LIMIT ?`, [...mine(userId), SESSION])
    : await pool.query(`SELECT c.moduleId, c.position, c.stage, m.title AS moduleTitle, p.id AS planId, p.title AS planTitle, m.quiz ${MINE} AND c.dueAt <= ? ORDER BY c.dueAt LIMIT ?`, [...mine(userId), now, SESSION]);
  const [[sum]]: any[] = await pool.query(`SELECT COUNT(*) AS total, COALESCE(SUM(c.dueAt <= ?), 0) AS due, COALESCE(SUM(c.lapses > 0 AND c.stage <= 1), 0) AS weak, MIN(IF(c.dueAt > ?, c.dueAt, NULL)) AS nextAt ${MINE}`, [now, now, ...mine(userId)]);
  const tz = Number.isFinite(tzMinutes) ? Math.max(-900, Math.min(900, tzMinutes)) : 0;
  const dayOf = (at: number) => Math.floor((at - tz * 60000) / 86400000); // the person's own calendar day
  const [log]: any[] = await pool.query('SELECT DISTINCT FLOOR((reviewedAt - ?) / 86400000) AS day FROM review_log WHERE userId = ? AND reviewedAt > ? ORDER BY day DESC', [tz * 60000, userId, now - 400 * 86400000]);
  const days = log.map((r: any) => Number(r.day));
  const today = dayOf(now);
  let streak = 0;
  for (let d = days[0] === today ? today : today - 1; days.includes(d); d--) streak++;
  return {
    due: weakOnly ? Number(sum.weak) : Number(sum.due), total: Number(sum.total), weak: Number(sum.weak), weakOnly, nextAt: sum.nextAt === null ? null : Number(sum.nextAt), streak, reviewedToday: days[0] === today,
    // The right answer stays on the server until the question is answered.
    cards: rows.map((r: any) => {
      const q = parse(r.quiz)[r.position];
      return { moduleId: r.moduleId, position: r.position, planId: r.planId, planTitle: r.planTitle, moduleTitle: r.moduleTitle, question: q.question, options: keepOrder(q) ? q.options : shuffle(q.options) };
    }),
  };
};

export const answerCard = async (userId: string, moduleId: string, position: number, answer: unknown) => {
  if (typeof answer !== 'string') throw bad('Please choose an answer.');
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [rows]: any[] = await c.query(`SELECT c.stage, c.dueAt, m.quiz ${MINE} AND c.moduleId = ? AND c.position = ? FOR UPDATE`, [...mine(userId), moduleId, position]);
    if (!rows.length) { await c.rollback(); return null; }
    const q = parse(rows[0].quiz)[position];
    if (!q.options.includes(answer)) throw bad('That is not one of the answers.');
    const correct = answer === q.options[q.correctOptionIndex];
    const now = Date.now();
    let nextAt = Number(rows[0].dueAt);
    // Answering again before it is due is practice: it does not change the schedule.
    if (nextAt <= now) {
      const stage = correct ? Math.min(rows[0].stage + 1, INTERVALS.length - 1) : 0;
      nextAt = dueAfter(stage, now);
      await c.query('UPDATE review_cards SET stage = ?, dueAt = ?, lapses = lapses + ? WHERE userId = ? AND moduleId = ? AND position = ?', [stage, nextAt, correct ? 0 : 1, userId, moduleId, position]);
      await c.query('INSERT INTO review_log (userId, reviewedAt, correct) VALUES (?, ?, ?)', [userId, now, correct]);
    }
    await c.commit();
    return { correct, correctOption: q.options[q.correctOptionIndex], explanation: q.explanation, nextAt };
  } catch (error) {
    await c.rollback();
    throw error;
  } finally {
    c.release();
  }
};

// Weak spots, most-missed first, with the right answer (the person has already answered each of them).
export const weakSpotList = async (userId: string) => {
  const [rows]: any[] = await pool.query(`SELECT c.moduleId, c.position, c.lapses, m.title AS moduleTitle, p.id AS planId, p.title AS planTitle, m.quiz ${MINE} ${WEAK} ORDER BY c.lapses DESC, c.dueAt LIMIT 200`, mine(userId));
  return rows.map((r: any) => {
    const q = parse(r.quiz)[r.position];
    return { planId: r.planId, planTitle: r.planTitle, moduleId: r.moduleId, moduleTitle: r.moduleTitle, position: r.position, question: q.question, answer: q.options[q.correctOptionIndex] ?? '', missed: Number(r.lapses) };
  });
};

// One of the person's own weak spots, for "Explain it"; null if it isn't theirs or no longer exists.
export const weakSpot = async (userId: string, moduleId: string, position: number) => {
  const [rows]: any[] = await pool.query(`SELECT m.title AS moduleTitle, p.title AS planTitle, m.quiz ${MINE} AND c.moduleId = ? AND c.position = ?`, [...mine(userId), moduleId, position]);
  if (!rows.length) return null;
  const q: QuizQuestion = parse(rows[0].quiz)[position];
  return { planTitle: rows[0].planTitle as string, moduleTitle: rows[0].moduleTitle as string, question: q.question, answer: q.options[q.correctOptionIndex] ?? '', explanation: q.explanation || '' };
};
