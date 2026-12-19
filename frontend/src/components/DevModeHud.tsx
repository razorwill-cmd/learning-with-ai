import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertCircle, Bug, Check, ChevronRight, Code2, Copy, Power, RefreshCw, Search, Trash2, X } from 'lucide-react';
import * as db from '../services/db';
import { AppUser } from '../types';
import { paths } from '../lib/paths';
import {
  ClientNetworkEntry,
  clearClientTelemetry,
  getClientErrorLog,
  getClientNetworkLog,
  keepTelemetry,
  reportClientError,
  subscribeClientTelemetry,
} from '../lib/clientTelemetry';
import { countProblems, findProblems, isBackground, isFailed, isSlow, Problem, SLOW_MS, writeReport } from '../lib/devProblems';
import { ErrorBoundary } from './ErrorBoundary';
import { notify } from './Toast';

type HudTab = 'problems' | 'requests' | 'session';
type Filter = 'all' | 'failed' | 'slow';

const clock = (ts: number) => new Date(ts).toLocaleTimeString('en-GB');
const ms = (n: number) => (n < 1000 ? `${Math.round(n)} ms` : `${(n / 1000).toFixed(1)} s`);
const smallButton = 'inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-1 text-zinc-200 transition hover:bg-white/15';

// Where the button sits: pixels from the right and bottom edges. It can be dragged, and stays where it was left.
type Spot = { right: number; bottom: number };
const SPOT_KEY = 'devHudSpot';
const EDGE = 12;
const DEFAULT_SPOT: Spot = { right: EDGE, bottom: EDGE };
const savedSpot = (): Spot => {
  try {
    const v = JSON.parse(localStorage.getItem(SPOT_KEY) ?? 'null');
    return Number.isFinite(v?.right) && Number.isFinite(v?.bottom) ? { right: v.right, bottom: v.bottom } : DEFAULT_SPOT;
  } catch { return DEFAULT_SPOT; }
};
const between = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

const Status: React.FC<{ r: ClientNetworkEntry }> = ({ r }) => (
  <span className={`flex-shrink-0 rounded px-1 font-semibold ${
    r.cancelled ? 'bg-white/10 text-zinc-400' : !r.status || r.status >= 500 ? 'bg-red-500/20 text-red-300' : r.status >= 400 ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
    {r.status || (r.cancelled ? 'stopped' : 'no answer')}
  </span>
);

// Why a request failed or took long: what the app was told, and what the server wrote while answering it.
const RequestDetails: React.FC<{ r: ClientNetworkEntry; onLeave(): void }> = ({ r, onLeave }) => {
  const [lines, setLines] = useState<db.DebugLogEntry[] | null>(null);
  const [problem, setProblem] = useState('');
  const { requestId } = r;
  useEffect(() => {
    if (!requestId) return;
    let live = true;
    db.getAdminDebugLogs({ q: requestId, limit: 60 })
      .then(res => { if (live) setLines(res.logs.filter(l => l.requestId === requestId).reverse()); })
      .catch(() => { if (live) setProblem('The server log could not be loaded.'); });
    return () => { live = false; };
  }, [requestId]);
  const server = lines?.find(l => l.source === 'http')?.durationMs;
  const written = lines?.filter(l => l.source !== 'http') ?? [];
  return (
    <div data-details className="space-y-2 border-t border-white/10 px-2 py-2 text-zinc-300">
      <p className="break-all text-zinc-100">{r.method} {r.path}</p>
      {r.error && <p className="break-words text-red-200">{r.error}</p>}
      <p className="text-zinc-400">
        {clock(r.ts)} · {ms(r.durationMs)} in all{server !== undefined && ` · server ${ms(server)}, network ${ms(Math.max(0, r.durationMs - server))}`}
      </p>
      {!requestId ? <p className="text-zinc-400">{r.status ? 'This answer didn’t come from the app’s server.' : 'It never got an answer, so the server has nothing on it.'}</p>
        : problem ? <p className="text-amber-200">{problem}</p>
          : !lines ? <p className="text-zinc-400">Looking in the server log…</p>
            : !lines.length ? <p className="text-zinc-400">No longer in the server log. It keeps the latest lines, and is emptied by a restart.</p>
              : !written.length ? <p className="text-zinc-400">The server wrote nothing else about this request.</p>
                : (
                  <ul className="space-y-1" aria-label="Server log">
                    {written.map(l => (
                      <li key={l.id} className="rounded bg-black/30 p-1.5">
                        <p className={`break-words ${l.level === 'error' ? 'text-red-300' : l.level === 'warn' ? 'text-amber-200' : ''}`}>{l.message}</p>
                        {l.stack && <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-all text-zinc-400">{l.stack}</pre>}
                      </li>
                    ))}
                  </ul>
                )}
      {requestId && <Link to={`${paths.admin}?tab=debug&q=${requestId}`} onClick={onLeave} className="inline-block text-amber-300 underline underline-offset-2">Open in Admin logs</Link>}
    </div>
  );
};

const Row: React.FC<{ open: boolean; onToggle(): void; details: React.ReactNode; children: React.ReactNode }> = ({ open, onToggle, details, children }) => (
  <li className="rounded border border-white/10 bg-white/[0.03]">
    <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-2 px-2 py-1.5 text-left transition hover:bg-white/5">
      <ChevronRight className={`h-3 w-3 flex-shrink-0 text-zinc-500 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
      {children}
    </button>
    {open && details}
  </li>
);

const KIND = { failed: ['Failed', 'text-red-300'], error: ['Error', 'text-red-300'], slow: ['Slow', 'text-amber-300'] } as const;

const ProblemRow: React.FC<{ p: Problem; open: boolean; onToggle(): void; onLeave(): void }> = ({ p, open, onToggle, onLeave }) => (
  <Row open={open} onToggle={onToggle} details={p.request ? <RequestDetails key={p.request.id} r={p.request} onLeave={onLeave} /> : (
    <div data-details className="space-y-2 border-t border-white/10 px-2 py-2 text-zinc-300">
      <p className="break-words">{p.error?.message}</p>
      <p className="break-all text-zinc-400">{clock(p.ts)} · {p.error?.route}</p>
      {p.error?.stack && <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all text-zinc-400">{p.error.stack}</pre>}
    </div>
  )}>
    <span className={`w-11 flex-shrink-0 font-semibold ${KIND[p.kind][1]}`}>{KIND[p.kind][0]}</span>
    <span className="min-w-0 flex-1">
      <span className="block truncate text-zinc-100">{p.kind === 'error' ? p.title : p.message}</span>
      <span className="block truncate text-zinc-400">{p.kind === 'error' ? p.message : p.title}</span>
    </span>
    {p.count > 1 && <span className="flex-shrink-0 rounded-full bg-white/10 px-1.5 text-zinc-200">×{p.count}</span>}
    <span className="flex-shrink-0 tabular-nums text-zinc-500">{clock(p.ts)}</span>
  </Row>
);

const Hud: React.FC<{ user: AppUser }> = ({ user }) => {
  const { pathname, search } = useLocation();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<HudTab>('problems');
  const [opened, setOpened] = useState<string | null>(null); // the row showing its details
  const [find, setFind] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [background, setBackground] = useState(false);
  const [log, setLog] = useState(() => ({ network: getClientNetworkLog(), errors: getClientErrorLog() }));
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [copied, setCopied] = useState(false);
  const [disabling, setDisabling] = useState(false);
  const [spot, setSpot] = useState<Spot>(savedSpot);
  const drag = useRef<{ x: number; y: number; from: Spot; to: Spot | null } | null>(null);
  const dragged = useRef(false); // the click that ends a drag doesn't open the panel

  const activeRef = useRef(true);
  const loadDevMode = useCallback(() => {
    const targetUserId = user.id;
    db.getFeatures()
      .then(f => {
        if (!activeRef.current) return;
        setEnabled(Boolean(f.devMode));
        keepTelemetry(f.devMode ? targetUserId : null);
      })
      .catch(() => undefined);
  }, [user.id]);
  useEffect(() => {
    activeRef.current = true;
    loadDevMode();
    window.addEventListener('lwa:features-changed', loadDevMode);
    return () => {
      activeRef.current = false;
      window.removeEventListener('lwa:features-changed', loadDevMode);
    };
  }, [loadDevMode]);

  useEffect(() => {
    if (!enabled) return;
    const read = () => setLog({ network: getClientNetworkLog(), errors: getClientErrorLog() });
    read();
    const unsub = subscribeClientTelemetry(read);
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.code !== 'KeyD') return;
      e.preventDefault(); // the browser would bookmark every tab
      if (!e.repeat) setOpen(v => !v);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      unsub();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, [enabled]);

  const { network, errors } = log;
  const problems = useMemo(() => findProblems(network, errors), [network, errors]);
  if (!enabled) return null;

  const count = countProblems(network, errors);
  const word = find.trim().toLowerCase();
  const shown = network.filter(r => (background || isFailed(r) || !isBackground(r.path))
    && (filter === 'all' || (filter === 'failed' ? isFailed(r) : isSlow(r)))
    && (!word || `${r.method} ${r.path} ${r.status} ${r.requestId ?? ''} ${r.error ?? ''}`.toLowerCase().includes(word)));
  const size = `${viewport.w}×${viewport.h}`;
  const heap = (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
  const toggle = (key: string) => setOpened(k => (k === key ? null : key));
  const close = () => setOpen(false);

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(writeReport(problems, { page: pathname, browser: navigator.userAgent, screen: size, at: new Date() }));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      notify('Report copied.', 'info');
    } catch {
      notify('Could not copy to the clipboard.');
    }
  };

  const handleTurnOff = async () => {
    setDisabling(true);
    try {
      await db.setDevModeEnabled(false);
      setEnabled(false);
      setOpen(false);
      window.dispatchEvent(new Event('lwa:features-changed'));
      notify('Dev Mode turned off.', 'info');
    } catch (err: any) {
      notify(err?.message || 'Could not disable Dev Mode.');
    } finally {
      setDisabling(false);
    }
  };

  const handleHardReload = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.update().catch(() => undefined)));
      }
    } catch { /* ignore */ }
    window.location.reload();
  };

  // A smaller window must not leave the button outside it.
  const right = between(spot.right, EDGE, Math.max(EDGE, viewport.w - 72));
  const bottom = between(spot.bottom, EDGE, Math.max(EDGE, viewport.h - 42));
  // The panel opens on the side of the button with more room, and never past an edge.
  const panelWidth = Math.min(viewport.w - 2 * EDGE, 600);
  const above = bottom < viewport.h / 2;
  const panelStyle: React.CSSProperties = {
    width: panelWidth,
    right: between(right, EDGE, Math.max(EDGE, viewport.w - panelWidth - EDGE)),
    maxHeight: Math.min(560, (above ? viewport.h - bottom : bottom) - 56),
    ...(above ? { bottom: bottom + 40 } : { top: viewport.h - bottom + 8 }),
  };

  const startDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    dragged.current = false;
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, from: { right, bottom }, to: null };
  };
  const moveDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.to && Math.hypot(dx, dy) < 5) return; // a click with a shaky hand
    const { offsetWidth, offsetHeight } = e.currentTarget;
    d.to = {
      right: between(d.from.right - dx, EDGE, viewport.w - offsetWidth - EDGE),
      bottom: between(d.from.bottom - dy, EDGE, viewport.h - offsetHeight - EDGE),
    };
    setSpot(d.to);
  };
  const endDrag = () => {
    const to = drag.current?.to;
    if (to) {
      dragged.current = true;
      try { localStorage.setItem(SPOT_KEY, JSON.stringify(to)); } catch { /* kept until the page is reloaded */ }
    }
    drag.current = null;
  };

  const icon = 'rounded p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100';
  const chip = (on: boolean) => `rounded-md px-2 py-1 transition ${on ? 'bg-amber-500/20 font-semibold text-amber-300' : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'}`;

  // Under the tutor (z-50), which opens in the same corner, so the button never covers its Send button.
  return (
    <div className="font-mono text-xs">
      {open && (
        <section aria-label="Dev Mode" style={panelStyle} className="fixed z-40 flex flex-col overflow-hidden rounded-xl border border-amber-400/75 bg-zinc-900 text-zinc-100 shadow-[0_12px_40px_rgba(0,0,0,0.65)]">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-amber-500/10 py-1 pl-3 pr-1.5">
            <h2 className="font-semibold text-amber-300">Dev Mode</h2>
            <div className="flex flex-shrink-0 items-center">
              <button type="button" onClick={copyReport} className={`${smallButton} mr-1`}>{copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}Copy report</button>
              <button type="button" onClick={() => { clearClientTelemetry(); setOpened(null); }} className={icon} aria-label="Clear the lists" title="Clear the lists"><Trash2 className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={handleHardReload} className={icon} aria-label="Clear caches and reload" title="Clear caches and reload"><RefreshCw className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={handleTurnOff} disabled={disabling} className={icon} aria-label="Turn off Dev Mode" title="Turn off Dev Mode"><Power className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={close} className={icon} aria-label="Close" title="Close (Ctrl+Shift+D)"><X className="h-3.5 w-3.5" /></button>
            </div>
          </div>

          <div className="flex items-center gap-1 border-b border-white/10 px-2 py-1.5">
            {([['problems', `Problems (${problems.length})`], ['requests', 'Requests'], ['session', 'Session']] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setOpened(null); }} className={chip(tab === id)}>{label}</button>
            ))}
          </div>

          {tab === 'requests' && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-white/10 px-2 py-1.5">
              <label className="flex min-w-0 flex-1 basis-36 items-center gap-1.5 rounded border border-white/15 bg-black/30 px-2 focus-within:border-amber-400/70">
                <Search className="h-3 w-3 flex-shrink-0 text-zinc-500" aria-hidden="true" />
                <input value={find} onChange={e => setFind(e.target.value)} aria-label="Search requests" placeholder="Search" className="min-w-0 flex-1 bg-transparent py-1 text-zinc-100 outline-none placeholder:text-zinc-500" />
              </label>
              <div className="flex">
                {(['all', 'failed', 'slow'] as const).map(f => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={chip(filter === f)}>{f[0].toUpperCase() + f.slice(1)}</button>)}
              </div>
              <label className="flex items-center gap-1.5 text-zinc-400"><input type="checkbox" checked={background} onChange={e => setBackground(e.target.checked)} className="accent-amber-400" />Background</label>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {tab === 'problems' && (problems.length
              ? <ul className="space-y-1">{problems.map(p => <ProblemRow key={p.key} p={p} open={opened === p.key} onToggle={() => toggle(p.key)} onLeave={close} />)}</ul>
              : <p className="px-4 py-8 text-center text-zinc-400">No problems recorded. Failed requests, browser errors and anything over {SLOW_MS / 1000} second show up here.</p>)}

            {tab === 'requests' && (shown.length ? (
              <ul className="space-y-1">
                {shown.map(r => (
                  <Row key={r.id} open={opened === `r${r.id}`} onToggle={() => toggle(`r${r.id}`)} details={<RequestDetails r={r} onLeave={close} />}>
                    <span className="w-12 flex-shrink-0 font-semibold text-sky-300">{r.method}</span>
                    <Status r={r} />
                    <span className="min-w-0 flex-1 truncate text-zinc-200">{r.path.replace(/^\/api/, '')}</span>
                    <span className={`flex-shrink-0 tabular-nums ${isSlow(r) ? 'text-amber-300' : 'text-zinc-400'}`}>{ms(r.durationMs)}</span>
                  </Row>
                ))}
              </ul>
            ) : <p className="px-4 py-8 text-center text-zinc-400">{network.length ? 'No request matches.' : 'No requests yet.'}</p>)}

            {tab === 'session' && (
              <div className="space-y-3 p-1">
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
                  {[
                    ['Signed in as', `${user.name} (${user.email})`],
                    ['User ID', user.id],
                    ['Page', `${pathname}${search}`],
                    ['Window', size],
                    ['Connection', navigator.onLine ? 'Online' : 'Offline'],
                    ['Offline copy', 'serviceWorker' in navigator && navigator.serviceWorker.controller ? 'Active' : 'Not active'],
                    ...(heap ? [['Memory', `${(heap / 1048576).toFixed(0)} MB`]] : []),
                  ].map(([k, v]) => <React.Fragment key={k}><dt className="text-zinc-400">{k}</dt><dd className="break-all text-zinc-100">{v}</dd></React.Fragment>)}
                </dl>
                <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
                  <button type="button" className={smallButton} onClick={() => {
                    reportClientError({ kind: 'manual', message: 'Test error from Dev Mode', stack: new Error('Test error from Dev Mode').stack });
                    notify('Test error sent to Admin logs.', 'info');
                  }}><Bug className="h-3 w-3" />Send a test error</button>
                  <Link to={`${paths.admin}?tab=debug`} onClick={close} className={smallButton}>Open Admin logs</Link>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <button
        type="button"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClick={e => { if (dragged.current && e.detail) return; setOpen(v => !v); }}
        style={{ right, bottom }}
        className="fixed z-40 inline-flex touch-none select-none items-center gap-2 rounded-full border border-amber-400/80 bg-zinc-900 px-3 py-1.5 text-[11px] font-medium text-zinc-100 shadow-[0_4px_18px_rgba(0,0,0,0.6)] transition hover:border-amber-300 hover:bg-zinc-800"
        title="Dev Mode: click to open, drag to move (Ctrl+Shift+D)"
        aria-expanded={open}
      >
        <Code2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
        <span className="font-semibold tracking-wide text-amber-300">DEV</span>
        {count > 0 && (
          <span data-count className="inline-flex items-center gap-1 rounded-full bg-red-500/25 px-1.5 font-semibold text-red-200">
            <AlertCircle className="h-3 w-3" aria-hidden="true" />{count}<span className="sr-only"> problems</span>
          </span>
        )}
      </button>
    </div>
  );
};

// For admins only. If it breaks, it goes away quietly: it must never take the app with it.
export const DevModeHud: React.FC<{ user: AppUser }> = ({ user }) => {
  useEffect(() => {
    if (!user.isAdmin) keepTelemetry(null);
    return () => keepTelemetry(null);
  }, [user.id, user.isAdmin]);
  return user.isAdmin ? <ErrorBoundary quiet><Hud user={user} /></ErrorBoundary> : null;
};
