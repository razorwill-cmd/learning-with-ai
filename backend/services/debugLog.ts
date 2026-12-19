import express from 'express';
import os from 'os';
import crypto from 'crypto';
import { AsyncLocalStorage } from 'async_hooks';
import { pool } from './database';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type LogSource = 'http' | 'console' | 'error' | 'system' | 'ai' | 'db' | 'service' | 'client';

export interface DebugLogEntry {
  id: number;
  ts: number;
  level: LogLevel;
  source: LogSource;
  message: string;
  requestId?: string;
  method?: string;
  path?: string;
  status?: number;
  durationMs?: number;
  userId?: string;
  userEmail?: string;
  ip?: string;
  stack?: string;
  meta?: Record<string, unknown>;
}

export interface LogQuery {
  level?: string;
  source?: string;
  q?: string;
  status?: string;
  minDuration?: number;
  limit?: number;
  sinceId?: number;
  hidePolls?: boolean;
}

export interface ServiceProbe {
  id: string;
  name: string;
  url: string | null;
  status: 'healthy' | 'degraded' | 'offline' | 'unconfigured';
  latencyMs: number | null;
  httpStatus?: number;
  detail?: string;
}

const CAPACITY = 2000;
const MAX_LATENCY_SAMPLES = 500;
const POLLING_PATHS = new Set([
  '/api/notifications',
  '/api/jobs',
  '/api/inbox/unread',
  '/api/help/unread',
  '/api/admin/debug/logs',
  '/api/admin/debug/diagnostics',
  '/api/admin/debug/stream',
  '/api/admin/updates/progress',
]);

// The request being answered, so that whatever is logged meanwhile can be found by its ID.
const currentRequest = new AsyncLocalStorage<string>();

const buffer: DebugLogEntry[] = [];
const subscribers = new Set<(entry: DebugLogEntry) => void>();
let nextId = 1;
let consoleInstalled = false;
let dbPersistenceReady = false;
let persistedWrites = 0;
const startedAt = Date.now();

// Rolling HTTP metrics
const httpMetrics = {
  total: 0,
  s2xx: 0,
  s3xx: 0,
  s4xx: 0,
  s5xx: 0,
  slowCount: 0,
  latencies: [] as number[],
  recentTimestamps: [] as number[],
};


// Sensitive value redaction
const SENSITIVE_KEY_RE = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|credential|jwt/i;
const REDACT_PATTERNS: Array<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]'],
  [/Basic\s+[A-Za-z0-9+/=]{8,}/gi, 'Basic [REDACTED]'],
  [/sk-ant-[A-Za-z0-9\-_]{10,}/g, 'sk-ant-[REDACTED]'],
  [/sk-[A-Za-z0-9\-_]{20,}/g, 'sk-[REDACTED]'],
  [/AIza[0-9A-Za-z\-_]{30,}/g, 'AIza[REDACTED]'],
  [/lwa_session=[^;\s]+/gi, 'lwa_session=[REDACTED]'],
  [/lwa_oidc_state=[^;\s]+/gi, 'lwa_oidc_state=[REDACTED]'],
  [/(Setup code:\s*)[A-Z0-9-]+/gi, '$1[REDACTED]'],
];

const redactString = (input: string, maxLen = 4000): string => {
  let out = input;
  for (const [re, rep] of REDACT_PATTERNS) {
    out = out.replace(re, rep);
  }
  return out.length > maxLen ? `${out.slice(0, maxLen)}… [truncated ${out.length - maxLen} chars]` : out;
};

const sanitizeValue = (val: unknown, depth = 0): unknown => {
  if (val === null || val === undefined) return val;
  if (typeof val === 'string') return redactString(val, 1200);
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  if (val instanceof Error) {
    return {
      name: val.name,
      message: redactString(val.message || ''),
      stack: val.stack ? redactString(val.stack, 3000) : undefined,
    };
  }
  if (depth >= 3) return '[max depth]';
  if (Array.isArray(val)) return val.slice(0, 25).map(v => sanitizeValue(v, depth + 1));
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    let count = 0;
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (count++ >= 30) {
        out._truncated = true;
        break;
      }
      out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED]' : sanitizeValue(v, depth + 1);
    }
    return out;
  }
  return String(val);
};

const sanitizePath = (rawUrl: string): string => {
  try {
    const u = new URL(rawUrl, 'http://localhost');
    for (const key of Array.from(u.searchParams.keys())) {
      if (SENSITIVE_KEY_RE.test(key) || key === 'code' || key === 'invite') {
        u.searchParams.set(key, '[REDACTED]');
      }
    }
    const maskedPath = u.pathname
      .replace(/^(\/api\/auth\/reset\/)[^/]+/i, '$1[REDACTED]')
      .replace(/^(\/api\/shared\/)[^/]+/i, '$1[REDACTED]')
      .replace(/^(\/api\/admin\/invites\/)[^/]+/i, '$1[REDACTED]');
    const qs = u.searchParams.toString();
    return qs ? `${maskedPath}?${qs}` : maskedPath;
  } catch {
    return redactString(rawUrl, 300);
  }
};

export const pushLog = (
  entry: Omit<DebugLogEntry, 'id' | 'ts'> & { ts?: number },
  options: { skipPersist?: boolean } = {},
): DebugLogEntry => {
  const requestId = entry.requestId || currentRequest.getStore();
  const clean: DebugLogEntry = {
    id: nextId++,
    ts: entry.ts ?? Date.now(),
    level: entry.level,
    source: entry.source,
    message: redactString(entry.message || ''),
    ...(requestId ? { requestId } : {}),
    ...(entry.method ? { method: entry.method } : {}),
    ...(entry.path ? { path: entry.path } : {}),
    ...(typeof entry.status === 'number' ? { status: entry.status } : {}),
    ...(typeof entry.durationMs === 'number' ? { durationMs: Math.round(entry.durationMs * 10) / 10 } : {}),
    ...(entry.userId ? { userId: entry.userId } : {}),
    ...(entry.userEmail ? { userEmail: entry.userEmail } : {}),
    ...(entry.ip ? { ip: entry.ip } : {}),
    ...(entry.stack ? { stack: redactString(entry.stack, 4000) } : {}),
    ...(entry.meta ? { meta: sanitizeValue(entry.meta) as Record<string, unknown> } : {}),
  };

  buffer.push(clean);
  if (buffer.length > CAPACITY) {
    buffer.splice(0, buffer.length - CAPACITY);
  }

  if (!options.skipPersist && dbPersistenceReady && clean.level === 'error') {
    void persistErrorLog(clean);
  }

  for (const fn of subscribers) {
    try {
      fn(clean);
    } catch {
      /* ignore subscriber failure */
    }
  }
  return clean;
};

const persistErrorLog = async (e: DebugLogEntry) => {
  try {
    await pool.query(
      `INSERT INTO debug_error_logs (ts, level, source, message, requestId, method, path, status, durationMs, userId, userEmail, ip, stack, metaJson)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        e.ts,
        e.level,
        e.source,
        e.message.slice(0, 4000),
        e.requestId || null,
        e.method || null,
        e.path ? e.path.slice(0, 512) : null,
        typeof e.status === 'number' ? e.status : null,
        typeof e.durationMs === 'number' ? e.durationMs : null,
        e.userId || null,
        e.userEmail || null,
        e.ip ? e.ip.slice(0, 64) : null,
        e.stack ? e.stack.slice(0, 12000) : null,
        e.meta ? JSON.stringify(e.meta).slice(0, 12000) : null,
      ],
    );
    if (++persistedWrites % 50 === 0) {
      await pool.query(
        'DELETE FROM debug_error_logs WHERE id NOT IN (SELECT id FROM (SELECT id FROM debug_error_logs ORDER BY ts DESC LIMIT 500) t)',
      ).catch(() => undefined);
    }
  } catch {
    /* never recurse into console.error when persisting logs */
  }
};

export const loadPersistedDebugErrors = async () => {
  dbPersistenceReady = true;
  try {
    const [rows]: any[] = await pool.query(
      'SELECT ts, level, source, message, requestId, method, path, status, durationMs, userId, userEmail, ip, stack, metaJson FROM debug_error_logs ORDER BY ts DESC LIMIT 200',
    );
    if (!rows.length) return;
    // Re-hydrate oldest-first so chronological order is preserved before current session logs
    const restored: DebugLogEntry[] = [];
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i];
      let meta: Record<string, unknown> | undefined;
      if (r.metaJson) {
        try { meta = JSON.parse(String(r.metaJson)); } catch { /* ignore */ }
      }
      restored.push({
        id: nextId++,
        ts: Number(r.ts) || Date.now(),
        level: (r.level === 'error' || r.level === 'warn' || r.level === 'info' || r.level === 'debug') ? r.level : 'error',
        source: (['http', 'console', 'error', 'system', 'ai', 'db', 'service', 'client'].includes(r.source) ? r.source : 'error') as LogSource,
        message: String(r.message || ''),
        ...(r.requestId ? { requestId: String(r.requestId) } : {}),
        ...(r.method ? { method: String(r.method) } : {}),
        ...(r.path ? { path: String(r.path) } : {}),
        ...(r.status !== null && r.status !== undefined ? { status: Number(r.status) } : {}),
        ...(r.durationMs !== null && r.durationMs !== undefined ? { durationMs: Number(r.durationMs) } : {}),
        ...(r.userId ? { userId: String(r.userId) } : {}),
        ...(r.userEmail ? { userEmail: String(r.userEmail) } : {}),
        ...(r.ip ? { ip: String(r.ip) } : {}),
        ...(r.stack ? { stack: String(r.stack) } : {}),
        meta: { ...(meta || {}), persisted: true },
      });
    }
    buffer.unshift(...restored);
    if (buffer.length > CAPACITY) buffer.splice(0, buffer.length - CAPACITY);
    pushLog({
      level: 'info',
      source: 'system',
      message: `Hydrated ${restored.length} persisted error log(s) from MySQL`,
    }, { skipPersist: true });
  } catch {
    /* table may not exist yet in partial setups */
  }
};

export const subscribeLogs = (fn: (entry: DebugLogEntry) => void): (() => void) => {
  subscribers.add(fn);
  return () => { subscribers.delete(fn); };
};

export const clearLogs = (actor?: string) => {
  buffer.length = 0;
  if (dbPersistenceReady) {
    void pool.query('DELETE FROM debug_error_logs').catch(() => undefined);
  }
  pushLog({
    level: 'info',
    source: 'system',
    message: actor ? `Debug log buffer & persisted errors cleared by ${actor}` : 'Debug log buffer cleared',
  }, { skipPersist: true });
};

const inferSourceFromText = (text: string): LogSource => {
  const lower = text.toLowerCase();
  if (lower.includes('mysql') || lower.includes('database') || lower.includes('[db]') || lower.includes('migration')) return 'db';
  if (lower.includes('[ai]') || lower.includes('anthropic') || lower.includes('claude') || lower.includes('openai') || lower.includes('gemini')) return 'ai';
  if (lower.includes('[tts]') || lower.includes('[depth]') || lower.includes('[explainer]') || lower.includes('[reader]')) return 'service';
  if (lower.includes('backend server') || lower.includes('stopping:') || lower.includes('setup code') || lower.includes('[reminders]')) return 'system';
  return 'console';
};

const formatConsoleArgs = (args: unknown[]): { message: string; stack?: string; meta?: Record<string, unknown> } => {
  let stack: string | undefined;
  const parts: string[] = [];
  const extras: unknown[] = [];

  for (const arg of args) {
    if (arg instanceof Error) {
      parts.push(`${arg.name}: ${arg.message}`);
      if (!stack && arg.stack) stack = arg.stack;
    } else if (typeof arg === 'string') {
      parts.push(arg);
    } else if (typeof arg === 'number' || typeof arg === 'boolean') {
      parts.push(String(arg));
    } else if (arg !== undefined && arg !== null) {
      try {
        const s = JSON.stringify(sanitizeValue(arg));
        if (s && s.length <= 240) parts.push(s);
        else extras.push(sanitizeValue(arg));
      } catch {
        parts.push(String(arg));
      }
    }
  }

  const message = parts.join(' ').trim() || '(empty log)';
  return {
    message,
    ...(stack ? { stack } : {}),
    ...(extras.length ? { meta: { data: extras.length === 1 ? extras[0] : extras } } : {}),
  };
};

export const installConsoleCapture = () => {
  if (consoleInstalled) return;
  consoleInstalled = true;

  const map: Array<['log' | 'info' | 'warn' | 'error' | 'debug', LogLevel]> = [
    ['log', 'info'],
    ['info', 'info'],
    ['warn', 'warn'],
    ['error', 'error'],
    ['debug', 'debug'],
  ];

  for (const [method, level] of map) {
    const orig = console[method].bind(console);
    (console as any)[method] = (...args: unknown[]) => {
      orig(...args);
      try {
        const { message, stack, meta } = formatConsoleArgs(args);
        const source = level === 'error' && stack ? 'error' : inferSourceFromText(message);
        pushLog({ level, source, message, stack, meta });
      } catch {
        /* never break console */
      }
    };
  }

  process.on('unhandledRejection', (reason: unknown) => {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    pushLog({
      level: 'error',
      source: 'error',
      message: `Unhandled Promise Rejection: ${err.message}`,
      stack: err.stack,
    });
  });

  process.on('uncaughtExceptionMonitor', (err: Error) => {
    pushLog({
      level: 'error',
      source: 'error',
      message: `Uncaught Exception: ${err.message}`,
      stack: err.stack,
    });
  });

  pushLog({
    level: 'info',
    source: 'system',
    message: `Debug telemetry initialized (Node ${process.version}, PID ${process.pid})`,
  });
};

export const debugHttpMiddleware: express.RequestHandler = (req, res, next) => {
  const reqId = `req-${crypto.randomBytes(4).toString('hex')}`;
  (req as any).requestId = reqId;
  res.setHeader('X-Request-Id', reqId);

  const fullPath = (req.originalUrl || req.url || req.path || '').split('?')[0];
  const isDebugRoute = fullPath.startsWith('/api/admin/debug') || req.path.startsWith('/admin/debug');

  // Don't log SSE stream open/close as regular HTTP completion spam
  if (fullPath === '/api/admin/debug/stream' || req.path === '/admin/debug/stream') return next();

  const startNs = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    const status = res.statusCode;
    const cleanPath = sanitizePath(req.originalUrl || req.url || req.path);

    // Update rolling metrics (exclude debug polling endpoints so metrics reflect real app traffic)
    if (!isDebugRoute) {
      httpMetrics.total++;
      if (status >= 500) httpMetrics.s5xx++;
      else if (status >= 400) httpMetrics.s4xx++;
      else if (status >= 300) httpMetrics.s3xx++;
      else httpMetrics.s2xx++;
      if (durationMs >= 500) httpMetrics.slowCount++;

      httpMetrics.latencies.push(durationMs);
      if (httpMetrics.latencies.length > MAX_LATENCY_SAMPLES) httpMetrics.latencies.shift();

      const now = Date.now();
      httpMetrics.recentTimestamps.push(now);
      const cutoff = now - 60_000;
      while (httpMetrics.recentTimestamps.length && httpMetrics.recentTimestamps[0] < cutoff) {
        httpMetrics.recentTimestamps.shift();
      }
    }

    const level: LogLevel =
      status >= 500 ? 'error'
      : status >= 400 ? 'warn'
      : durationMs >= 2000 ? 'warn'
      : isDebugRoute ? 'debug'
      : 'info';

    const contentLen = res.getHeader('content-length');
    const ua = String(req.headers['user-agent'] || '').slice(0, 140);

    pushLog({
      level,
      source: 'http',
      message: `${req.method} ${cleanPath} → ${status} (${Math.round(durationMs)}ms)`,
      requestId: reqId,
      method: req.method,
      path: cleanPath,
      status,
      durationMs,
      userId: req.user?.id,
      userEmail: req.user?.email,
      ip: req.ip || req.socket?.remoteAddress || undefined,
      meta: {
        ...(contentLen ? { responseBytes: Number(contentLen) || contentLen } : {}),
        ...(ua ? { userAgent: ua } : {}),
      },
    });
  });

  currentRequest.run(reqId, () => next());
};

export const logUnhandledError = (err: any, req: express.Request) => {
  const cleanPath = sanitizePath(req.originalUrl || req.url || req.path);
  pushLog({
    level: 'error',
    source: 'error',
    message: `Unhandled error on ${req.method} ${cleanPath}: ${err?.message || String(err)}`,
    requestId: (req as any).requestId,
    method: req.method,
    path: cleanPath,
    status: 500,
    userId: req.user?.id,
    userEmail: req.user?.email,
    ip: req.ip || req.socket?.remoteAddress || undefined,
    stack: err?.stack,
    meta: err?.code ? { code: err.code } : undefined,
  });
};

const percentile = (sorted: number[], p: number): number => {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 10) / 10;
};

export const getTrafficMetrics = () => {
  const now = Date.now();
  const cutoff = now - 60_000;
  while (httpMetrics.recentTimestamps.length && httpMetrics.recentTimestamps[0] < cutoff) {
    httpMetrics.recentTimestamps.shift();
  }
  const sorted = [...httpMetrics.latencies].sort((a, b) => a - b);
  const avgMs = sorted.length
    ? Math.round((sorted.reduce((s, n) => s + n, 0) / sorted.length) * 10) / 10
    : 0;

  return {
    totalRequests: httpMetrics.total,
    requestsPerMin: httpMetrics.recentTimestamps.length,
    status: {
      s2xx: httpMetrics.s2xx,
      s3xx: httpMetrics.s3xx,
      s4xx: httpMetrics.s4xx,
      s5xx: httpMetrics.s5xx,
    },
    slowCount: httpMetrics.slowCount,
    latencyMs: {
      avg: avgMs,
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      max: sorted.length ? Math.round(sorted[sorted.length - 1] * 10) / 10 : 0,
    },
  };
};

export const getLogCounts = () => {
  const byLevel: Record<LogLevel, number> = { debug: 0, info: 0, warn: 0, error: 0 };
  const bySource: Record<LogSource, number> = { http: 0, console: 0, error: 0, system: 0, ai: 0, db: 0, service: 0, client: 0 };
  for (const e of buffer) {
    byLevel[e.level] = (byLevel[e.level] || 0) + 1;
    bySource[e.source] = (bySource[e.source] || 0) + 1;
  }
  return { byLevel, bySource, total: buffer.length, capacity: CAPACITY, subscribers: subscribers.size };
};

export const queryLogs = (q: LogQuery = {}) => {
  const levelSet = q.level && q.level !== 'all'
    ? new Set(q.level.split(',').map(s => s.trim().toLowerCase()).filter(Boolean))
    : null;
  const sourceSet = q.source && q.source !== 'all'
    ? new Set(q.source.split(',').map(s => s.trim().toLowerCase()).filter(Boolean))
    : null;
  const search = (q.q || '').trim().toLowerCase();
  const minDuration = typeof q.minDuration === 'number' && q.minDuration > 0 ? q.minDuration : 0;
  const sinceId = typeof q.sinceId === 'number' && q.sinceId > 0 ? q.sinceId : 0;
  const limit = Math.min(CAPACITY, Math.max(1, Number(q.limit) || 300));

  const matched: DebugLogEntry[] = [];
  for (let i = buffer.length - 1; i >= 0; i--) {
    const e = buffer[i];
    if (sinceId && e.id <= sinceId) break;
    if (levelSet && !levelSet.has(e.level)) continue;
    if (sourceSet && !sourceSet.has(e.source)) continue;
    if (q.hidePolls && e.source === 'http' && e.path) {
      const basePath = e.path.split('?')[0];
      if (POLLING_PATHS.has(basePath)) continue;
    }
    if (q.status && q.status !== 'all') {
      if (typeof e.status !== 'number') continue;
      if (q.status === '2xx' && (e.status < 200 || e.status >= 300)) continue;
      if (q.status === '3xx' && (e.status < 300 || e.status >= 400)) continue;
      if (q.status === '4xx' && (e.status < 400 || e.status >= 500)) continue;
      if (q.status === '5xx' && e.status < 500) continue;
    }
    if (minDuration > 0 && (typeof e.durationMs !== 'number' || e.durationMs < minDuration)) continue;
    if (search) {
      const hay = `${e.message} ${e.path || ''} ${e.requestId || ''} ${e.userEmail || ''} ${e.userId || ''} ${e.ip || ''} ${e.stack || ''} ${e.meta ? JSON.stringify(e.meta) : ''}`.toLowerCase();
      if (!hay.includes(search)) continue;
    }
    matched.push(e);
    if (matched.length >= limit) break;
  }

  return {
    logs: matched,
    counts: getLogCounts(),
    metrics: getTrafficMetrics(),
  };
};

const probeHttpService = async (id: string, name: string, rawUrl?: string, healthPath = '/health'): Promise<ServiceProbe> => {
  const base = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!base) {
    return { id, name, url: null, status: 'unconfigured', latencyMs: null, detail: 'Not configured' };
  }
  const start = process.hrtime.bigint();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    let res = await fetch(`${base}${healthPath}`, { signal: controller.signal }).catch(() => null);
    if (!res || res.status === 404) {
      res = await fetch(base, { signal: controller.signal });
    }
    const latencyMs = Math.round((Number(process.hrtime.bigint() - start) / 1e6) * 10) / 10;
    const ok = res.status < 500;
    return {
      id,
      name,
      url: base,
      status: ok ? 'healthy' : 'degraded',
      latencyMs,
      httpStatus: res.status,
      detail: ok ? `HTTP ${res.status}` : `HTTP ${res.status}`,
    };
  } catch (err: any) {
    const latencyMs = Math.round((Number(process.hrtime.bigint() - start) / 1e6) * 10) / 10;
    return {
      id,
      name,
      url: base,
      status: 'offline',
      latencyMs,
      detail: err?.name === 'AbortError' ? 'Timeout (>2.5s)' : (err?.cause?.code || err?.message || 'Unreachable'),
    };
  } finally {
    clearTimeout(timer);
  }
};

const probeDatabase = async (): Promise<ServiceProbe & { version?: string; activeJobs?: number }> => {
  const start = process.hrtime.bigint();
  try {
    const [[row]]: any[] = await pool.query('SELECT VERSION() AS version');
    const [[jobsRow]]: any[] = await pool.query("SELECT COUNT(*) AS cnt FROM ai_jobs WHERE status IN ('queued','running')").catch(() => [[{ cnt: 0 }]]);
    const latencyMs = Math.round((Number(process.hrtime.bigint() - start) / 1e6) * 10) / 10;
    return {
      id: 'db',
      name: 'MySQL Database',
      url: `${process.env.DB_HOST || 'db'}:${process.env.DB_PORT || '3306'}/${process.env.DB_DATABASE || 'learning_ai_db'}`,
      status: 'healthy',
      latencyMs,
      version: String(row?.version || 'MySQL'),
      activeJobs: Number(jobsRow?.cnt || 0),
      detail: `MySQL ${row?.version || ''}`.trim(),
    };
  } catch (err: any) {
    const latencyMs = Math.round((Number(process.hrtime.bigint() - start) / 1e6) * 10) / 10;
    return {
      id: 'db',
      name: 'MySQL Database',
      url: `${process.env.DB_HOST || 'db'}:${process.env.DB_PORT || '3306'}`,
      status: 'offline',
      latencyMs,
      detail: err?.code || err?.message || 'Connection failed',
    };
  }
};

const measureEventLoopLag = (): Promise<number> =>
  new Promise(resolve => {
    const start = process.hrtime.bigint();
    setImmediate(() => {
      const lagMs = Number(process.hrtime.bigint() - start) / 1e6;
      resolve(Math.round(lagMs * 100) / 100);
    });
  });

export const getSystemDiagnostics = async () => {
  const mem = process.memoryUsage();
  const [dbProbe, ttsProbe, depthProbe, explainerProbe, readerProbe, eventLoopLagMs] = await Promise.all([
    probeDatabase(),
    probeHttpService('tts', 'Kokoro TTS', process.env.TTS_URL, '/health'),
    probeHttpService('depth', '3D Depth Explorer', process.env.DEPTH_URL, '/health'),
    probeHttpService('explainer', 'Explainer Video', process.env.EXPLAINER_URL, '/health'),
    probeHttpService('reader', 'File Reader', process.env.READER_URL, '/health'),
    measureEventLoopLag(),
  ]);

  return {
    timestamp: Date.now(),
    runtime: {
      nodeVersion: process.version,
      platform: `${process.platform}/${process.arch}`,
      pid: process.pid,
      uptimeSeconds: Math.floor(process.uptime()),
      startedAt,
      eventLoopLagMs,
      loadAvg: os.loadavg().map(n => Math.round(n * 100) / 100),
      cpuCount: os.cpus().length,
      memory: {
        rssBytes: mem.rss,
        heapUsedBytes: mem.heapUsed,
        heapTotalBytes: mem.heapTotal,
        externalBytes: mem.external,
      },
    },
    services: [dbProbe, ttsProbe, depthProbe, explainerProbe, readerProbe],
    metrics: getTrafficMetrics(),
    logs: getLogCounts(),
    environment: {
      nodeEnv: process.env.NODE_ENV || 'production',
      appUrl: process.env.APP_URL || 'http://localhost',
      signupMode: process.env.SIGNUP || 'invite',
      demoMode: (process.env.DEMO_MODE || '').trim().toLowerCase() === 'on',
      aiDailyLimitPerUserUsd: Number(process.env.AI_DAILY_LIMIT_PER_USER_USD || 1),
      aiDailyLimitTotalUsd: Number(process.env.AI_DAILY_LIMIT_TOTAL_USD || 3),
      claudeModelMain: process.env.CLAUDE_MODEL_MAIN || 'default',
      claudeModelFast: process.env.CLAUDE_MODEL_FAST || 'default',
      jwtConfigured: Boolean(process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16),
      envApiKeySet: Boolean(process.env.ANTHROPIC_API_KEY),
    },
  };
};
