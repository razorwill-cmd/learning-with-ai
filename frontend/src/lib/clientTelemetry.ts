export interface ClientNetworkEntry {
  id: number;
  ts: number;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  requestId?: string;
  ok: boolean;
  error?: string;
}

export interface ClientErrorEntry {
  id: number;
  ts: number;
  kind: 'error' | 'unhandledrejection' | 'manual';
  message: string;
  route: string;
  stack?: string;
  filename?: string;
  lineno?: number;
  colno?: number;
}

const MAX_NET = 80;
const MAX_ERR = 80;

let installed = false;
let seq = 1;
const networkEntries: ClientNetworkEntry[] = [];
const errorEntries: ClientErrorEntry[] = [];
const listeners = new Set<() => void>();
const recentErrorKeys = new Map<string, number>();

const emitChange = () => {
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
    route: `${window.location.pathname}${window.location.search}`,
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

  // Lightweight fetch wrapper to populate Dev Mode HUD network tab with /api/* timings & X-Request-Id
  nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const isApi = rawUrl.startsWith('/api/') || rawUrl.includes(`${window.location.origin}/api/`);
    const skip = !isApi || rawUrl.includes('/api/debug/client-error') || rawUrl.includes('/api/admin/debug/stream');
    if (skip) return nativeFetch!(input, init);

    const method = (init?.method || (typeof input === 'object' && 'method' in input ? input.method : 'GET') || 'GET').toUpperCase();
    const path = rawUrl.replace(window.location.origin, '');
    const start = performance.now();
    try {
      const res = await nativeFetch!(input, init);
      const durationMs = Math.round((performance.now() - start) * 10) / 10;
      networkEntries.unshift({
        id: seq++,
        ts: Date.now(),
        method,
        path,
        status: res.status,
        durationMs,
        requestId: res.headers.get('x-request-id') || undefined,
        ok: res.ok,
      });
      if (networkEntries.length > MAX_NET) networkEntries.length = MAX_NET;
      emitChange();
      return res;
    } catch (err: any) {
      const durationMs = Math.round((performance.now() - start) * 10) / 10;
      networkEntries.unshift({
        id: seq++,
        ts: Date.now(),
        method,
        path,
        status: 0,
        durationMs,
        ok: false,
        error: err?.message || 'Network error',
      });
      if (networkEntries.length > MAX_NET) networkEntries.length = MAX_NET;
      emitChange();
      throw err;
    }
  };
};
