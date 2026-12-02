// Certificates of completion. Issued when a learner has passed every module's quiz in a course.
// Each has a public link anyone can open to check it, showing only the name, course, date and
// result. The learner can remove the link; issuing again later makes a new one.
import crypto from 'node:crypto';
import { pool } from './database';

const bad = (message: string, status = 400) => Object.assign(new Error(message), { status });
const code = () => crypto.randomBytes(9).toString('base64url'); // 12 characters, not guessable

export interface Certificate { code: string; name: string; course: string; modules: number; score: number; issuedAt: number }

const mine = async (userId: string, planId: string): Promise<Certificate | null> => {
  const [rows]: any[] = await pool.query('SELECT code, name, course, modules, score, issuedAt FROM certificates WHERE userId = ? AND planId = ?', [userId, planId]);
  return rows[0] ? { ...rows[0], issuedAt: Number(rows[0].issuedAt) } : null;
};
export const getMyCertificate = mine;

export const issueCertificate = async (userId: string, planId: string): Promise<Certificate> => {
  const have = await mine(userId, planId);
  if (have) return have;
  const [[plan]]: any[] = await pool.query('SELECT title FROM learning_plans WHERE id = ?', [planId]);
  const [mods]: any[] = await pool.query(`SELECT m.id, q.passed, q.bestScore FROM plan_modules m
    LEFT JOIN quiz_progress q ON q.moduleId = m.id AND q.userId = ? WHERE m.planId = ?`, [userId, planId]);
  if (!plan || !mods.length) throw bad('Course not found.', 404);
  if (!mods.every((m: any) => m.passed)) throw bad('Pass every module\'s quiz to earn the certificate.');
  const [[user]]: any[] = await pool.query('SELECT name FROM users WHERE id = ?', [userId]);
  const score = Math.round(mods.reduce((n: number, m: any) => n + Number(m.bestScore || 0), 0) / mods.length);
  const cert = { code: code(), name: String(user?.name || 'Learner').slice(0, 120), course: String(plan.title).slice(0, 300), modules: mods.length, score, issuedAt: Date.now() };
  try {
    await pool.query('INSERT INTO certificates SET ?', [{ ...cert, userId, planId }]);
  } catch (e: any) {
    if (e?.code === 'ER_DUP_ENTRY') {
      const existing = await mine(userId, planId);
      if (existing) return existing;
      cert.code = code();
      await pool.query('INSERT INTO certificates SET ?', [{ ...cert, userId, planId }]);
    } else throw e;
  }
  return cert;
};

export const removeCertificate = async (userId: string, planId: string) => { await pool.query('DELETE FROM certificates WHERE userId = ? AND planId = ?', [userId, planId]); };

// Public: what the link shows.
export const lookupCertificate = async (value: string): Promise<Certificate | null> => {
  if (!/^[\w-]{8,32}$/.test(value)) return null;
  const [rows]: any[] = await pool.query('SELECT code, name, course, modules, score, issuedAt FROM certificates WHERE code = ?', [value]);
  return rows[0] ? { ...rows[0], issuedAt: Number(rows[0].issuedAt) } : null;
};
