import { PoolConnection } from 'mysql2/promise';
import { QuizQuestion } from '../types';
import { pool } from './database';

// Spaced review. Each question a person has answered, in a module quiz or in the quick review after a lesson, becomes
// a card that returns at growing intervals. A card's position says which question it is: below 1000 its place in the
// module's quiz (at most 50), from 1000 a lesson's question (see lessonCard in quickQuestions.ts).
const DAY = Number(process.env.REVIEW_DAY_MS) || 24 * 60 * 60 * 1000;
const INTERVALS = [1, 3, 7, 14, 30, 60, 120]; // days, by stage
const SESSION = 200; // Match the Weak spots list so "Practice all" includes every displayed question.

// A little early, so reviewing each evening does not slip later every day.
const dueAfter = (stage: number, now: number) => Math.round(now + INTERVALS[stage] * DAY - DAY / 6);
const parse = (v: any): QuizQuestion => (typeof v === 'string' ? JSON.parse(v) : v);
// For SQL, with review_cards as c and plan_modules as m: the card's lesson (l) if it has one, and its question. The
// question is null when it's no longer there.
const LESSON = 'LEFT JOIN plan_lessons l ON c.position >= 1000 AND l.moduleId = c.moduleId AND l.position = (c.position - 1000) DIV 10';
const QUESTION = "IF(c.position < 1000, JSON_EXTRACT(m.quiz, CONCAT('$[', c.position, ']')), JSON_EXTRACT(l.quickReview, CONCAT('$[', (c.position - 1000) MOD 10, ']')))";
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

// After the quick review of a lesson: the same start as after a quiz. A question already answered keeps its card.
export const addLessonCard = async (userId: string, moduleId: string, position: number, right: boolean): Promise<boolean> => {
  const stage = right ? 1 : 0;
  const now = Date.now();
  const [res]: any = await pool.query('INSERT IGNORE INTO review_cards (userId, moduleId, position, stage, dueAt, lapses) VALUES (?, ?, ?, ?, ?, ?)', [userId, moduleId, position, stage, dueAfter(stage, now), right ? 0 : 1]);
  if (res.affectedRows > 0) {
    await pool.query('INSERT INTO review_log (userId, reviewedAt, correct) VALUES (?, ?, ?)', [userId, now, right]);
    return true;
  }
  return false;
};
// Everyone's cards for a lesson's questions, when those questions go.
export const dropLessonCards = async (db: Db, lessonId: string) => {
  await db.query('DELETE c FROM review_cards c JOIN plan_lessons l ON l.moduleId = c.moduleId WHERE l.id = ? AND c.position >= 1000 AND (c.position - 1000) DIV 10 = l.position', [lessonId]);
};

// Questions this person answered wrong last time in this course, newest first: lessons revisit them.
export const weakSpots = async (userId: string, planId: string, max = 6): Promise<{ question: string; answer: string }[]> => {
  const [rows]: any[] = await pool.query(`SELECT ${QUESTION} AS question FROM review_cards c JOIN plan_modules m ON m.id = c.moduleId ${LESSON}
    WHERE c.userId = ? AND m.planId = ? AND c.lapses > 0 AND c.stage = 0 ORDER BY c.dueAt DESC LIMIT ?`, [userId, planId, max]);
  return rows.map((r: any) => parse(r.question)).filter(Boolean).map((q: QuizQuestion) => ({ question: String(q.question).slice(0, 300), answer: String(q.options[q.correctOptionIndex] ?? '').slice(0, 200) }));
};

// Only courses the person is still part of.
const MINE = `FROM review_cards c JOIN plan_modules m ON m.id = c.moduleId JOIN learning_plans p ON p.id = m.planId ${LESSON}
  WHERE c.userId = ? AND (p.ownerId = ? OR JSON_CONTAINS(p.collaborators, CAST(? AS JSON))) AND ${QUESTION} IS NOT NULL`;
const mine = (userId: string) => [userId, userId, JSON.stringify(userId)];

const shuffle = <T>(list: T[]): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const keepOrder = (q: QuizQuestion) => q.options.some(o => /\b(all|none|both|neither) of\b|\b(both|neither) [A-D]\b/i.test(o));

// Weak spots: questions missed (in a quiz or in Review) and not yet answered right twice in a row since.
const WEAK = 'AND c.lapses > 0 AND c.stage <= 1';
const WEAK_ORDER = 'ORDER BY c.lapses DESC, c.dueAt, c.moduleId, c.position';

// With weakOnly, the session is just the weak spots, due or not (answers before they're due are practice).
// With a module too, just that module's.
export const getReview = async (userId: string, tzMinutes: number, weakOnly = false, moduleId?: string) => {
  const now = Date.now();
  const only = weakOnly && moduleId ? 'AND c.moduleId = ?' : '';
  const args = only ? [...mine(userId), moduleId] : mine(userId);
  const [rows]: any[] = weakOnly
    ? await pool.query(`SELECT c.moduleId, c.position, c.stage, c.lapses, c.dueAt, m.title AS moduleTitle, p.id AS planId, p.title AS planTitle, ${QUESTION} AS question ${MINE} ${only} ${WEAK} ${WEAK_ORDER} LIMIT ?`, [...args, SESSION])
    : await pool.query(`SELECT c.moduleId, c.position, c.stage, c.lapses, c.dueAt, (c.lapses > 0 AND c.stage <= 1) AS weak, m.title AS moduleTitle, p.id AS planId, p.title AS planTitle, ${QUESTION} AS question ${MINE} AND c.dueAt <= ? ORDER BY (c.lapses > 0 AND c.stage <= 1) DESC, c.dueAt LIMIT ?`, [...mine(userId), now, SESSION]);
  // How many are due in each course, most first.
  const [courses]: any[] = weakOnly ? [[]] : await pool.query(`SELECT p.id AS planId, p.title, COUNT(*) AS due ${MINE} AND c.dueAt <= ? GROUP BY p.id, p.title ORDER BY due DESC, p.title`, [...mine(userId), now]);
  const [[sum]]: any[] = await pool.query(`SELECT
    (SELECT COUNT(*) FROM flashcards WHERE userId = ? AND dueAt <= ?) AS flashcardsDue,
    COUNT(*) AS total, COALESCE(SUM(c.dueAt <= ?), 0) AS due, COALESCE(SUM(c.lapses > 0 AND c.stage <= 1), 0) AS weak, MIN(IF(c.dueAt > ?, c.dueAt, NULL)) AS nextAt ${MINE} ${only}`, [userId, now, now, now, ...args]);
  const tz = Number.isFinite(tzMinutes) ? Math.max(-900, Math.min(900, tzMinutes)) : 0;
  const dayOf = (at: number) => Math.floor((at - tz * 60000) / 86400000); // the person's own calendar day
  const [log]: any[] = await pool.query('SELECT DISTINCT FLOOR((reviewedAt - ?) / 86400000) AS day FROM review_log WHERE userId = ? AND reviewedAt > ? ORDER BY day DESC', [tz * 60000, userId, now - 400 * 86400000]);
  const days = log.map((r: any) => Number(r.day));
  const today = dayOf(now);
  let streak = 0;
  for (let d = days[0] === today ? today : today - 1; days.includes(d); d--) streak++;
  return {
    flashcardsDue: weakOnly ? 0 : Number(sum.flashcardsDue),
    due: weakOnly ? Number(sum.weak) : Number(sum.due), total: Number(sum.total), weak: Number(sum.weak), weakOnly, nextAt: sum.nextAt === null ? null : Number(sum.nextAt), streak, reviewedToday: days[0] === today,
    courses: courses.map((r: any) => ({ planId: r.planId as string, title: r.title as string, due: Number(r.due) })),
    // The right answer stays on the server until the question is answered.
    cards: rows.map((r: any) => {
      const q = parse(r.question);
      return { stage: Number(r.stage), lapses: Number(r.lapses), dueAt: Number(r.dueAt), ...(weakOnly ? {} : { weak: Boolean(Number(r.weak)) }), moduleId: r.moduleId, position: r.position, planId: r.planId, planTitle: r.planTitle, moduleTitle: r.moduleTitle, question: q.question, options: keepOrder(q) ? q.options : shuffle(q.options) };
    }),
  };
};

// Every review question's place in the schedule, and whether it is a weak spot, for Learning Analytics.
export const reviewSchedule = async (userId: string): Promise<{ moduleId: string; position: number; dueAt: number; weak: boolean }[]> => {
  const [rows]: any[] = await pool.query(`SELECT c.moduleId, c.position, c.dueAt, (c.lapses > 0 AND c.stage <= 1) AS weak ${MINE}`, mine(userId));
  return rows.map((r: any) => ({ moduleId: r.moduleId, position: Number(r.position), dueAt: Number(r.dueAt), weak: Boolean(Number(r.weak)) }));
};

export const answerCard = async (userId: string, moduleId: string, position: number, answer: unknown) => {
  if (typeof answer !== 'string') throw bad('Please choose an answer.');
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [rows]: any[] = await c.query(`SELECT c.stage, c.dueAt, ${QUESTION} AS question ${MINE} AND c.moduleId = ? AND c.position = ? FOR UPDATE`, [...mine(userId), moduleId, position]);
    if (!rows.length) { await c.rollback(); return null; }
    const q = parse(rows[0].question);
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

// "Right, but I guessed": a question just answered right comes back in a day instead, with no miss counted. Only
// ever earlier: a question already due in a day or less, or not answered right since it was due, is left as it is.
export const guessedCard = async (userId: string, moduleId: string, position: number): Promise<{ nextAt: number } | null> => {
  const nextAt = dueAfter(0, Date.now());
  const [r]: any = await pool.query('UPDATE review_cards SET stage = 0, dueAt = ? WHERE userId = ? AND moduleId = ? AND position = ? AND stage >= 1 AND dueAt > ?', [nextAt, userId, moduleId, position, nextAt]);
  return r.affectedRows ? { nextAt } : null;
};

// Weak spots, most-missed first, with the right answer (the person has already answered each of them), the lesson a
// question came from (null for a module quiz's), right answers in a row since the last miss, and when it is due.
export const weakSpotList = async (userId: string) => {
  const [rows]: any[] = await pool.query(`SELECT c.moduleId, c.position, c.lapses, c.stage, c.dueAt, l.id AS lessonId, m.title AS moduleTitle, p.id AS planId, p.title AS planTitle, ${QUESTION} AS question ${MINE} ${WEAK} ${WEAK_ORDER} LIMIT ?`, [...mine(userId), SESSION]);
  return rows.map((r: any) => {
    const q = parse(r.question);
    return { planId: r.planId, planTitle: r.planTitle, moduleId: r.moduleId, moduleTitle: r.moduleTitle, position: r.position, question: q.question, answer: q.options[q.correctOptionIndex] ?? '', missed: Number(r.lapses),
      lessonId: (r.lessonId as string | null) ?? null, rightInARow: Number(r.stage), dueAt: Number(r.dueAt) };
  });
};

// One of the person's own weak spots, for "Explain it"; null if it isn't theirs or no longer exists.
export const weakSpot = async (userId: string, moduleId: string, position: number) => {
  const [rows]: any[] = await pool.query(`SELECT m.title AS moduleTitle, p.title AS planTitle, ${QUESTION} AS question ${MINE} AND c.moduleId = ? AND c.position = ?`, [...mine(userId), moduleId, position]);
  if (!rows.length) return null;
  const q = parse(rows[0].question);
  return { planTitle: rows[0].planTitle as string, moduleTitle: rows[0].moduleTitle as string, question: q.question, answer: q.options[q.correctOptionIndex] ?? '', explanation: q.explanation || '' };
};
