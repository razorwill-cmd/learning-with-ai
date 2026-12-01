// Who may sign up. Invite only (the default): a new account needs a single-use invite link that an admin made.
// Open: anyone can sign up. An admin switches between them on the Admin page; until they do, SIGNUP in .env decides.
// A new copy of the app is set up with the setup code from the server log instead (see setup.ts).
import crypto from 'node:crypto';
import { pool } from './database';
import { announceSetup } from './setup';
import { deleteSetting, getSetting, setSetting } from './settings';

export type SignupMode = 'invite' | 'open';
const FROM_ENV: SignupMode = (process.env.SIGNUP || 'invite') === 'open' ? 'open' : 'invite';
let mode: SignupMode | null = null; // read once, then kept in step by setSignupMode
export const signupMode = async (): Promise<SignupMode> => {
  if (mode) return mode;
  // A database error is not "nothing saved": it propagates, so sign-up fails closed instead of falling back to .env.
  const saved = await getSetting('signup_mode');
  mode ??= saved === 'open' || saved === 'invite' ? saved : FROM_ENV; // a switch made meanwhile wins
  return mode;
};
export const setSignupMode = async (next: SignupMode): Promise<void> => { await setSetting('signup_mode', next); mode = next; };
export const isInviteOnly = async (): Promise<boolean> => (await signupMode()) === 'invite';
// "Reset the app": back to SIGNUP in .env.
export const clearSignupMode = async (): Promise<void> => { await deleteSetting('signup_mode'); mode = null; };
const DAY = 86_400_000;
const LIFETIME_DAYS = [1, 7, 30];
const shape = (code: unknown) => typeof code === 'string' && /^[\w-]{16}$/.test(code);

export interface Invite { code: string; note: string; createdAt: number; expiresAt: number; usedAt: number | null; usedByName: string | null }

// Whether sign-up needs an invite, whether a given invite can be used, and whether the site still
// needs its first admin (then the sign-up page asks for the setup code).
export const signupStatus = async (code?: unknown): Promise<{ inviteOnly: boolean; invite: 'none' | 'valid' | 'used' | 'expired' | 'unknown'; setup: boolean }> => {
  const inviteOnly = await isInviteOnly(), setup = await announceSetup();
  if (!code) return { inviteOnly, invite: 'none', setup };
  if (!shape(code)) return { inviteOnly, invite: 'unknown', setup };
  const [[row]]: any[] = await pool.query('SELECT usedAt, expiresAt FROM signup_invites WHERE code = ?', [code]);
  return { inviteOnly, invite: !row ? 'unknown' : row.usedAt ? 'used' : Number(row.expiresAt) < Date.now() ? 'expired' : 'valid', setup };
};

// Takes the invite before the account is made, so two people cannot use the same link.
// Returns a function that hands it back if the account then cannot be made.
// While sign-up is open, a valid invite link is still used up (each link works once), but a used or broken
// one doesn't stop the sign-up.
export const claimInvite = async (code: unknown): Promise<{ release: () => Promise<void>; finish: (userId: string) => Promise<void> }> => {
  const none = { release: async () => undefined, finish: async () => undefined };
  const take = async () => {
    const now = Date.now();
    const [r]: any = await pool.query('UPDATE signup_invites SET usedAt = ? WHERE code = ? AND usedAt IS NULL AND expiresAt > ?', [now, code, now]);
    return r.affectedRows === 1;
  };
  const claimed = {
    release: async () => { await pool.query('UPDATE signup_invites SET usedAt = NULL WHERE code = ? AND usedBy IS NULL', [code]); },
    finish: async (userId: string) => { await pool.query('UPDATE signup_invites SET usedBy = ? WHERE code = ?', [userId, code]); },
  };
  if (!(await isInviteOnly())) return shape(code) && await take() ? claimed : none;
  const fail = (m: string) => Object.assign(new Error(m), { status: 403 });
  if (!shape(code)) throw fail('Sign-up is by invitation. Ask the person who runs this site for an invite link.');
  if (!(await take())) {
    const { invite } = await signupStatus(code);
    throw fail(invite === 'used' ? 'That invite link has already been used.' : invite === 'expired' ? 'That invite link has expired. Ask for a new one.' : 'That invite link is not valid.');
  }
  return claimed;
};

export const listInvites = async (): Promise<Invite[]> => {
  const [rows]: any[] = await pool.query(`SELECT i.code, i.note, i.createdAt, i.expiresAt, i.usedAt, u.name AS usedByName
    FROM signup_invites i LEFT JOIN users u ON u.id = i.usedBy ORDER BY i.createdAt DESC LIMIT 200`);
  return rows.map((r: any) => ({ code: r.code, note: r.note, createdAt: Number(r.createdAt), expiresAt: Number(r.expiresAt), usedAt: r.usedAt == null ? null : Number(r.usedAt), usedByName: r.usedByName ?? null }));
};

export const createInvite = async (adminId: string, body: any): Promise<Invite> => {
  const days = LIFETIME_DAYS.includes(Number(body?.days)) ? Number(body.days) : 7;
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 120) : '';
  const invite = { code: crypto.randomBytes(12).toString('base64url'), note, createdBy: adminId, createdAt: Date.now(), expiresAt: Date.now() + days * DAY };
  await pool.query('INSERT INTO signup_invites SET ?', [invite]);
  return { code: invite.code, note, createdAt: invite.createdAt, expiresAt: invite.expiresAt, usedAt: null, usedByName: null };
};

// Removing an unused invite cancels it. A used one is just taken off the list.
export const deleteInvite = async (code: string) => { await pool.query('DELETE FROM signup_invites WHERE code = ?', [code]); };
