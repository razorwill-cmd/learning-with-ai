import crypto from 'crypto';
import { pool } from './database';
import * as mysql from './mysqlService';
import * as plans from './planService';

export const DEMO_EMAIL = 'demo@learning-with-ai.local';
export const isDemoMode = () => (process.env.DEMO_MODE || '').trim().toLowerCase() === 'on';

let demoUserIdCache: string | null = null;

/**
 * Ensures the public demo account ("Alex Rivera") exists with the sample course
 * and a couple of starter flashcards so first-time demo visitors see a rich app.
 */
export const ensureDemoUser = async (): Promise<{ id: string; token: string }> => {
  const [rows]: any[] = await pool.query(
    'SELECT id, isAdmin, tokenVersion FROM users WHERE email = ? LIMIT 1',
    [DEMO_EMAIL],
  );
  if (rows.length > 0) {
    demoUserIdCache = rows[0].id;
    return { id: rows[0].id, token: mysql.signSessionToken(rows[0]) };
  }

  const randomPw = crypto.randomBytes(32).toString('hex');
  const created = await mysql.createUserWithEmailAndPassword('Alex Rivera', DEMO_EMAIL, randomPw, false);
  await pool.query("UPDATE users SET defaultTheme = 'dark', accent = 'teal' WHERE id = ?", [created.user.id]);
  const planId = await plans.addSampleCourse(created.user.id).catch(() => null);

  // Seed a couple of starter flashcards so Review & Flashcards feel alive immediately
  if (planId) {
    const now = Date.now();
    const starters = [
      ['What is active recall?', 'Pulling an idea out of memory (quizzing or explaining it) rather than passively re-reading.'],
      ['Why does spaced repetition work?', 'Reviewing just before you forget strengthens long-term memory far more than cramming.'],
    ];
    for (let i = 0; i < starters.length; i++) {
      await pool.query(
        'INSERT IGNORE INTO flashcards (id, userId, planId, lessonId, front, back, stage, dueAt, lapses, createdAt) VALUES (?, ?, ?, NULL, ?, ?, 0, ?, 0, ?)',
        [`demo-fc-${i}`, created.user.id, planId, starters[i][0], starters[i][1], now - 1000, now],
      ).catch(() => undefined);
    }
  }

  demoUserIdCache = created.user.id;
  return { id: created.user.id, token: created.token };
};

export const isDemoUserId = (userId: string) => isDemoMode() && Boolean(demoUserIdCache && userId === demoUserIdCache);
