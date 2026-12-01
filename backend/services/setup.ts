// First-run setup. While no account is an admin, the server prints a one-time setup code in its log.
// Whoever signs up with that code becomes the admin, so only the person running the server can claim a
// new copy of the app, even if strangers reach it first. The code lives in memory only: a restart makes
// a new one, and it stops working as soon as it is used.
import crypto from 'node:crypto';
import { pool } from './database';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // nothing that looks like another character
let code: string | null = null;
let busy = false; // one sign-up at a time may use the code, so two people can't both become admin

export const needsSetup = async (): Promise<boolean> => {
  const [rows]: any[] = await pool.query('SELECT 1 FROM users WHERE isAdmin = 1 LIMIT 1');
  return rows.length === 0;
};

const plain = (v: string) => v.replace(/[\s-]/g, '').toUpperCase();
const shown = (c: string) => c.match(/.{4}/g)!.join('-');
const same = (a: string, b: string) => {
  const h = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};

// Makes the code (once) and prints it where the owner can find it: `docker compose logs backend`.
const ensureCode = () => {
  if (code) return;
  code = Array.from(crypto.randomBytes(12), b => LETTERS[b % LETTERS.length]).join('');
  console.log(`\n  Setup code: ${shown(code)}\n  Open the app, choose Create account, and enter this code to become its admin.\n`);
};

// Called at startup, and whenever the sign-up page asks, so a code exists whenever setup is needed.
export const announceSetup = async (): Promise<boolean> => {
  const need = await needsSetup();
  if (need) ensureCode();
  else code = null;
  return need;
};

const fail = (status: number, message: string) => Object.assign(new Error(message), { status });

// Checks a setup code given at sign-up. No code given: null (an ordinary sign-up).
// Right code: the caller makes the account an admin, then calls finish() (or release() if that failed).
export const claimSetup = async (given: unknown): Promise<null | { release: () => void; finish: () => void }> => {
  if (typeof given !== 'string' || !plain(given)) return null;
  const typed = plain(given.slice(0, 64)); // a code is 12 characters; anything longer is cut before comparing
  if (!(await announceSetup())) throw fail(403, 'This site is already set up. Ask its admin for an invite link.');
  // A wrong code is turned away before the lock, so a guess can never make the owner wait.
  if (!code || !same(typed, code)) throw fail(403, "That setup code isn't right. Copy the newest one from the server log.");
  if (busy) throw fail(409, 'Someone is setting up this site right now. Try again in a moment.');
  busy = true;
  if (!code) { busy = false; throw fail(403, 'This site is already set up. Ask its admin for an invite link.'); } // used just now
  return {
    release: () => { busy = false; },
    finish: () => { code = null; busy = false; console.log('  Setup finished: the new admin can sign in.'); },
  };
};
