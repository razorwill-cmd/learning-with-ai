import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  Bug,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Power,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import * as db from '../services/db';
import { AppUser } from '../types';
import { paths } from '../lib/paths';
import {
  ClientErrorEntry,
  ClientNetworkEntry,
  clearClientTelemetry,
  getClientErrorLog,
  getClientNetworkLog,
  reportClientError,
  subscribeClientTelemetry,
} from '../lib/clientTelemetry';
import { notify } from './Toast';

interface DevModeHudProps {
  user: AppUser;
}

type HudTab = 'network' | 'errors' | 'session';

const fmtClock = (ts: number) => {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
};

export const DevModeHud: React.FC<DevModeHudProps> = ({ user }) => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();

  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<HudTab>('network');
  const [network, setNetwork] = useState<ClientNetworkEntry[]>(() => getClientNetworkLog());
  const [errors, setErrors] = useState<ClientErrorEntry[]>(() => getClientErrorLog());
  const [viewport, setViewport] = useState(() => `${window.innerWidth}×${window.innerHeight}`);
  const [copied, setCopied] = useState<string | null>(null);
  const [disabling, setDisabling] = useState(false);

  const loadDevMode = useCallback(() => {
    db.getFeatures()
      .then(f => setEnabled(Boolean(f.devMode)))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadDevMode();
    const onFeaturesChanged = () => loadDevMode();
    window.addEventListener('lwa:features-changed', onFeaturesChanged);
    return () => window.removeEventListener('lwa:features-changed', onFeaturesChanged);
  }, [loadDevMode]);

  useEffect(() => {
    if (!enabled) return;
    const unsub = subscribeClientTelemetry(() => {
      setNetwork(getClientNetworkLog());
      setErrors(getClientErrorLog());
    });
    const onResize = () => setViewport(`${window.innerWidth}×${window.innerHeight}`);
    window.addEventListener('resize', onResize);
    return () => {
      unsub();
      window.removeEventListener('resize', onResize);
    };
  }, [enabled]);

  if (!enabled) return null;

  const lastReq = network[0];
  const perfMem = (performance as any)?.memory as
    | { usedJSHeapSize: number; jsHeapSizeLimit: number }
    | undefined;
  const heapMb = perfMem ? `${(perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(1)} MB` : null;

  const copyVal = async (key: string, val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopied(key);
      notify(`${label} copied.`);
      setTimeout(() => setCopied(prev => (prev === key ? null : prev)), 1500);
    } catch {
      notify('Could not copy to clipboard.');
    }
  };

  const handleTurnOff = async () => {
    if (!user.isAdmin) return;
    setDisabling(true);
    try {
      await db.setDevModeEnabled(false);
      setEnabled(false);
      setOpen(false);
      window.dispatchEvent(new Event('lwa:features-changed'));
      notify('Dev Mode turned off.');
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

  const handleOpenAdminLogs = () => {
    setOpen(false);
    navigate(`${paths.admin}?tab=debug`);
  };

  return (
    <div className="pointer-events-none fixed bottom-3 left-3 z-50 flex flex-col items-start gap-2 font-mono text-xs">
      {open && (
        <div className="pointer-events-auto flex w-[min(92vw,540px)] flex-col overflow-hidden rounded-xl border border-amber-400/75 bg-zinc-900/95 text-zinc-100 ring-1 ring-amber-400/30 shadow-[0_12px_40px_rgba(0,0,0,0.65),0_0_20px_rgba(251,191,36,0.18)] backdrop-blur-md">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-amber-500/10 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
              <span className="font-semibold tracking-wider text-amber-300">DEV MODE</span>
              <span className="truncate rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300">
                {pathname}{search}
              </span>
            </div>
            <div className="flex flex-shrink-0 items-center gap-1">
              {user.isAdmin && (
                <button
                  type="button"
                  onClick={handleOpenAdminLogs}
                  className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-200 transition hover:bg-white/15"
                  title="Open Admin Debug & Logs"
                >
                  <ExternalLink className="h-3 w-3" />
                  Admin Logs
                </button>
              )}
              <button
                type="button"
                onClick={handleHardReload}
                className="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
                title="Clear caches & reload"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              {user.isAdmin && (
                <button
                  type="button"
                  onClick={handleTurnOff}
                  disabled={disabling}
                  className="rounded p-1 text-amber-300 transition hover:bg-red-500/20 hover:text-red-300"
                  title="Turn off Dev Mode"
                >
                  <Power className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
                title="Minimize"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.02] px-3 py-1.5 text-[11px]">
            <div className="flex items-center gap-1">
              {(
                [
                  ['network', `Network (${network.length})`],
                  ['errors', `Errors (${errors.length})`],
                  ['session', 'Session'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`rounded-md px-2 py-0.5 transition ${
                    tab === id
                      ? 'bg-amber-500/20 font-semibold text-amber-300'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[10px] text-zinc-400">
              <span>{viewport}</span>
              {heapMb && <span>· {heapMb}</span>}
              {(network.length > 0 || errors.length > 0) && (
                <button
                  type="button"
                  onClick={() => { clearClientTelemetry(); notify('Cleared Dev HUD buffer.'); }}
                  className="rounded p-0.5 text-zinc-400 hover:text-zinc-100"
                  title="Clear HUD lists"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Body */}
          <div className="max-h-72 overflow-y-auto p-2 text-[11px]">
            {tab === 'network' && (
              network.length === 0 ? (
                <p className="py-6 text-center text-zinc-500">No API requests recorded yet.</p>
              ) : (
                <div className="space-y-1">
                  {network.map(req => (
                    <div
                      key={req.id}
                      className="flex items-center gap-2 rounded border border-white/5 bg-white/[0.03] px-2 py-1"
                    >
                      <span className="w-[54px] flex-shrink-0 text-[10px] text-zinc-500">{fmtClock(req.ts)}</span>
                      <span className="w-[38px] flex-shrink-0 font-semibold text-sky-400">{req.method}</span>
                      <span
                        className={`flex-shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold ${
                          req.status === 0 || req.status >= 500
                            ? 'bg-red-500/20 text-red-400'
                            : req.status >= 400
                            ? 'bg-amber-500/20 text-amber-400'
                            : 'bg-emerald-500/20 text-emerald-400'
                        }`}
                      >
                        {req.status || 'ERR'}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-zinc-200" title={req.path}>
                        {req.path}
                      </span>
                      <span className={`flex-shrink-0 tabular-nums ${req.durationMs >= 500 ? 'text-amber-400' : 'text-zinc-400'}`}>
                        {req.durationMs}ms
                      </span>
                      {req.requestId && (
                        <button
                          type="button"
                          onClick={() => copyVal(`req-${req.id}`, req.requestId!, 'Request ID')}
                          className="flex-shrink-0 rounded px-1 text-[10px] text-zinc-500 hover:bg-white/10 hover:text-zinc-200"
                          title={`Copy ${req.requestId}`}
                        >
                          {copied === `req-${req.id}` ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )
            )}

            {tab === 'errors' && (
              errors.length === 0 ? (
                <p className="py-6 text-center text-zinc-500">No browser errors captured in this session.</p>
              ) : (
                <div className="space-y-1.5">
                  {errors.map(err => (
                    <div key={err.id} className="rounded border border-red-500/25 bg-red-950/25 p-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-red-300">[{err.kind}] {err.message}</span>
                        <span className="flex-shrink-0 text-[10px] text-zinc-500">{fmtClock(err.ts)}</span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-zinc-400">Route: {err.route}</p>
                      {err.stack && (
                        <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-all text-[10px] text-red-200/80">
                          {err.stack}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              )
            )}

            {tab === 'session' && (
              <div className="space-y-2 p-1">
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                  <dt className="text-zinc-400">User</dt>
                  <dd className="truncate text-right text-zinc-100">{user.name} ({user.isAdmin ? 'Admin' : 'Learner'})</dd>
                  <dt className="text-zinc-400">Email</dt>
                  <dd className="truncate text-right text-zinc-100">{user.email}</dd>
                  <dt className="text-zinc-400">User ID</dt>
                  <dd className="truncate text-right text-zinc-300">{user.id}</dd>
                  <dt className="text-zinc-400">Route</dt>
                  <dd className="truncate text-right text-zinc-100">{pathname}{search}</dd>
                  <dt className="text-zinc-400">Viewport / Online</dt>
                  <dd className="text-right text-zinc-100">{viewport} · {navigator.onLine ? 'Online' : 'Offline'}</dd>
                  <dt className="text-zinc-400">Service Worker</dt>
                  <dd className="text-right text-zinc-100">
                    {'serviceWorker' in navigator && navigator.serviceWorker.controller ? 'Active' : 'Inactive'}
                  </dd>
                </dl>
                <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      reportClientError({
                        kind: 'manual',
                        message: `Test client error from Dev HUD on ${pathname}`,
                        stack: new Error('Test client error from Dev HUD').stack,
                      });
                      notify('Sent test client error to Admin Debug & Logs.');
                    }}
                    className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/15 px-2.5 py-1 text-[11px] text-red-300 transition hover:bg-red-500/25"
                  >
                    <Bug className="h-3 w-3" />
                    Send test browser error
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyVal(
                        'diag',
                        JSON.stringify({ route: `${pathname}${search}`, viewport, user: { id: user.id, email: user.email, isAdmin: user.isAdmin }, recentNetwork: network.slice(0, 10), errors }, null, 2),
                        'Session diagnostics',
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-200 transition hover:bg-white/15"
                  >
                    {copied === 'diag' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    Copy diagnostics
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Compact Floating Pill */}
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-amber-400/80 bg-zinc-900/95 px-3 py-1.5 text-[11px] font-medium text-zinc-100 ring-1 ring-amber-400/35 shadow-[0_4px_18px_rgba(0,0,0,0.6),0_0_16px_rgba(251,191,36,0.22)] backdrop-blur-md transition hover:border-amber-300 hover:bg-zinc-800"
        title="Toggle Dev Mode HUD"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
        <Code2 className="h-3.5 w-3.5 text-amber-300" />
        <span className="font-semibold tracking-wide text-amber-300">DEV</span>
        {lastReq && (
          <span className="hidden items-center gap-1 text-zinc-400 sm:inline-flex">
            <Activity className="h-3 w-3" />
            {lastReq.durationMs}ms
          </span>
        )}
        {errors.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-red-300">
            <AlertCircle className="h-3 w-3" />
            {errors.length}
          </span>
        )}
      </button>
    </div>
  );
};
