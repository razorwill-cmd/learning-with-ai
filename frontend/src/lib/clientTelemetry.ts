import { cleanPath, isBackground } from './devProblems';

export interface ClientNetworkEntry {
  id: number;
  ts: number;
  method: string;
  path: string; // cleaned: see cleanPath
  route: string; // the page it was made from
  status: number;
  durationMs: number;
  requestId?: string;
  ok: boolean;
  error?: string; // what the app was told
  cancelled?: boolean; // by the app itself, when its answer was no longer wanted
}

export interface ClientErrorEntry {
  id: number;
  ts: number;
  kind: 'error' | 'unhandledrejection' | 'crash' | 'manual';
  message: string;
  route: string;
  stack?: string;
  filename?: string;
  lineno?: number;
  colno?: number;
}

const MAX_NET = 150;
const MAX_BACKGROUND = 30; // of those, so they can't push out the rest
const MAX_ERR = 80;

let installed = false;
let seq = 1;
const networkEntries: ClientNetworkEntry[] = [];
const errorEntries: ClientErrorEntry[] = [];
const listeners = new Set<() => void>();
const recentErrorKeys = new Map<string, number>();

const STORE = 'devTelemetry';
let keptFor: string | null = null; // the admin whose list outlives a reload
let activeUser: string | null = null; // tracks any signed-in user so switching accounts always clears telemetry
let saving = 0;
const save = () => {
  clearTimeout(saving);
  saving = 0;
  if (!keptFor) return;
  try { sessionStorage.setItem(STORE, JSON.stringify({ userId: keptFor, network: networkEntries, errors: errorEntries })); } catch { /* full, or a private window */ }
};

// With Dev Mode on, the list outlives a reload, until the tab closes. Only for the same person.
export const keepTelemetry = (userId: string | null) => {
  const switched = activeUser !== null && activeUser !== userId;
  const hadKept = keptFor !== null && keptFor !== userId;
  let cleared = false;
  if (switched || hadKept || (userId === null && (networkEntries.length || errorEntries.length))) {
    networkEntries.length = 0;
    errorEntries.length = 0;
    cleared = true;
  }
  activeUser = userId;
  if (userId === keptFor) {
    if (cleared) emitChange();
    return;
  }
  keptFor = userId;
  try {
    const kept = JSON.parse(sessionStorage.getItem(STORE) ?? 'null');
    sessionStorage.removeItem(STORE);
    if (userId && kept?.userId === userId && Array.isArray(kept.network) && Array.isArray(kept.errors)) {
      // New numbers: this page has started counting from 1 again.
      const old = <T extends { id: number }>(list: T[]): T[] => list.map(e => ({ ...e, id: seq++ }));
      networkEntries.push(...old<ClientNetworkEntry>(kept.network));
      errorEntries.push(...old<ClientErrorEntry>(kept.errors));
    }
  } catch { /* nothing kept */ }
  emitChange();
};

const emitChange = () => {
  if (keptFor && !saving) saving = window.setTimeout(save, 400);
  for (const fn of listeners) {
    try { fn(); } catch { /* ignore */ }
  }
};

export const subscribeClientTelemetry = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};

export const getClientNetworkLog = (): ClientNetworkEntry[] => [...networkEntries];
export const getClientErrorLog = (): ClientErrorEntry[] => [...errorEntries];

export const clearClientTelemetry = () => {
  networkEntries.length = 0;
  errorEntries.length = 0;
  emitChange();
};

const recordRequest = (entry: Omit<ClientNetworkEntry, 'id'>): ClientNetworkEntry => {
  const added = { id: seq++, ...entry };
  networkEntries.unshift(added);
  const quiet = networkEntries.filter(e => e.ok && isBackground(e.path));
  if (quiet.length > MAX_BACKGROUND) networkEntries.splice(networkEntries.indexOf(quiet[quiet.length - 1]), 1);
  if (networkEntries.length > MAX_NET) networkEntries.length = MAX_NET;
  emitChange();
  return added;
};

const sendErrorToBackend = (payload: {
  kind: string;
  message: string;
  stack?: string;
  route: string;
  filename?: string;
  lineno?: number;
  colno?: number;
}) => {
  const dedupeKey = `${payload.kind}:${payload.message}:${payload.route}`;
  const now = Date.now();
  const prev = recentErrorKeys.get(dedupeKey);
  if (prev && now - prev < 3000) return;
  recentErrorKeys.set(dedupeKey, now);
  if (recentErrorKeys.size > 100) {
    for (const [k, t] of recentErrorKeys) if (now - t > 10_000) recentErrorKeys.delete(k);
  }

  // Use native fetch reference if captured, avoiding telemetry loop
  const fn = nativeFetch || window.fetch.bind(window);
  fn('/api/debug/client-error', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
    }),
  }).catch(() => undefined);
};

export const reportClientError = (input: {
  kind?: ClientErrorEntry['kind'];
  message: string;
  stack?: string;
  filename?: string;
  lineno?: number;
  colno?: number;
}) => {
  const entry: ClientErrorEntry = {
    id: seq++,
    ts: Date.now(),
    kind: input.kind || 'manual',
    message: input.message.slice(0, 600),
    route: cleanPath(`${window.location.pathname}${window.location.search}`),
    stack: input.stack?.slice(0, 4000),
    filename: input.filename,
    lineno: input.lineno,
    colno: input.colno,
  };
  errorEntries.unshift(entry);
  if (errorEntries.length > MAX_ERR) errorEntries.length = MAX_ERR;
  emitChange();
  sendErrorToBackend(entry);
};

let nativeFetch: typeof window.fetch | null = null;

export const installClientTelemetry = () => {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('pagehide', save);

  // Auto-recover once if a dynamic JS chunk fails to load right after a new deploy.
  window.addEventListener('vite:preloadError', (event: Event) => {
    const key = 'lwa:chunk-reload';
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last > 15_000) {
      sessionStorage.setItem(key, String(Date.now()));
      event.preventDefault();
      window.location.reload();
    }
  });

  window.addEventListener('error', (event: ErrorEvent) => {
    const msg = event.message || event.error?.message || 'Uncaught script error';
    // Ignore benign browser ResizeObserver loop notices
    if (msg.includes('ResizeObserver loop')) return;
    reportClientError({
      kind: 'error',
      message: msg,
      stack: event.error?.stack,
      filename: event.filename || undefined,
      lineno: event.lineno || undefined,
      colno: event.colno || undefined,
    });
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg = reason instanceof Error
      ? `${reason.name}: ${reason.message}`
      : typeof reason === 'string'
      ? reason
      : 'Unhandled Promise Rejection';
    reportClientError({
      kind: 'unhandledrejection',
      message: msg,
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  });

  // Lightweight fetch wrapper to give Dev Mode the timing and X-Request-Id of each /api/* request
  nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const isApi = rawUrl.startsWith('/api/') || rawUrl.includes(`${window.location.origin}/api/`);
    const skip = !isApi || rawUrl.includes('/api/debug/client-error') || rawUrl.includes('/api/admin/debug/stream');
    if (skip) return nativeFetch!(input, init);

    const method = (init?.method || (typeof input === 'object' && 'method' in input ? input.method : 'GET') || 'GET').toUpperCase();
    const path = cleanPath(rawUrl.replace(window.location.origin, ''));
    const route = cleanPath(`${window.location.pathname}${window.location.search}`);
    const start = performance.now();
    try {
      const res = await nativeFetch!(input, init);
      const durationMs = Math.round((performance.now() - start) * 10) / 10;
      const entry = recordRequest({ ts: Date.now(), method, path, route, status: res.status, durationMs, requestId: res.headers.get('x-request-id') || undefined, ok: res.ok });
      // Why it failed, from a copy of the answer. A successful answer is never read.
      if (!res.ok) res.clone().json().then(body => {
        if (typeof body?.message !== 'string') return;
        const at = networkEntries.indexOf(entry);
        if (at >= 0) { networkEntries[at] = { ...entry, error: body.message.slice(0, 600) }; emitChange(); }
      }).catch(() => undefined);
      return res;
    } catch (err: any) {
      const durationMs = Math.round((performance.now() - start) * 10) / 10;
      recordRequest({ ts: Date.now(), method, path, route, status: 0, durationMs, ok: false, error: err?.message || 'Network error', cancelled: err?.name === 'AbortError' || undefined });
      throw err;
    }
  };
};
