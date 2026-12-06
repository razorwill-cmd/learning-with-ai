import crypto from 'crypto';
import { pool } from './database';
import { getSecret, setSecret } from './settings';

export interface XapiConfig {
  enabled: boolean;
  endpoint: string;
  key: string;
  hasSecret: boolean;
}

export interface XapiStatementRow {
  id: string;
  userId: string;
  userName: string;
  verb: string;
  objectId: string;
  objectName: string;
  scoreRaw: number | null;
  scoreScaled: number | null;
  success: boolean | null;
  completion: boolean | null;
  forwarded: boolean;
  createdAt: number;
  statement: Record<string, unknown>;
}

const VERB_URIS: Record<'completed' | 'passed' | 'failed', { id: string; display: string }> = {
  completed: { id: 'http://adlnet.gov/expapi/verbs/completed', display: 'completed' },
  passed: { id: 'http://adlnet.gov/expapi/verbs/passed', display: 'passed' },
  failed: { id: 'http://adlnet.gov/expapi/verbs/failed', display: 'failed' },
};

const getSetting = async (k: string): Promise<string> => {
  const [[row]]: any[] = await pool.query('SELECT v FROM settings WHERE k = ? LIMIT 1', [k]).catch(() => [[]]);
  return row?.v ? String(row.v) : '';
};

const setSetting = async (k: string, v: string) => {
  await pool.query('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, v]);
};

export const getXapiConfig = async (): Promise<XapiConfig> => {
  const enabled = (await getSetting('xapi_enabled')) === 'on';
  const endpoint = (await getSetting('xapi_endpoint')) || String(process.env.XAPI_LRS_ENDPOINT || '').trim();
  const key = (await getSetting('xapi_key')) || String(process.env.XAPI_LRS_KEY || '').trim();
  const secret = (await getSecret('xapi_secret')) || String(process.env.XAPI_LRS_SECRET || '').trim();
  return { enabled, endpoint, key, hasSecret: Boolean(secret) };
};

export const saveXapiConfig = async (input: {
  enabled?: unknown;
  endpoint?: unknown;
  key?: unknown;
  secret?: unknown;
}): Promise<XapiConfig> => {
  const enabled = Boolean(input.enabled);
  const endpoint = typeof input.endpoint === 'string' ? input.endpoint.trim().replace(/\/+$/, '').slice(0, 500) : '';
  if (endpoint) {
    try {
      const u = new URL(endpoint);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad');
    } catch {
      throw Object.assign(new Error('LRS endpoint must be a valid https:// or http:// URL.'), { status: 400 });
    }
  }
  const key = typeof input.key === 'string' ? input.key.trim().slice(0, 200) : '';
  await setSetting('xapi_enabled', enabled ? 'on' : 'off');
  await setSetting('xapi_endpoint', endpoint);
  await setSetting('xapi_key', key);
  if (typeof input.secret === 'string' && input.secret.trim()) {
    await setSecret('xapi_secret', input.secret.trim().slice(0, 400));
  }
  return getXapiConfig();
};

const forwardToLrs = async (statement: Record<string, unknown>): Promise<boolean> => {
  const cfg = await getXapiConfig();
  if (!cfg.enabled || !cfg.endpoint) return false;
  const secret = (await getSecret('xapi_secret')) || String(process.env.XAPI_LRS_SECRET || '').trim();
  const url = cfg.endpoint.endsWith('/statements') ? cfg.endpoint : `${cfg.endpoint}/statements`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Experience-API-Version': '1.0.3',
  };
  if (cfg.key || secret) {
    headers.Authorization = `Basic ${Buffer.from(`${cfg.key}:${secret}`).toString('base64')}`;
  }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(statement),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
};

export const testXapiConnection = async (): Promise<{ ok: boolean; status?: number; message: string }> => {
  const cfg = await getXapiConfig();
  if (!cfg.endpoint) return { ok: false, message: 'Enter an LRS endpoint URL first.' };
  const secret = (await getSecret('xapi_secret')) || String(process.env.XAPI_LRS_SECRET || '').trim();
  const url = cfg.endpoint.endsWith('/about')
    ? cfg.endpoint
    : `${cfg.endpoint.replace(/\/statements$/, '')}/about`;
  const headers: Record<string, string> = { 'X-Experience-API-Version': '1.0.3' };
  if (cfg.key || secret) {
    headers.Authorization = `Basic ${Buffer.from(`${cfg.key}:${secret}`).toString('base64')}`;
  }
  try {
    const res = await fetch(url, { method: 'GET', headers, signal: AbortSignal.timeout(8000) });
    if (res.ok) return { ok: true, status: res.status, message: `Connected to LRS (HTTP ${res.status}).` };
    return { ok: false, status: res.status, message: `LRS responded with HTTP ${res.status}.` };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Could not reach LRS endpoint.' };
  }
};

export const recordXapiEvent = async (input: {
  userId: string;
  verb: 'completed' | 'passed' | 'failed';
  objectType: 'lesson' | 'quiz' | 'course';
  objectId: string;
  objectName: string;
  courseName?: string;
  scoreRaw?: number;
  success?: boolean;
  completion?: boolean;
}): Promise<void> => {
  try {
    const [[u]]: any[] = await pool.query('SELECT id, name, username, email FROM users WHERE id = ? LIMIT 1', [input.userId]);
    if (!u) return;

    const id = crypto.randomUUID();
    const now = Date.now();
    const baseUrl = (process.env.APP_URL || 'http://localhost:8095').replace(/\/+$/, '');
    const verbDef = VERB_URIS[input.verb];
    const scoreRaw = typeof input.scoreRaw === 'number' && Number.isFinite(input.scoreRaw) ? Math.round(input.scoreRaw) : null;
    const scoreScaled = scoreRaw !== null ? Math.round((scoreRaw / 100) * 1000) / 1000 : null;

    const activityType =
      input.objectType === 'quiz'
        ? 'http://adlnet.gov/expapi/activities/assessment'
        : input.objectType === 'course'
          ? 'http://adlnet.gov/expapi/activities/course'
          : 'http://adlnet.gov/expapi/activities/lesson';

    const statement: Record<string, unknown> = {
      id,
      actor: {
        objectType: 'Agent',
        name: u.username || u.name || 'Learner',
        mbox: `mailto:${u.email}`,
      },
      verb: {
        id: verbDef.id,
        display: { 'en-US': verbDef.display },
      },
      object: {
        objectType: 'Activity',
        id: `${baseUrl}/xapi/${input.objectType}/${encodeURIComponent(input.objectId)}`,
        definition: {
          name: { 'en-US': input.objectName },
          type: activityType,
          ...(input.courseName ? { description: { 'en-US': `Course: ${input.courseName}` } } : {}),
        },
      },
      result: {
        ...(scoreRaw !== null ? { score: { scaled: scoreScaled, raw: scoreRaw, min: 0, max: 100 } } : {}),
        ...(typeof input.success === 'boolean' ? { success: input.success } : {}),
        ...(typeof input.completion === 'boolean' ? { completion: input.completion } : {}),
      },
      timestamp: new Date(now).toISOString(),
    };

    const forwarded = await forwardToLrs(statement);
    await pool.query(
      `INSERT INTO xapi_statements
       (id, userId, verb, objectId, objectName, scoreRaw, scoreScaled, success, completion, statementJson, forwarded, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.userId,
        input.verb,
        `${baseUrl}/xapi/${input.objectType}/${input.objectId}`,
        input.objectName.slice(0, 290),
        scoreRaw,
        scoreScaled,
        typeof input.success === 'boolean' ? (input.success ? 1 : 0) : null,
        typeof input.completion === 'boolean' ? (input.completion ? 1 : 0) : null,
        JSON.stringify(statement),
        forwarded ? 1 : 0,
        now,
      ],
    );
  } catch {
    /* never block learning actions on xAPI logging */
  }
};

export const listXapiStatements = async (limit = 100): Promise<XapiStatementRow[]> => {
  const safeLimit = Math.min(500, Math.max(10, Number(limit) || 100));
  const [rows]: any[] = await pool.query(
    `SELECT x.*, COALESCE(NULLIF(u.username, ''), u.name, 'Learner') AS userName
     FROM xapi_statements x
     LEFT JOIN users u ON u.id = x.userId
     ORDER BY x.createdAt DESC
     LIMIT ?`,
    [safeLimit],
  );
  return rows.map((r: any) => {
    let statement: Record<string, unknown> = {};
    try { statement = JSON.parse(String(r.statementJson || '{}')); } catch { /* ignore */ }
    return {
      id: String(r.id),
      userId: String(r.userId),
      userName: String(r.userName || 'Learner'),
      verb: String(r.verb),
      objectId: String(r.objectId),
      objectName: String(r.objectName),
      scoreRaw: r.scoreRaw !== null && r.scoreRaw !== undefined ? Number(r.scoreRaw) : null,
      scoreScaled: r.scoreScaled !== null && r.scoreScaled !== undefined ? Number(r.scoreScaled) : null,
      success: r.success !== null && r.success !== undefined ? Boolean(r.success) : null,
      completion: r.completion !== null && r.completion !== undefined ? Boolean(r.completion) : null,
      forwarded: Boolean(r.forwarded),
      createdAt: Number(r.createdAt),
      statement,
    };
  });
};
