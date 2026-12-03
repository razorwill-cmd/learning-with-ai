import crypto from 'node:crypto';
import { pool } from './database';

// App settings an admin changes from the Admin page. Secret values (API keys) are encrypted with a
// key derived from JWT_SECRET, so a database dump alone does not reveal them. If JWT_SECRET
// changes, saved secrets can no longer be read and have to be entered again.
const key = () => crypto.createHash('sha256').update(`app-settings:${process.env.JWT_SECRET}`).digest();

const seal = (text: string): string => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), body.toString('base64')].join('.');
};
const open = (stored: string): string | null => {
  try {
    const [v, iv, tag, body] = stored.split('.');
    if (v !== 'v1') return null;
    const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(body, 'base64')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
};

export const getSecret = async (name: string): Promise<string | null> => {
  const [rows]: any[] = await pool.query('SELECT value FROM app_settings WHERE name = ?', [name]);
  if (!rows.length) return null;
  const value = open(rows[0].value);
  if (value === null) console.error(`[settings] ${name} could not be read (JWT_SECRET changed?); enter it again on the Admin page.`);
  return value;
};
export const setSecret = async (name: string, value: string): Promise<void> => {
  await pool.query('INSERT INTO app_settings (name, value, updatedAt) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updatedAt = VALUES(updatedAt)', [name, seal(value), Date.now()]);
};
export const deleteSetting = async (name: string): Promise<void> => { await pool.query('DELETE FROM app_settings WHERE name = ?', [name]); };

// Plain settings (not secret), such as who may sign up.
export const getSetting = async (name: string): Promise<string | null> => {
  const [rows]: any[] = await pool.query('SELECT value FROM app_settings WHERE name = ?', [name]);
  return rows.length ? String(rows[0].value) : null;
};
export const setSetting = async (name: string, value: string): Promise<void> => {
  await pool.query('INSERT INTO app_settings (name, value, updatedAt) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updatedAt = VALUES(updatedAt)', [name, value, Date.now()]);
};

// Live chat is off by default; admins can toggle it in the Admin panel or set LIVE_CHAT=on in .env.
export const isLiveChatEnabled = async (): Promise<boolean> => {
  const saved = await getSetting('live_chat');
  if (saved === 'on') return true;
  if (saved === 'off') return false;
  return (process.env.LIVE_CHAT || '').trim().toLowerCase() === 'on';
};

export const setLiveChatEnabled = async (enabled: boolean): Promise<void> => {
  await setSetting('live_chat', enabled ? 'on' : 'off');
};
