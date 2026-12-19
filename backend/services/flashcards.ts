// Personal flashcards (from lesson highlights, key concepts, or written by hand), with spaced review.
import { v4 as uuid } from 'uuid';
import { pool } from './database';

const DAY = Number(process.env.REVIEW_DAY_MS) || 24 * 60 * 60 * 1000;
const INTERVALS = [1, 3, 7, 14, 30, 60, 120];
const MAX_CARDS = 2000;

const bad = (message: string, status = 400) => Object.assign(new Error(message), { status });
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const dueAfter = (stage: number, now: number) => Math.round(now + INTERVALS[stage] * DAY - DAY / 6);

export interface Flashcard {
  id: string;
  planId: string | null;
  lessonId: string | null;
  front: string;
  back: string;
  stage: number;
  dueAt: number;
  lapses: number;
  createdAt: number;
}

const row = (r: any): Flashcard => ({
  id: r.id, planId: r.planId || null, lessonId: r.lessonId || null,
  front: r.front, back: r.back, stage: Number(r.stage), dueAt: Number(r.dueAt),
  lapses: Number(r.lapses), createdAt: Number(r.createdAt),
});

export const listFlashcards = async (userId: string) => {
  const now = Date.now();
  const [rows]: any[] = await pool.query('SELECT * FROM flashcards WHERE userId = ? ORDER BY dueAt ASC LIMIT ?', [userId, MAX_CARDS]);
  const cards = rows.map(row);
  const due = cards.filter((c: Flashcard) => c.dueAt <= now).length;
  return { due, total: cards.length, cards };
};

export const addFlashcard = async (userId: string, input: any): Promise<Flashcard> => {
  const front = text(input?.front, 500);
  const back = text(input?.back, 2000);
  if (!front || !back) throw bad('Both front and back are required.');
  const [[{ n }]]: any = await pool.query('SELECT COUNT(*) AS n FROM flashcards WHERE userId = ?', [userId]);
  if (Number(n) >= MAX_CARDS) throw bad('You have reached the flashcard limit. Remove some first.');
  const rawPlanId = typeof input?.planId === 'string' && input.planId.trim() ? input.planId.trim().slice(0, 255) : null;
  if (rawPlanId) {
    const [ok]: any[] = await pool.query(
      'SELECT 1 FROM learning_plans WHERE id = ? AND (ownerId = ? OR JSON_CONTAINS(collaborators, CAST(? AS JSON))) LIMIT 1',
      [rawPlanId, userId, JSON.stringify(userId)],
    );
    if (!ok.length) throw bad('Course not found.', 404);
  }
  const now = Date.now();
  const card = {
    id: `fc-${uuid()}`, userId,
    planId: rawPlanId,
    lessonId: typeof input?.lessonId === 'string' && input.lessonId ? input.lessonId.slice(0, 64) : null,
    front, back, stage: 0, dueAt: now, lapses: 0, createdAt: now,
  };
  await pool.query('INSERT INTO flashcards SET ?', [card]);
  return row(card);
};

export const reviewFlashcard = async (userId: string, id: string, knew: boolean): Promise<Flashcard | null> => {
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [rows]: any[] = await c.query('SELECT * FROM flashcards WHERE id = ? AND userId = ? FOR UPDATE', [id, userId]);
    if (!rows.length) { await c.rollback(); return null; }
    const now = Date.now();
    // As with quiz questions, early practice and duplicate submissions keep the saved schedule.
    if (Number(rows[0].dueAt) > now) {
      await c.commit();
      return row(rows[0]);
    }
    const stage = knew ? Math.min(Number(rows[0].stage) + 1, INTERVALS.length - 1) : 0;
    const dueAt = dueAfter(stage, now);
    const lapses = Number(rows[0].lapses) + (knew ? 0 : 1);
    await c.query('UPDATE flashcards SET stage = ?, dueAt = ?, lapses = ? WHERE id = ? AND userId = ?', [stage, dueAt, lapses, id, userId]);
    await c.query('INSERT INTO review_log (userId, reviewedAt, correct) VALUES (?, ?, ?)', [userId, now, Boolean(knew)]);
    await c.commit();
    return row({ ...rows[0], stage, dueAt, lapses });
  } catch (error) {
    await c.rollback();
    throw error;
  } finally {
    c.release();
  }
};

export const removeFlashcard = async (userId: string, id: string): Promise<boolean> => {
  const [r]: any = await pool.query('DELETE FROM flashcards WHERE id = ? AND userId = ?', [id, userId]);
  return r.affectedRows > 0;
};
