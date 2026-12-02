import { PoolConnection } from 'mysql2/promise';
import { v4 as uuid } from 'uuid';
import { pool } from './database';

// Passages a person marked in a lesson, each with an optional note. Private to their owner, even on a shared course.
// A highlight is found again in the lesson by its quote and a little text either side; the page decides whether
// the passage is still there.
export interface Highlight { id: string; planId: string; lessonId: string; part: number; quote: string; prefix: string; suffix: string; note: string; createdAt: number; updatedAt: number }

const PER_LESSON = 500, PER_PERSON = 5000;
const bad = (message: string) => Object.assign(new Error(message), { status: 400 });
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const row = (r: any): Highlight => ({ id: r.id, planId: r.planId, lessonId: r.lessonId, part: Number(r.part), quote: r.quote, prefix: r.prefix, suffix: r.suffix, note: r.note || '', createdAt: Number(r.createdAt), updatedAt: Number(r.updatedAt) });

// Every highlight on courses the person can still open, newest first, with the course and lesson titles.
export const listHighlights = async (userId: string) => {
  const [rows]: any[] = await pool.query(`SELECT h.*, l.title AS lessonTitle, p.title AS planTitle FROM highlights h
    JOIN plan_lessons l ON l.id = h.lessonId JOIN plan_modules m ON m.id = l.moduleId JOIN learning_plans p ON p.id = m.planId
    WHERE h.userId = ? AND (p.ownerId = ? OR JSON_CONTAINS(p.collaborators, CAST(? AS JSON))) ORDER BY h.createdAt DESC LIMIT ${PER_PERSON}`, [userId, userId, JSON.stringify(userId)]);
  return rows.map((r: any) => ({ ...row(r), lessonTitle: r.lessonTitle as string, planTitle: r.planTitle as string }));
};

export const lessonHighlights = async (userId: string, lessonId: string): Promise<Highlight[]> => {
  const [rows]: any[] = await pool.query('SELECT * FROM highlights WHERE userId = ? AND lessonId = ? ORDER BY createdAt LIMIT ?', [userId, lessonId, PER_LESSON]);
  return rows.map(row);
};

const fields = (input: any) => {
  const quote = text(input?.quote, 2000).trim();
  const part = Number(input?.part);
  if (!quote) throw bad('Select some text to highlight.');
  if (!Number.isInteger(part) || part < 0 || part > 999) throw bad('That passage is not part of the lesson.');
  return { part, quote, prefix: text(input?.prefix, 64), suffix: text(input?.suffix, 64), note: text(input?.note, 4000).trim() || null };
};

export const addHighlight = async (userId: string, planId: string, lessonId: string, input: any, db: Pick<PoolConnection, 'query'> = pool): Promise<Highlight> => {
  const f = fields(input);
  const [[{ here, total }]]: any = await db.query('SELECT SUM(lessonId = ?) AS here, COUNT(*) AS total FROM highlights WHERE userId = ?', [lessonId, userId]);
  if (Number(here) >= PER_LESSON) throw bad('This lesson has as many highlights as it can hold. Remove some first.');
  if (Number(total) >= PER_PERSON) throw bad('You have as many highlights as the app keeps. Remove some first.');
  const given = Number(input?.createdAt);
  const now = db !== pool && Number.isSafeInteger(given) && given > 0 ? given : Date.now(); // a backup keeps its dates, if they make sense
  const h = { id: `hl-${uuid()}`, userId, planId, lessonId, ...f, createdAt: now, updatedAt: now };
  await db.query('INSERT INTO highlights SET ?', [h]);
  return row(h);
};

// Only the owner's own highlight; null (404) for anyone else's, so its existence isn't revealed.
export const setHighlightNote = async (userId: string, id: string, note: unknown): Promise<Highlight | null> => {
  const [r]: any = await pool.query('UPDATE highlights SET note = ?, updatedAt = ? WHERE id = ? AND userId = ?', [text(note, 4000).trim() || null, Date.now(), id, userId]);
  if (!r.affectedRows) return null;
  const [rows]: any[] = await pool.query('SELECT * FROM highlights WHERE id = ?', [id]);
  return rows[0] ? row(rows[0]) : null;
};

export const removeHighlight = async (userId: string, id: string): Promise<boolean> => {
  const [r]: any = await pool.query('DELETE FROM highlights WHERE id = ? AND userId = ?', [id, userId]);
  return r.affectedRows > 0;
};

// Backups: each lesson carries its owner's highlights, and an import re-creates them on the new lesson.
export const highlightsByLesson = async (userId: string): Promise<Map<string, Omit<Highlight, 'id' | 'planId' | 'lessonId'>[]>> => {
  const [rows]: any[] = await pool.query('SELECT * FROM highlights WHERE userId = ? ORDER BY createdAt', [userId]);
  const out = new Map<string, Omit<Highlight, 'id' | 'planId' | 'lessonId'>[]>();
  for (const r of rows) {
    const h = row(r);
    const kept = { part: h.part, quote: h.quote, prefix: h.prefix, suffix: h.suffix, note: h.note, createdAt: h.createdAt, updatedAt: h.updatedAt };
    out.set(h.lessonId, [...(out.get(h.lessonId) || []), kept]);
  }
  return out;
};
export const importHighlights = async (c: PoolConnection, userId: string, planId: string, lessonId: string, list: unknown) => {
  if (!Array.isArray(list)) return;
  for (const h of list.slice(0, PER_LESSON)) {
    try { await addHighlight(userId, planId, lessonId, h, c); } catch (e: any) { if (e?.status !== 400) throw e; } // a damaged entry is skipped
  }
};
