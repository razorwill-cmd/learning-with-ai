import crypto from 'crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { pool } from './database';
import * as mysql from './mysqlService';
import * as plans from './planService';
import { isInviteOnly } from './invites';

const JWT_SECRET = process.env.JWT_SECRET as string;

interface OidcDiscovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
}

let cachedDiscovery: { issuer: string; doc: OidcDiscovery; at: number } | null = null;
const DISCOVERY_TTL_MS = 10 * 60 * 1000;

const env = () => {
  const rawAuto = (process.env.OIDC_AUTO_SIGNUP || '').trim().toLowerCase();
  const autoSignupMode: 'on' | 'off' | 'auto' =
    rawAuto === 'on' || rawAuto === 'true' || rawAuto === '1'
      ? 'on'
      : rawAuto === 'off' || rawAuto === 'false' || rawAuto === '0'
        ? 'off'
        : 'auto';
  return {
    issuer: (process.env.OIDC_ISSUER || '').trim().replace(/\/+$/, ''),
    clientId: (process.env.OIDC_CLIENT_ID || '').trim(),
    clientSecret: (process.env.OIDC_CLIENT_SECRET || '').trim(),
    providerName: (process.env.OIDC_PROVIDER_NAME || '').trim() || 'SSO',
    scopes: (process.env.OIDC_SCOPES || '').trim() || 'openid email profile',
    autoSignupMode,
  };
};

export const isOidcEnabled = () => {
  const cfg = env();
  return Boolean(cfg.issuer && cfg.clientId);
};

export const getOidcPublicConfig = () => {
  const cfg = env();
  return {
    enabled: Boolean(cfg.issuer && cfg.clientId),
    name: cfg.providerName,
  };
};

const baseUrl = (req: express.Request) => {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && configured !== 'http://localhost') return configured;
  const proto = req.protocol || 'http';
  const host = req.get('host') || 'localhost:8095';
  return `${proto}://${host}`;
};

const callbackUrl = (req: express.Request) => `${baseUrl(req)}/api/auth/oidc/callback`;

const discover = async (issuer: string): Promise<OidcDiscovery> => {
  if (cachedDiscovery && cachedDiscovery.issuer === issuer && Date.now() - cachedDiscovery.at < DISCOVERY_TTL_MS) {
    return cachedDiscovery.doc;
  }
  const url = `${issuer}/.well-known/openid-configuration`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`OIDC discovery failed (${res.status})`);
  const doc = (await res.json()) as OidcDiscovery;
  if (!doc.authorization_endpoint || !doc.token_endpoint) {
    throw new Error('OIDC discovery document missing authorization_endpoint or token_endpoint');
  }
  cachedDiscovery = { issuer, doc, at: Date.now() };
  return doc;
};

const base64url = (buf: Buffer) =>
  buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const buildAuthRedirect = async (req: express.Request): Promise<{ url: string; stateToken: string }> => {
  const cfg = env();
  if (!cfg.issuer || !cfg.clientId) throw new Error('OIDC is not configured.');
  const doc = await discover(cfg.issuer);
  const state = base64url(crypto.randomBytes(24));
  const nonce = base64url(crypto.randomBytes(24));
  const codeVerifier = base64url(crypto.randomBytes(32));
  const codeChallenge = base64url(crypto.createHash('sha256').update(codeVerifier).digest());

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId,
    redirect_uri: callbackUrl(req),
    scope: cfg.scopes,
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  const stateToken = jwt.sign({ state, nonce, codeVerifier }, JWT_SECRET, { algorithm: 'HS256', expiresIn: '10m' });
  return { url: `${doc.authorization_endpoint}?${params.toString()}`, stateToken };
};

const decodeJwtPayload = (token: string): Record<string, any> | null => {
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const json = Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
};

export const handleCallback = async (
  req: express.Request,
  code: string,
  state: string,
  stateToken: string | null,
): Promise<{ token: string }> => {
  const cfg = env();
  if (!cfg.issuer || !cfg.clientId) throw new Error('OIDC is not configured.');
  if (!stateToken) throw new Error('Missing OIDC login state. Please try signing in again.');

  let saved: { state: string; nonce?: string; codeVerifier: string };
  try {
    saved = jwt.verify(stateToken, JWT_SECRET, { algorithms: ['HS256'] }) as unknown as { state: string; nonce?: string; codeVerifier: string };
  } catch {
    throw new Error('OIDC login session expired. Please try again.');
  }
  if (!saved.state || saved.state !== state) {
    throw new Error('OIDC state mismatch.');
  }

  const doc = await discover(cfg.issuer);
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: callbackUrl(req),
    client_id: cfg.clientId,
    code_verifier: saved.codeVerifier,
  });
  if (cfg.clientSecret) body.set('client_secret', cfg.clientSecret);

  const tokenRes = await fetch(doc.token_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: body.toString(),
    signal: AbortSignal.timeout(10000),
  });
  if (!tokenRes.ok) {
    throw new Error(`OIDC token exchange failed (${tokenRes.status})`);
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string; id_token?: string };

  const wantsOpenId = cfg.scopes.split(/\s+/).includes('openid');
  if (wantsOpenId && !tokenJson.id_token) {
    throw new Error('OIDC provider did not return an ID token.');
  }

  let idClaims: Record<string, any> | null = null;
  let claims: Record<string, any> = {};
  if (tokenJson.id_token) {
    const decoded = decodeJwtPayload(tokenJson.id_token);
    if (!decoded) throw new Error('OIDC provider returned a malformed ID token.');
    const expectedIss = (doc.issuer || cfg.issuer).replace(/\/+$/, '');
    const actualIss = typeof decoded.iss === 'string' ? decoded.iss.replace(/\/+$/, '') : '';
    if (!actualIss || actualIss !== expectedIss) {
      throw new Error('OIDC ID token issuer mismatch.');
    }
    const audList = Array.isArray(decoded.aud) ? decoded.aud : typeof decoded.aud === 'string' ? [decoded.aud] : [];
    if (!audList.includes(cfg.clientId)) {
      throw new Error('OIDC ID token audience mismatch.');
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof decoded.exp !== 'number' || decoded.exp <= nowSec - 60) {
      throw new Error('OIDC ID token has expired.');
    }
    if (saved.nonce && decoded.nonce !== saved.nonce) {
      throw new Error('OIDC ID token nonce mismatch.');
    }
    idClaims = decoded;
    claims = { ...decoded };
  }
  if (doc.userinfo_endpoint && tokenJson.access_token) {
    const uiRes = await fetch(doc.userinfo_endpoint, {
      headers: { Authorization: `Bearer ${tokenJson.access_token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (uiRes.ok) {
      const ui = (await uiRes.json()) as Record<string, any>;
      if (idClaims?.sub && typeof ui.sub === 'string' && ui.sub !== idClaims.sub) {
        throw new Error('OIDC userinfo subject does not match ID token subject.');
      }
      claims = { ...claims, ...ui };
    }
  }

  const sub = typeof claims.sub === 'string' ? claims.sub.trim() : '';
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  const emailVerified = claims.email_verified === true || claims.email_verified === 'true';
  const name = (
    (typeof claims.name === 'string' && claims.name.trim()) ||
    (typeof claims.preferred_username === 'string' && claims.preferred_username.trim()) ||
    (email ? email.split('@')[0] : '') ||
    'Learner'
  ).slice(0, 100);

  if (!sub || !email) {
    throw new Error('OIDC provider did not return a valid subject and email address.');
  }

  // 1. Existing user matched by oidcSub
  const [bySub]: any[] = await pool.query('SELECT id, isAdmin, tokenVersion FROM users WHERE oidcSub = ? LIMIT 1', [sub]);
  if (bySub.length > 0) {
    return { token: mysql.signSessionToken(bySub[0]) };
  }

  // 2. Existing user matched by verified email -> link oidcSub only if unlinked and non-admin
  const [byEmail]: any[] = await pool.query('SELECT id, isAdmin, tokenVersion, oidcSub FROM users WHERE email = ? LIMIT 1', [email]);
  if (byEmail.length > 0) {
    const existing = byEmail[0];
    if (!emailVerified) {
      throw new Error('Your SSO provider did not confirm this email address. Ask an administrator for help.');
    }
    if (existing.oidcSub && existing.oidcSub !== sub) {
      throw new Error('This account is already linked to a different SSO identity.');
    }
    if (existing.isAdmin) {
      throw new Error('Administrator accounts cannot be auto-linked by email. Sign in with your password.');
    }
    const [upd]: any[] = await pool.query('UPDATE users SET oidcSub = ? WHERE id = ? AND oidcSub IS NULL', [sub, existing.id]);
    if (!upd.affectedRows) {
      throw new Error('This account is already linked to another SSO identity.');
    }
    return { token: mysql.signSessionToken(existing) };
  }

  // 3. Provision a new account if explicitly enabled (OIDC_AUTO_SIGNUP=on) or auto mode on an open-signup site
  const canAutoSignup = cfg.autoSignupMode === 'on' || (cfg.autoSignupMode === 'auto' && !(await isInviteOnly()));
  if (!canAutoSignup) {
    throw new Error('No account exists for this email. Ask an administrator to create one first.');
  }

  const randomPassword = crypto.randomBytes(32).toString('hex');
  const created = await mysql.createUserWithEmailAndPassword(name, email, randomPassword, false);
  await pool.query('UPDATE users SET oidcSub = ? WHERE id = ?', [sub, created.user.id]);
  if (process.env.SAMPLE_COURSE !== 'off') {
    await plans.addSampleCourse(created.user.id).catch(e => console.error('Sample course seed failed:', e));
  }
  return { token: created.token };
};
