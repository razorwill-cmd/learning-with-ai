import express from 'express';
import jwt from 'jsonwebtoken';
import * as mysql from '../services/mysqlService';
import * as plans from '../services/planService';
import * as passwordResets from '../services/passwordResets';
import * as oidc from '../services/oidc';
import * as demo from '../services/demo';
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
  app.get('/api/auth/demo/config', (_req, res) => {
    res.json({ enabled: demo.isDemoMode() });
  });

  app.post('/api/auth/demo', async (req, res) => {
    if (!demo.isDemoMode()) return res.status(404).json({ message: 'Demo mode is not enabled.' });
    if (limited(`demo:${req.ip}`, 30, MIN15)) return res.status(429).json({ message: 'Too many requests.' });
    try {
      const { token } = await demo.ensureDemoUser();
      setSessionCookie(res, req, token);
      res.json({ ok: true });
    } catch (error) {
      console.error('Demo Login Error:', error);
      res.status(500).json({ message: 'Could not start demo session.' });
    }
  });

  app.get('/api/auth/oidc/config', (_req, res) => {
    res.json(oidc.getOidcPublicConfig());
  });

  app.get('/api/auth/oidc/login', async (req, res) => {
    if (demo.isDemoMode()) return res.status(403).json({ message: 'SSO is disabled in this public demo.' });
    if (!oidc.isOidcEnabled()) return res.status(404).json({ message: 'SSO is not configured.' });
    if (limited(`oidc:${req.ip}`, 30, MIN15)) return res.status(429).json({ message: 'Too many requests.' });
    try {
      const { url, stateToken } = await oidc.buildAuthRedirect(req);
      const secure = req.secure || (process.env.APP_URL || '').startsWith('https://');
      const parts = [`lwa_oidc_state=${encodeURIComponent(stateToken)}`, 'HttpOnly', 'SameSite=Lax', 'Path=/api/auth/oidc', 'Max-Age=600'];
      if (secure) parts.push('Secure');
      res.append('Set-Cookie', parts.join('; '));
      res.redirect(302, url);
    } catch (error: any) {
      console.error('OIDC login error:', error);
      res.redirect(302, `/login?oidcError=${encodeURIComponent('Could not reach SSO provider.')}`);
    }
  });

  app.get('/api/auth/oidc/callback', async (req, res) => {
    if (demo.isDemoMode()) return res.status(403).json({ message: 'SSO is disabled in this public demo.' });
    if (limited(`oidc-cb:${req.ip}`, 30, MIN15)) return res.status(429).json({ message: 'Too many requests.' });
    const clearState = () => {
      const secure = req.secure || (process.env.APP_URL || '').startsWith('https://');
      const parts = ['lwa_oidc_state=', 'HttpOnly', 'SameSite=Lax', 'Path=/api/auth/oidc', 'Max-Age=0'];
      if (secure) parts.push('Secure');
      res.append('Set-Cookie', parts.join('; '));
    };
    try {
      const errParam = text(req.query.error_description || req.query.error, 200);
      if (errParam) { clearState(); return res.redirect(302, `/login?oidcError=${encodeURIComponent('SSO sign-in was cancelled or denied.')}`); }
      const code = text(req.query.code, 2048);
      const state = text(req.query.state, 256);
      if (!code || !state) { clearState(); return res.redirect(302, `/login?oidcError=${encodeURIComponent('Missing OIDC authorization code.')}`); }
      const cookieHeader = req.headers.cookie || '';
      let stateToken: string | null = null;
      for (const part of cookieHeader.split(';')) {
        const eq = part.indexOf('=');
        if (eq !== -1 && part.slice(0, eq).trim() === 'lwa_oidc_state') {
          stateToken = decodeURIComponent(part.slice(eq + 1).trim());
        }
      }
      const { token } = await oidc.handleCallback(req, code, state, stateToken);
      setSessionCookie(res, req, token);
      clearState();
      res.redirect(302, '/');
    } catch (error: any) {
      console.error('OIDC callback error:', error);
      clearState();
      const safe = /^(OIDC |No account exists|Your SSO provider|This account is already|Administrator accounts)/.test(String(error?.message || ''))
        ? String(error.message).slice(0, 180)
        : 'SSO sign-in failed.';
      res.redirect(302, `/login?oidcError=${encodeURIComponent(safe)}`);
    }
  });

  app.get('/api/auth/signup', async (req, res) => {
    if (demo.isDemoMode()) return res.json({ open: false, inviteOnly: true, hasAdmin: true, inviteValid: false });
    if (limited(`signup:${req.ip}`, 60, MIN15)) return res.status(429).json({ message: 'Too many requests.' });
    res.json(await signupStatus(text(req.query.invite, 64)));
  });

  app.post('/api/auth/register', async (req, res) => {
    if (demo.isDemoMode()) return res.status(403).json({ message: 'Account creation is disabled in this public demo. Click "Try live demo" instead.' });
    let setupClaim: Awaited<ReturnType<typeof claimSetup>> = null;
    let inviteClaim: Awaited<ReturnType<typeof claimInvite>> | null = null;
    try {
      if (limited(`reg:${req.ip}`, 10, MIN15)) return res.status(429).json({ message: 'Too many sign-ups. Please try again later.' });
      const { name, email, password } = parseBody(registerSchema, req.body);
      const invite = text(req.body.invite, 64);
      const setupCode = text(req.body.setupCode, 64);
      setupClaim = await claimSetup(setupCode);
      const isAdmin = Boolean(setupClaim);
      const inviteOnly = await isInviteOnly();
      if (!isAdmin && (inviteOnly || invite)) {
        try {
          inviteClaim = await claimInvite(invite);
        } catch (e: any) {
          if (inviteOnly) return res.status(e?.status || 403).json({ message: e?.message || 'Sign-up is by invite only. Ask the person running this site for an invite link.' });
        }
      }
      const username = text(req.body.username, 64) || null;
      const result = await mysql.createUserWithEmailAndPassword(name, email, password, isAdmin, username);
      if (setupClaim) { setupClaim.finish(); setupClaim = null; }
      if (inviteClaim) { await inviteClaim.finish(result.user.id).catch(() => undefined); inviteClaim = null; }
      if (process.env.SAMPLE_COURSE !== 'off') await plans.addSampleCourse(result.user.id).catch(e => console.error('Sample course seed failed:', e));
      setSessionCookie(res, req, result.token);
      res.status(201).json(result);
    } catch (error: any) {
      if (setupClaim) setupClaim.release();
      if (inviteClaim) await inviteClaim.release().catch(() => undefined);
      if (error?.status) return res.status(error.status).json({ message: error.message });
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
        const decoded = jwt.verify(found.token, JWT_SECRET, { algorithms: ['HS256'] }) as unknown as { id: string; tv?: number };
        if (decoded?.id && !demo.isDemoUserId(decoded.id)) {
          const user = await mysql.getUserById(decoded.id);
          if (user && (decoded.tv ?? 0) === (user.tokenVersion ?? 0)) {
            await mysql.revokeUserSessions(decoded.id);
          }
        }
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
