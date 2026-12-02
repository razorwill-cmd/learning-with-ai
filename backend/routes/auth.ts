import express from 'express';
import jwt from 'jsonwebtoken';
import * as mysql from '../services/mysqlService';
import * as plans from '../services/planService';
import * as passwordResets from '../services/passwordResets';
import { claimInvite, isInviteOnly, signupStatus } from '../services/invites';
import { claimSetup } from '../services/setup';
import { SAMPLE_COURSE } from '../services/sampleCourse';
import { parseBody, v } from '../lib/validate';
import { JWT_SECRET, MIN15, authMiddleware, clearSessionCookie, limited, readAuthToken, selfOnly, setSessionCookie, text } from './shared';

const registerSchema = v.object({
  name: v.string({ min: 1, max: 100, message: 'A valid name, email and password of at least 8 characters are required.' }),
  email: v.email('A valid name, email and password of at least 8 characters are required.'),
  password: v.password('A valid name, email and password of at least 8 characters are required.'),
});

const loginSchema = v.object({
  email: v.email('Email and password are required.'),
  password: v.string({ min: 1, trim: false, message: 'Email and password are required.' }),
});

export const mountAuthRoutes = (app: express.Express) => {
  app.get('/api/auth/signup', async (req, res) => {
    if (limited(`signup:${req.ip}`, 60, MIN15)) return res.status(429).json({ message: 'Too many requests.' });
    res.json(await signupStatus(text(req.query.invite, 64)));
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      if (limited(`reg:${req.ip}`, 10, MIN15)) return res.status(429).json({ message: 'Too many sign-ups. Please try again later.' });
      const { name, email, password } = parseBody(registerSchema, req.body);
      const invite = text(req.body.invite, 64);
      const setupCode = text(req.body.setupCode, 64);
      const isAdmin = Boolean(setupCode && (await claimSetup(setupCode)));
      if (setupCode && !isAdmin) return res.status(403).json({ message: 'That setup code did not match. Check the server log for the latest one.' });
      const inviteOnly = await isInviteOnly();
      let claimed: Awaited<ReturnType<typeof claimInvite>> | null = null;
      if (!isAdmin && (inviteOnly || invite)) {
        try {
          claimed = await claimInvite(invite);
        } catch (e: any) {
          if (inviteOnly) return res.status(e?.status || 403).json({ message: e?.message || 'Sign-up is by invite only. Ask the person running this site for an invite link.' });
        }
      }
      let result: Awaited<ReturnType<typeof mysql.createUserWithEmailAndPassword>>;
      try {
        result = await mysql.createUserWithEmailAndPassword(name, email, password, isAdmin);
      } catch (e) {
        if (claimed) await claimed.release().catch(() => undefined);
        throw e;
      }
      if (claimed) await claimed.finish(result.user.id).catch(() => undefined);
      if (process.env.SAMPLE_COURSE !== 'off') await plans.addSampleCourse(result.user.id).catch(e => console.error('Sample course seed failed:', e));
      setSessionCookie(res, req, result.token);
      res.status(201).json(result);
    } catch (error: any) {
      if (error?.status === 400) return res.status(400).json({ message: error.message });
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'An account with this email already exists.' });
      console.error('Register Error:', error);
      res.status(500).json({ message: 'An internal server error occurred.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = parseBody(loginSchema, req.body);
      if (limited(`login-ip:${req.ip}`, 60, MIN15) || limited(`login:${req.ip}:${email}`, 10, MIN15)) {
        return res.status(429).json({ message: 'Too many attempts. Please wait 15 minutes and try again.' });
      }
      const result = await mysql.signInWithEmailAndPassword(email, password);
      setSessionCookie(res, req, result.token);
      res.json(result);
    } catch (error: any) {
      if (error?.status === 400) return res.status(400).json({ message: error.message });
      if (error.message?.includes('Invalid credentials')) return res.status(401).json({ message: 'Invalid credentials.' });
      console.error('Login Error:', error);
      res.status(500).json({ message: 'An internal server error occurred.' });
    }
  });

  app.get('/api/auth/me', authMiddleware, (req, res) => res.json(req.user));

  app.post('/api/auth/logout', async (req, res) => {
    const found = readAuthToken(req);
    if (found) {
      try {
        const decoded = jwt.verify(found.token, JWT_SECRET, { algorithms: ['HS256'] }) as unknown as { id: string };
        if (decoded?.id) await mysql.revokeUserSessions(decoded.id);
      } catch { /* already invalid */ }
    }
    clearSessionCookie(res, req);
    res.status(204).send();
  });

  app.get('/api/auth/reset/:code', async (req, res) => {
    if (limited(`reset-get:${req.ip}`, 30, MIN15)) return res.status(429).json({ message: 'Too many requests. Please wait a few minutes.' });
    res.json(await passwordResets.lookupReset(req.params.code));
  });

  app.post('/api/auth/reset/:code', async (req, res) => {
    if (limited(`reset-post:${req.ip}`, 10, MIN15)) return res.status(429).json({ message: 'Too many attempts. Please wait 15 minutes and try again.' });
    try {
      await passwordResets.consumeReset(req.params.code, req.body?.password);
      res.status(204).send();
    } catch (error: any) {
      if (error?.status) return res.status(error.status).json({ message: error.message });
      console.error('Password Reset Error:', error);
      res.status(500).json({ message: 'Could not reset password.' });
    }
  });

  app.get('/api/sample', authMiddleware, (_req, res) => {
    res.json({ title: SAMPLE_COURSE.title, modules: SAMPLE_COURSE.modules.map(m => ({ title: m.title, lessons: m.lessons.map(l => l.title) })) });
  });

  app.post('/api/users/:userId/sample', authMiddleware, selfOnly, async (req, res) => {
    const planId = await plans.addSampleCourse(req.user!.id);
    if (!planId) return res.status(409).json({ message: 'You already have the sample course.' });
    res.status(201).json({ planId });
  });

  app.put('/api/users/:userId', authMiddleware, selfOnly, async (req, res) => {
    try {
      const changedPassword = typeof req.body?.password_plaintext === 'string' && req.body.password_plaintext.length > 0;
      const updatedUser = await mysql.updateUser(req.params.userId, req.body);
      if (changedPassword) {
        const freshToken = mysql.signSessionToken(updatedUser);
        setSessionCookie(res, req, freshToken);
      }
      const { tokenVersion: _tv, ...cleanUser } = updatedUser; void _tv;
      res.json(cleanUser);
    } catch (error: any) {
      if (error?.status) return res.status(error.status).json({ message: error.message });
      console.error('Update User Error:', error);
      res.status(500).json({ message: 'Failed to update user.' });
    }
  });

  app.get('/api/users/:userId/export', authMiddleware, selfOnly, async (req, res) => res.json(await plans.exportUserData(req.params.userId)));
  app.post('/api/users/:userId/import', authMiddleware, selfOnly, async (req, res) => res.json(await plans.importUserData(req.params.userId, req.body)));
};
