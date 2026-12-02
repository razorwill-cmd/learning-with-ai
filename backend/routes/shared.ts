import express from 'express';
import jwt from 'jsonwebtoken';
import * as mysql from '../services/mysqlService';
import * as plans from '../services/planService';
import { recordActivity, tzOf } from '../services/activity';

export const JWT_SECRET = process.env.JWT_SECRET as string;
export const COOKIE_NAME = 'lwa_session';
export const MIN15 = 15 * 60 * 1000;
export const DAY = 24 * 60 * 60 * 1000;

export type Mw = (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<unknown> | unknown;

const parseCookie = (header: string | undefined, name: string): string | null => {
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return null;
};

export const readAuthToken = (req: express.Request): { token: string; fromCookie: boolean } | null => {
  const cookie = parseCookie(req.headers.cookie, COOKIE_NAME);
  if (cookie) return { token: cookie, fromCookie: true };
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return { token: t, fromCookie: false };
  }
  return null;
};

const isSecureCookie = (req: express.Request) =>
  req.secure || (process.env.APP_URL || '').startsWith('https://');

export const setSessionCookie = (res: express.Response, req: express.Request, token: string) => {
  const parts = [`${COOKIE_NAME}=${encodeURIComponent(token)}`, 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=604800'];
  if (isSecureCookie(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
};

export const clearSessionCookie = (res: express.Response, req: express.Request) => {
  const parts = [`${COOKIE_NAME}=`, 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=0'];
  if (isSecureCookie(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
};

export const authMiddleware: Mw = async (req, res, next) => {
  const found = readAuthToken(req);
  if (found) {
    let decoded: { id: string; tv?: number };
    try {
      decoded = jwt.verify(found.token, JWT_SECRET, { algorithms: ['HS256'] }) as unknown as { id: string; tv?: number };
    } catch {
      return res.status(401).json({ message: 'Token is invalid or expired' });
    }
    const user = await mysql.getUserById(decoded.id);
    if (user && (decoded.tv ?? 0) === (user.tokenVersion ?? 0)) {
      const { tokenVersion: _tv, ...cleanUser } = user; void _tv;
      req.user = cleanUser;
      // Seamlessly upgrade legacy Bearer clients to HttpOnly cookie on /auth/me.
      if (!found.fromCookie && req.path === '/api/auth/me') setSessionCookie(res, req, found.token);
      return next();
    }
  }
  return res.status(401).json({ message: 'Authorization token required' });
};

export const adminMiddleware: Mw = (req, res, next) =>
  req.user?.isAdmin ? next() : res.status(403).json({ message: 'Forbidden: Admin access required' });

export const selfOnly: Mw = (req, res, next) =>
  req.user!.id === req.params.userId ? next() : res.status(403).json({ message: 'You can only access your own data.' });

const planAccess = (ownerOnly: boolean): Mw => async (req, res, next) => {
  const plan = await plans.getPlanMeta(req.params.planId);
  const me = req.user!;
  const allowed = plan && (plan.ownerId === me.id || (!ownerOnly && plan.collaborators.includes(me.id)) || (ownerOnly && me.isAdmin));
  if (!plan || !allowed) return res.status(404).json({ message: 'Plan not found.' });
  return next();
};
export const planMember = planAccess(false);
export const planOwner = planAccess(true);

export const noteOwner: Mw = async (req, res, next) =>
  (await mysql.getNoteOwner(req.params.noteId)) === req.user!.id ? next() : res.status(404).json({ message: 'Note not found.' });

export const moduleOk: Mw = async (req, res, next) =>
  (await plans.moduleInPlan(req.params.moduleId, req.params.planId)) ? next() : res.status(404).json({ message: 'Module not found.' });

export const lessonOk: Mw = async (req, res, next) =>
  (await plans.lessonInPlan(req.params.lessonId, req.params.planId)) ? next() : res.status(404).json({ message: 'Lesson not found.' });

export const learned: Mw = (req, res, next) => {
  recordActivity(req.user!.id, tzOf(req.get('x-timezone-offset'))).catch(e => console.error('[streak]', e.message));
  next();
};

export const saved = (work: (req: express.Request) => Promise<unknown>) => async (req: express.Request, res: express.Response) => {
  await work(req);
  res.status(204).send();
};

export const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const words = new Intl.Segmenter(undefined, { granularity: 'word' });
export const wordCount = (t: string) => [...words.segment(t)].filter(s => s.isWordLike).length;
export const sendError = (res: express.Response, error: any) => { if (error?.status) return res.status(error.status).json({ message: error.message }); throw error; };

// Bounded in-memory rate limiter.
const attempts = new Map<string, { n: number; until: number }>();
const MAX_ATTEMPTS = 10_000;
let lastPrune = 0;
export const limited = (key: string, max: number, ms: number): boolean => {
  const now = Date.now();
  if (now - lastPrune > 60_000) {
    lastPrune = now;
    for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  }
  const a = attempts.get(key);
  if (!a || a.until < now) {
    if (attempts.size >= MAX_ATTEMPTS) {
      const oldest = attempts.keys().next().value;
      if (oldest !== undefined) attempts.delete(oldest);
    }
    attempts.set(key, { n: 1, until: now + ms });
    return false;
  }
  a.n += 1;
  return a.n > max;
};
