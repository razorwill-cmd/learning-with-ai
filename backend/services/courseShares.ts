import crypto from 'crypto';
import { pool } from './database';
import * as plans from './planService';

export interface CourseShare {
  token: string;
  planId: string;
  createdAt: number;
}

const VALID_TOKEN = /^[A-Za-z0-9_-]{12,32}$/;

export const getShare = async (planId: string): Promise<CourseShare | null> => {
  const [rows]: any[] = await pool.query(
    'SELECT token, planId, createdAt FROM course_shares WHERE planId = ? LIMIT 1',
    [planId],
  );
  return rows[0] ? { token: rows[0].token, planId: rows[0].planId, createdAt: Number(rows[0].createdAt) } : null;
};

export const createShare = async (planId: string, userId: string): Promise<CourseShare> => {
  const existing = await getShare(planId);
  if (existing) return existing;
  const token = crypto.randomBytes(12).toString('base64url');
  const createdAt = Date.now();
  await pool.query('INSERT INTO course_shares SET ?', [{ token, planId, createdBy: userId, createdAt }]);
  return { token, planId, createdAt };
};

export const revokeShare = async (planId: string): Promise<void> => {
  await pool.query('DELETE FROM course_shares WHERE planId = ?', [planId]);
};

export const lookupSharedCourse = async (token: string) => {
  if (!VALID_TOKEN.test(token)) return null;
  const [rows]: any[] = await pool.query(
    `SELECT s.token, s.planId, s.createdAt, u.name AS authorName
     FROM course_shares s
     JOIN users u ON u.id = s.createdBy
     WHERE s.token = ? LIMIT 1`,
    [token],
  );
  if (!rows.length) return null;
  const row = rows[0];
  const bundle = await plans.exportSingleCourse(row.planId, '');
  if (!bundle?.course) return null;
  return {
    token: row.token as string,
    author: String(row.authorName || 'A learner'),
    createdAt: Number(row.createdAt),
    course: bundle.course,
  };
};

export const cloneSharedCourse = async (token: string, userId: string) => {
  const shared = await lookupSharedCourse(token);
  if (!shared) return null;
  return plans.importSingleCourse(userId, { format: 'learning-with-ai-course', version: 1, course: shared.course });
};
