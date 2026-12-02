// Admin-issued one-time password reset links. No email server needed: an admin creates a link
// on the Admin page and sends it to the person, who picks a new password.
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { pool } from './database';

const bad = (message: string, status = 400) => Object.assign(new Error(message), { status });
const DAY = 24 * 60 * 60 * 1000;

export const createResetLink = async (adminId: string, userId: string): Promise<{ code: string; expiresAt: number }> => {
  const [[user]]: any[] = await pool.query('SELECT id FROM users WHERE id = ?', [userId]);
  if (!user) throw bad('User not found.', 404);
  const code = crypto.randomBytes(9).toString('base64url');
  const now = Date.now(), expiresAt = now + DAY;
  await pool.query('INSERT INTO password_resets SET ?', [{ code, userId, createdBy: adminId, createdAt: now, expiresAt, usedAt: null }]);
  return { code, expiresAt };
};

export const lookupReset = async (code: string): Promise<{ status: 'valid' | 'used' | 'expired' | 'unknown'; name?: string }> => {
  if (!/^[\w-]{8,32}$/.test(code)) return { status: 'unknown' };
  const [rows]: any[] = await pool.query(
    'SELECT r.expiresAt, r.usedAt, u.name FROM password_resets r JOIN users u ON u.id = r.userId WHERE r.code = ?',
    [code]
  );
  if (!rows.length) return { status: 'unknown' };
  const r = rows[0];
  if (r.usedAt) return { status: 'used' };
  if (Number(r.expiresAt) <= Date.now()) return { status: 'expired' };
  return { status: 'valid', name: r.name };
};

export const consumeReset = async (code: string, newPassword: unknown): Promise<void> => {
  if (!/^[\w-]{8,32}$/.test(code)) throw bad('This reset link is not valid.', 400);
  if (typeof newPassword !== 'string' || newPassword.length < 8 || Buffer.byteLength(newPassword) > 72) {
    throw bad('Password must be between 8 and 72 characters.', 400);
  }
  const passwordHash = await bcrypt.hash(newPassword, 10);
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [rows]: any[] = await c.query('SELECT userId, expiresAt, usedAt FROM password_resets WHERE code = ? FOR UPDATE', [code]);
    if (!rows.length) throw bad('This reset link is not valid.', 404);
    if (rows[0].usedAt) throw bad('This reset link has already been used.', 400);
    if (Number(rows[0].expiresAt) <= Date.now()) throw bad('This reset link has expired. Ask an admin for a new one.', 400);
    await c.query('UPDATE password_resets SET usedAt = ? WHERE code = ?', [Date.now(), code]);
    await c.query('UPDATE users SET passwordHash = ?, tokenVersion = tokenVersion + 1 WHERE id = ?', [passwordHash, rows[0].userId]);
    await c.commit();
  } catch (error) {
    await c.rollback();
    throw error;
  } finally {
    c.release();
  }
};
