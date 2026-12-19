import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Bug,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Cpu,
  Database,
  Download,
  Info,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import * as db from '../services/db';
import { POLLING_PATHS } from '../lib/devProblems';
import { Panel } from './Page';
import { useConfirm } from './Confirm';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Badge } from '@/src/components/ui/badge';
import { Progress } from '@/src/components/ui/progress';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

const MAX_CLIENT_LOGS = 1000;

const fmtBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
};

const fmtUptime = (secs: number): string => {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
};

const fmtTime = (ts: number): string => {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
};

const levelBadgeClass = (level: db.DebugLogLevel): string => {
  switch (level) {
    case 'error':
      return 'border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-400';
    case 'warn':
      return 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-400';
    case 'debug':
      return 'border-zinc-500/30 bg-zinc-500/15 text-zinc-700 dark:text-zinc-400';
    default:
      return 'border-sky-500/30 bg-sky-500/15 text-sky-700 dark:text-sky-400';
  }
};

const statusBadgeClass = (status: number): string => {
  if (status >= 500) return 'bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30';
  if (status >= 400) return 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30';
  if (status >= 300) return 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30';
  return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30';
};

const serviceDotClass = (status: db.DebugServiceProbe['status']): string => {
  switch (status) {
    case 'healthy':
      return 'bg-emerald-400';
    case 'degraded':
      return 'bg-amber-400';
    case 'offline':
      return 'bg-red-400';
    default:
      return 'bg-zinc-500';
  }
};

const methodClass = (method: string): string => {
  switch (method.toUpperCase()) {
    case 'GET':
      return 'text-sky-700 dark:text-sky-400';
    case 'POST':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'PUT':
    case 'PATCH':
      return 'text-amber-700 dark:text-amber-400';
    case 'DELETE':
      return 'text-red-700 dark:text-red-400';
    default:
      return 'text-brand-text-muted';
  }
};

export const DebugLogsPanel: React.FC = () => {
  const confirm = useConfirm();
  const [logs, setLogs] = useState<db.DebugLogEntry[]>([]);
  const [counts, setCounts] = useState<db.DebugLogCounts | null>(null);
  const [diagnostics, setDiagnostics] = useState<db.DebugDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);

  // Live SSE streaming
  const [isLive, setIsLive] = useState(true);
  const [streamStatus, setStreamStatus] = useState<'connecting' | 'connected' | 'paused' | 'disconnected'>('connecting');
  const [queuedCount, setQueuedCount] = useState(0);
  const queuedRef = useRef<db.DebugLogEntry[]>([]);
  const isLiveRef = useRef(isLive);
  isLiveRef.current = isLive;

  // Filters
  const [levelFilter, setLevelFilter] = useState<'all' | db.DebugLogLevel>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | db.DebugLogSource>('all');
  const [searchParams] = useSearchParams();
  const asked = searchParams.get('q') ?? ''; // a request ID, from Dev Mode
  const [query, setQuery] = useState(asked);
  useEffect(() => { if (asked) setQuery(asked); }, [asked]);
  const [hidePolls, setHidePolls] = useState(true);
  const [slowOnly, setSlowOnly] = useState(false);
  const [errorsOnly, setErrorsOnly] = useState(false);

  // Inspector & UI state
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showEnv, setShowEnv] = useState(false);
  const [emitting, setEmitting] = useState(false);
  const [devMode, setDevMode] = useState<boolean | null>(null);
  const [savingDevMode, setSavingDevMode] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const sync = () => {
      db.getAdminFeatures().then(f => setDevMode(Boolean(f.devMode))).catch(() => undefined);
    };
    sync();
    window.addEventListener('lwa:features-changed', sync);
    return () => window.removeEventListener('lwa:features-changed', sync);
  }, []);

  const toggleDevMode = async () => {
    if (devMode === null) return;
    setSavingDevMode(true);
    try {
      const res = await db.setDevModeEnabled(!devMode);
      setDevMode(res.devMode);
      window.dispatchEvent(new Event('lwa:features-changed'));
      notify(res.devMode ? 'Frontend Dev Mode enabled.' : 'Frontend Dev Mode disabled.');
    } catch (err: any) {
      notify(err?.message || 'Could not toggle Dev Mode.');
    } finally {
      setSavingDevMode(false);
    }
  };

  const fetchLogs = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await db.getAdminDebugLogs({ limit: 500 });
      setLogs(res.logs);
      setCounts(res.counts);
    } catch (err: any) {
      notify(err?.message || 'Could not load debug logs.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchDiagnostics = useCallback(async (quiet = false) => {
    if (!quiet) setProbing(true);
    try {
      const diag = await db.getAdminDebugDiagnostics();
      setDiagnostics(diag);
      setCounts(diag.logs);
    } catch (err: any) {
      if (!quiet) notify(err?.message || 'Could not load system diagnostics.');
    } finally {
      setProbing(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
    fetchDiagnostics();
  }, [fetchLogs, fetchDiagnostics]);

  // Refresh diagnostics periodically while live
  useEffect(() => {
    if (!isLive) return;
    const timer = setInterval(() => {
      fetchDiagnostics(true);
    }, 15_000);
    return () => clearInterval(timer);
  }, [isLive, fetchDiagnostics]);

  // Real-time SSE log stream
  useEffect(() => {
    const es = new EventSource('/api/admin/debug/stream', { withCredentials: true });
    setStreamStatus(isLiveRef.current ? 'connecting' : 'paused');

    es.addEventListener('connected', () => {
      setStreamStatus(isLiveRef.current ? 'connected' : 'paused');
    });

    es.addEventListener('log', (evt: MessageEvent) => {
      try {
        const entry = JSON.parse(evt.data) as db.DebugLogEntry;
        if (!isLiveRef.current) {
          queuedRef.current.unshift(entry);
          if (queuedRef.current.length > 500) queuedRef.current.length = 500;
          setQueuedCount(queuedRef.current.length);
          return;
        }
        setLogs(prev => {
          if (prev.some(e => e.id === entry.id)) return prev;
          const next = [entry, ...prev];
          return next.length > MAX_CLIENT_LOGS ? next.slice(0, MAX_CLIENT_LOGS) : next;
        });
        setCounts(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            total: Math.min(prev.capacity, prev.total + 1),
            byLevel: { ...prev.byLevel, [entry.level]: (prev.byLevel[entry.level] || 0) + 1 },
            bySource: { ...prev.bySource, [entry.source]: (prev.bySource[entry.source] || 0) + 1 },
          };
        });
      } catch {
        /* ignore malformed event */
      }
    });

    es.onerror = () => {
      setStreamStatus('disconnected');
    };

    return () => {
      es.close();
    };
  }, []);

  // Keyboard shortcut: "/" focuses log search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName || '') && !target?.isContentEditable && !document.querySelector('[role="dialog"]')) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleLive = () => {
    if (isLive) {
      setIsLive(false);
      setStreamStatus('paused');
    } else {
      if (queuedRef.current.length > 0) {
        const flushed = queuedRef.current;
        queuedRef.current = [];
        setQueuedCount(0);
        setLogs(prev => {
          const seen = new Set(prev.map(p => p.id));
          const unique = flushed.filter(f => !seen.has(f.id));
          return [...unique, ...prev].slice(0, MAX_CLIENT_LOGS);
        });
      }
      setIsLive(true);
      setStreamStatus('connected');
    }
  };

  const toggleExpand = (id: number) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyText = async (key: string, value: string, toastMsg: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      notify(toastMsg);
      setTimeout(() => setCopiedId(prev => (prev === key ? null : prev)), 1800);
    } catch {
      notify('Could not copy to clipboard.');
    }
  };

  const handleEmitTest = async (level: db.DebugLogLevel) => {
    setEmitting(true);
    try {
      await db.emitAdminDebugTestLog(level);
      notify(`Emitted test ${level.toUpperCase()} event.`);
    } catch (err: any) {
      notify(err?.message || 'Could not emit test event.');
    } finally {
      setEmitting(false);
    }
  };

  const handleClearLogs = async () => {
    const ok = await confirm({
      title: 'Clear debug log buffer?',
      body: 'This clears all in-memory backend debug logs currently stored on the server. Docker stdout logs are unaffected.',
      action: 'Clear logs',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await db.clearAdminDebugLogs();
      setLogs(res.logs);
      setCounts(res.counts);
      setExpandedIds(new Set());
      queuedRef.current = [];
      setQueuedCount(0);
      notify('Debug log buffer cleared.');
    } catch (err: any) {
      notify(err?.message || 'Could not clear logs.');
    }
  };

  // Client-side filtered logs
  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter(e => {
      if (errorsOnly && e.level !== 'error' && e.level !== 'warn' && !(e.status && e.status >= 400)) return false;
      if (levelFilter !== 'all' && e.level !== levelFilter) return false;
      if (sourceFilter !== 'all' && e.source !== sourceFilter) return false;
      if (hidePolls && e.source === 'http' && e.path) {
        const base = e.path.split('?')[0];
        if (POLLING_PATHS.has(base)) return false;
      }
      if (slowOnly && (typeof e.durationMs !== 'number' || e.durationMs < 500)) return false;
      if (q) {
        const hay = `${e.message} ${e.path || ''} ${e.requestId || ''} ${e.userEmail || ''} ${e.userId || ''} ${e.ip || ''} ${e.stack || ''} ${e.meta ? JSON.stringify(e.meta) : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, levelFilter, sourceFilter, query, hidePolls, slowOnly, errorsOnly]);

  const exportLogs = (format: 'json' | 'log') => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    let content: string;
    let mime: string;
    let ext: string;
    if (format === 'json') {
      content = JSON.stringify(
        { exportedAt: new Date().toISOString(), count: filteredLogs.length, diagnostics, logs: filteredLogs },
        null,
        2,
      );
      mime = 'application/json;charset=utf-8';
      ext = 'json';
    } else {
      content = filteredLogs
        .map(e => {
          const ts = new Date(e.ts).toISOString();
          const meta = [e.requestId, e.userEmail, e.ip, e.durationMs !== undefined ? `${e.durationMs}ms` : null]
            .filter(Boolean)
            .join(' ');
          const base = `[${ts}] [${e.level.toUpperCase()}] [${e.source}] ${e.message}${meta ? ` | ${meta}` : ''}`;
          return e.stack ? `${base}\n${e.stack}` : base;
        })
        .join('\n');
      mime = 'text/plain;charset=utf-8';
      ext = 'log';
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lwa-debug-logs-${stamp}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`Exported ${filteredLogs.length} log entries (.${ext}).`);
  };

  const heapPct = diagnostics
    ? Math.min(100, Math.round((diagnostics.runtime.memory.heapUsedBytes / Math.max(1, diagnostics.runtime.memory.heapTotalBytes)) * 100))
    : 0;
  const bufferPct = counts ? Math.min(100, Math.round((counts.total / Math.max(1, counts.capacity)) * 100)) : 0;
  const errorCount = counts?.byLevel.error ?? 0;
  const warnCount = counts?.byLevel.warn ?? 0;

  return (
    <div className="space-y-4">
      {/* 4-Card Live Telemetry Ribbon */}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Stream & Buffer */}
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">
              <Radio className="h-3.5 w-3.5" />
              Live Stream
            </dt>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
              <span
                className={`h-2 w-2 rounded-full ${
                  streamStatus === 'connected'
                    ? 'animate-pulse bg-emerald-400'
                    : streamStatus === 'paused'
                    ? 'bg-amber-400'
                    : streamStatus === 'connecting'
                    ? 'bg-sky-400'
                    : 'bg-red-400'
                }`}
              />
              {streamStatus === 'connected' ? 'Live' : streamStatus}
            </span>
          </div>
          <dd className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums">{counts ? counts.total : '—'}</span>
            <span className="text-xs text-brand-text-muted">/ {counts?.capacity ?? 2000} buffered</span>
          </dd>
          <Progress value={bufferPct} className="mt-2 h-1.5" />
        </div>

        {/* Card 2: Errors & Warnings */}
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">
              <AlertCircle className="h-3.5 w-3.5" />
              Errors &amp; Alerts
            </dt>
            {errorCount > 0 ? (
              <Badge variant="secondary" className="border border-red-500/30 bg-red-500/15 text-[10px] font-semibold text-red-400">
                Attention
              </Badge>
            ) : (
              <Badge variant="secondary" className="border border-emerald-500/30 bg-emerald-500/15 text-[10px] font-semibold text-emerald-400">
                Clean
              </Badge>
            )}
          </div>
          <dd className="mt-2 flex items-baseline gap-3">
            <span className={`text-2xl font-semibold tabular-nums ${errorCount > 0 ? 'text-red-400' : ''}`}>
              {errorCount}
            </span>
            <span className="text-xs text-brand-text-muted">errors</span>
            <span className={`text-lg font-semibold tabular-nums ${warnCount > 0 ? 'text-amber-400' : 'text-brand-text-muted'}`}>
              {warnCount}
            </span>
            <span className="text-xs text-brand-text-muted">warns</span>
          </dd>
          <p className="mt-1 text-xs text-brand-text-muted">
            {diagnostics
              ? `HTTP 4xx: ${diagnostics.metrics.status.s4xx} · 5xx: ${diagnostics.metrics.status.s5xx}`
              : 'Loading HTTP status breakdown…'}
          </p>
        </div>

        {/* Card 3: API Latency */}
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">
              <Activity className="h-3.5 w-3.5" />
              API Latency
            </dt>
            <span className="font-mono text-[11px] text-brand-text-muted">
              {diagnostics ? `${diagnostics.metrics.requestsPerMin} req/m` : '—'}
            </span>
          </div>
          <dd className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums">
              {diagnostics ? `${diagnostics.metrics.latencyMs.p50}ms` : '—'}
            </span>
            <span className="text-xs text-brand-text-muted">
              p50 · p95 {diagnostics ? `${diagnostics.metrics.latencyMs.p95}ms` : '—'}
            </span>
          </dd>
          <p className="mt-1 text-xs text-brand-text-muted">
            {diagnostics
              ? `${diagnostics.metrics.totalRequests} requests · ${diagnostics.metrics.slowCount} slow (>500ms)`
              : 'Measuring request telemetry…'}
          </p>
        </div>

        {/* Card 4: Node Runtime */}
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">
              <Cpu className="h-3.5 w-3.5" />
              Node Runtime
            </dt>
            <span className="font-mono text-[11px] text-brand-text-muted">
              {diagnostics ? fmtUptime(diagnostics.runtime.uptimeSeconds) : '—'}
            </span>
          </div>
          <dd className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums">
              {diagnostics ? fmtBytes(diagnostics.runtime.memory.heapUsedBytes) : '—'}
            </span>
            <span className="text-xs text-brand-text-muted">
              / {diagnostics ? fmtBytes(diagnostics.runtime.memory.heapTotalBytes) : '—'} heap
            </span>
          </dd>
          <div className="mt-2 flex items-center gap-2">
            <Progress value={heapPct} className="h-1.5 flex-1" />
            <span className="font-mono text-[10px] text-brand-text-muted">
              {diagnostics ? `lag ${diagnostics.runtime.eventLoopLagMs}ms` : ''}
            </span>
          </div>
        </div>
      </dl>

      {/* Live Service Mesh Health & Environment Drawer */}
      <Panel
        title="Service Mesh & Runtime Probes"
        intro="Real-time health and latency probes across MySQL and internal AI microservices."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={devMode ? 'default' : 'outline'}
              size="sm"
              className={`h-7 px-2.5 text-xs ${devMode ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400' : ''}`}
              onClick={toggleDevMode}
              disabled={savingDevMode || devMode === null}
            >
              <Code2 className="h-3.5 w-3.5" />
              {savingDevMode ? 'Saving…' : devMode ? 'Dev Mode: ON' : 'Dev Mode: OFF'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => setShowEnv(v => !v)}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {showEnv ? 'Hide runtime info' : 'Runtime & Env'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => fetchDiagnostics(false)}
              disabled={probing}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
              Re-probe
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {(diagnostics?.services || []).map(svc => (
            <div
              key={svc.id}
              className="flex flex-col justify-between rounded-lg border border-brand-border bg-brand-surface/50 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold text-brand-text">
                  <span className={`h-2 w-2 rounded-full ${serviceDotClass(svc.status)}`} />
                  <span className="truncate">{svc.name}</span>
                </span>
                {svc.latencyMs !== null && (
                  <span className="font-mono text-[11px] tabular-nums text-brand-text-muted">
                    {svc.latencyMs}ms
                  </span>
                )}
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-brand-text-muted">
                <span className="truncate font-mono">{svc.detail || svc.status}</span>
                <Badge
                  variant="secondary"
                  className={`flex-shrink-0 text-[10px] capitalize ${
                    svc.status === 'healthy'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : svc.status === 'degraded'
                      ? 'bg-amber-500/15 text-amber-400'
                      : svc.status === 'offline'
                      ? 'bg-red-500/15 text-red-400'
                      : 'bg-zinc-500/15 text-zinc-400'
                  }`}
                >
                  {svc.status}
                </Badge>
              </div>
            </div>
          ))}
        </div>

        {showEnv && diagnostics && (
          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-brand-border pt-4 text-xs md:grid-cols-2">
            <div className="rounded-lg border border-brand-border bg-brand-surface/40 p-3">
              <p className="mb-2 flex items-center gap-1.5 font-semibold text-brand-text">
                <Server className="h-3.5 w-3.5 text-brand-text-muted" />
                Process &amp; Host Runtime
              </p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-[11px]">
                <dt className="text-brand-text-muted">Node.js</dt>
                <dd className="text-right text-brand-text">{diagnostics.runtime.nodeVersion}</dd>
                <dt className="text-brand-text-muted">Platform / PID</dt>
                <dd className="text-right text-brand-text">{diagnostics.runtime.platform} · #{diagnostics.runtime.pid}</dd>
                <dt className="text-brand-text-muted">RSS Memory</dt>
                <dd className="text-right text-brand-text">{fmtBytes(diagnostics.runtime.memory.rssBytes)}</dd>
                <dt className="text-brand-text-muted">CPU Load (1/5/15m)</dt>
                <dd className="text-right text-brand-text">{diagnostics.runtime.loadAvg.join(' / ')} ({diagnostics.runtime.cpuCount} cores)</dd>
                <dt className="text-brand-text-muted">Started At</dt>
                <dd className="text-right text-brand-text">{new Date(diagnostics.runtime.startedAt).toLocaleString()}</dd>
              </dl>
            </div>

            <div className="rounded-lg border border-brand-border bg-brand-surface/40 p-3">
              <p className="mb-2 flex items-center gap-1.5 font-semibold text-brand-text">
                <Database className="h-3.5 w-3.5 text-brand-text-muted" />
                Sanitized Configuration
              </p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-[11px]">
                <dt className="text-brand-text-muted">Environment</dt>
                <dd className="text-right text-brand-text">{diagnostics.environment.nodeEnv}{diagnostics.environment.demoMode ? ' (DEMO)' : ''}</dd>
                <dt className="text-brand-text-muted">Signup Mode</dt>
                <dd className="text-right text-brand-text">{diagnostics.environment.signupMode}</dd>
                <dt className="text-brand-text-muted">AI Models</dt>
                <dd className="truncate text-right text-brand-text">{diagnostics.environment.claudeModelMain}</dd>
                <dt className="text-brand-text-muted">Daily AI Budget</dt>
                <dd className="text-right text-brand-text">
                  ${diagnostics.environment.aiDailyLimitPerUserUsd}/user · ${diagnostics.environment.aiDailyLimitTotalUsd}/total
                </dd>
                <dt className="text-brand-text-muted">Secrets Status</dt>
                <dd className="text-right text-emerald-400">
                  JWT {diagnostics.environment.jwtConfigured ? '✓' : '✗'} · EnvKey {diagnostics.environment.envApiKeySet ? '✓' : 'DB'}
                </dd>
              </dl>
            </div>
          </div>
        )}
      </Panel>

      {/* Main Live Log Console */}
      <Panel
        title="Live Debug Log Console"
        intro="Real-time structured stream of API requests, console output, errors, and system telemetry. Sensitive tokens and keys are automatically redacted."
        action={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant={isLive ? 'default' : 'outline'}
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={toggleLive}
            >
              {isLive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isLive ? 'Live' : queuedCount > 0 ? `Resume (+${queuedCount})` : 'Paused'}
            </Button>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  disabled={emitting}
                  onClick={() => handleEmitTest('info')}
                >
                  <Zap className="h-3.5 w-3.5" />
                  Test Info
                </Button>
              </TooltipTrigger>
              <TooltipContent>Emit a synthetic INFO log event to verify live streaming</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs text-red-400 hover:text-red-300"
                  disabled={emitting}
                  onClick={() => handleEmitTest('error')}
                >
                  <Bug className="h-3.5 w-3.5" />
                  Test Error
                </Button>
              </TooltipTrigger>
              <TooltipContent>Emit a synthetic ERROR event with stack trace</TooltipContent>
            </Tooltip>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => exportLogs('json')}
              disabled={filteredLogs.length === 0}
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => exportLogs('log')}
              disabled={filteredLogs.length === 0}
            >
              <Download className="h-3.5 w-3.5" />
              .log
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs text-brand-bad hover:text-brand-bad"
              onClick={handleClearLogs}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </Button>
          </div>
        }
      >
        {/* Filter & Search Toolbar */}
        <div className="mb-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <InputGroup className="h-8 min-w-[220px] flex-1">
              <InputGroupAddon>
                <Search className="h-3.5 w-3.5" />
              </InputGroupAddon>
              <InputGroupInput
                ref={searchInputRef}
                type="search"
                className="font-mono text-xs"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search message, path, req-id, user, IP, stack… (press /)"
              />
            </InputGroup>

            {/* Quick toggles */}
            <Toggle
              pressed={hidePolls}
              onPressedChange={setHidePolls}
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs"
            >
              Hide polling
            </Toggle>
            <Toggle
              pressed={errorsOnly}
              onPressedChange={setErrorsOnly}
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs data-[state=on]:border-red-500/40 data-[state=on]:bg-red-500/15 data-[state=on]:text-red-400"
            >
              <AlertTriangle className="mr-1 h-3 w-3" />
              Issues only
            </Toggle>
            <Toggle
              pressed={slowOnly}
              onPressedChange={setSlowOnly}
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs data-[state=on]:border-amber-500/40 data-[state=on]:bg-amber-500/15 data-[state=on]:text-amber-400"
            >
              <Clock className="mr-1 h-3 w-3" />
              Slow (&ge;500ms)
            </Toggle>
          </div>

          {/* Level & Source Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ['all', `All (${counts?.total ?? logs.length})`],
                  ['error', `Error (${counts?.byLevel.error ?? 0})`],
                  ['warn', `Warn (${counts?.byLevel.warn ?? 0})`],
                  ['info', `Info (${counts?.byLevel.info ?? 0})`],
                  ['debug', `Debug (${counts?.byLevel.debug ?? 0})`],
                ] as const
              ).map(([lvl, label]) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevelFilter(lvl)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                    levelFilter === lvl
                      ? 'border-brand-gold/50 bg-brand-gold/15 text-brand-text'
                      : 'border-brand-border bg-transparent text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(['all', 'http', 'client', 'console', 'error', 'system', 'db', 'ai', 'service'] as const).map(src => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSourceFilter(src)}
                  className={`rounded-md px-2 py-0.5 font-mono text-[11px] uppercase transition ${
                    sourceFilter === src
                      ? 'bg-brand-text/15 font-semibold text-brand-text'
                      : 'text-brand-text-muted hover:bg-brand-text/5 hover:text-brand-text'
                  }`}
                >
                  {src}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* High-Density Monospace Log Viewer */}
        <div className="overflow-hidden rounded-lg border border-brand-border bg-black/25">
          {/* Header Bar */}
          <div className="flex items-center justify-between border-b border-brand-border bg-brand-surface/60 px-3 py-1.5 font-mono text-[11px] text-brand-text-muted">
            <span className="flex items-center gap-2">
              <Terminal className="h-3.5 w-3.5" />
              Showing <strong className="text-brand-text">{filteredLogs.length}</strong> of {logs.length} loaded events
            </span>
            <span>Click any row to inspect payload &amp; stack trace</span>
          </div>

          <div className="max-h-[58vh] divide-y divide-brand-border/50 overflow-y-auto font-mono text-xs">
            {loading && logs.length === 0 ? (
              <div className="p-8 text-center text-sm text-brand-text-muted">Loading live debug stream…</div>
            ) : filteredLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-brand-text-muted">
                No log entries match your current filters.
              </div>
            ) : (
              filteredLogs.map(entry => {
                const expanded = expandedIds.has(entry.id);
                const borderAccent =
                  entry.level === 'error'
                    ? 'border-l-2 border-l-red-500 bg-red-500/[0.03]'
                    : entry.level === 'warn'
                    ? 'border-l-2 border-l-amber-500 bg-amber-500/[0.02]'
                    : 'border-l-2 border-l-transparent';

                return (
                  <div key={entry.id} className={borderAccent}>
                    <button
                      type="button"
                      onClick={() => toggleExpand(entry.id)}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition hover:bg-brand-text/[0.04]"
                    >
                      <span className="flex-shrink-0 text-brand-text-muted">
                        {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      </span>

                      <span className="w-[84px] flex-shrink-0 tabular-nums text-[11px] text-brand-text-muted">
                        {fmtTime(entry.ts)}
                      </span>

                      <span
                        className={`inline-flex w-[54px] flex-shrink-0 items-center justify-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${levelBadgeClass(entry.level)}`}
                      >
                        {entry.level}
                      </span>

                      <span className="w-[58px] flex-shrink-0 truncate rounded bg-brand-text/[0.06] px-1.5 py-0.5 text-center text-[10px] uppercase text-brand-text-muted">
                        {entry.source}
                      </span>

                      {entry.method && (
                        <span className={`w-[44px] flex-shrink-0 text-[11px] font-semibold ${methodClass(entry.method)}`}>
                          {entry.method}
                        </span>
                      )}

                      {typeof entry.status === 'number' && (
                        <span
                          className={`flex-shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${statusBadgeClass(entry.status)}`}
                        >
                          {entry.status}
                        </span>
                      )}

                      <span className="min-w-0 flex-1 truncate text-brand-text">
                        {entry.source === 'http' && entry.path ? entry.path : entry.message}
                      </span>

                      {typeof entry.durationMs === 'number' && (
                        <span
                          className={`flex-shrink-0 tabular-nums text-[11px] ${
                            entry.durationMs >= 2000
                              ? 'font-semibold text-red-400'
                              : entry.durationMs >= 500
                              ? 'font-semibold text-amber-400'
                              : 'text-brand-text-muted'
                          }`}
                        >
                          {entry.durationMs}ms
                        </span>
                      )}

                      {entry.userEmail && (
                        <span className="hidden max-w-[150px] flex-shrink-0 truncate text-[11px] text-brand-text-muted lg:inline">
                          {entry.userEmail}
                        </span>
                      )}
                    </button>

                    {/* Expanded Diagnostic Inspector */}
                    {expanded && (
                      <div className="space-y-3 border-t border-brand-border/50 bg-brand-surface/40 px-4 py-3 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-brand-text-muted">
                            <span>
                              <strong className="text-brand-text">Time:</strong> {new Date(entry.ts).toISOString()}
                            </span>
                            <span>
                              <strong className="text-brand-text">ID:</strong> #{entry.id}
                            </span>
                            {entry.requestId && (
                              <span>
                                <strong className="text-brand-text">Req:</strong> {entry.requestId}
                              </span>
                            )}
                            {entry.ip && (
                              <span>
                                <strong className="text-brand-text">IP:</strong> {entry.ip}
                              </span>
                            )}
                            {entry.userEmail && (
                              <span>
                                <strong className="text-brand-text">User:</strong> {entry.userEmail}
                              </span>
                            )}
                            {entry.userId && (
                              <span>
                                <strong className="text-brand-text">UID:</strong> {entry.userId}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {entry.requestId && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-6 px-2 text-[11px]"
                                onClick={() => copyText(`req-${entry.id}`, entry.requestId!, 'Request ID copied.')}
                              >
                                {copiedId === `req-${entry.id}` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                Copy Req ID
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => copyText(`json-${entry.id}`, JSON.stringify(entry, null, 2), 'Log entry JSON copied.')}
                            >
                              {copiedId === `json-${entry.id}` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              Copy JSON
                            </Button>
                          </div>
                        </div>

                        <div className="rounded border border-brand-border/70 bg-black/25 p-2.5 text-brand-text">
                          <p className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-brand-text-muted">
                            <Info className="h-3 w-3" />
                            Full Message
                          </p>
                          <p className="whitespace-pre-wrap break-words">{entry.message}</p>
                        </div>

                        {entry.meta && Object.keys(entry.meta).length > 0 && (
                          <div className="rounded border border-brand-border/70 bg-black/25 p-2.5">
                            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-brand-text-muted">
                              Metadata
                            </p>
                            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all text-sky-300/90">
                              {JSON.stringify(entry.meta, null, 2)}
                            </pre>
                          </div>
                        )}

                        {entry.stack && (
                          <div className="rounded border border-red-500/30 bg-red-950/25 p-2.5">
                            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-red-400">
                              Stack Trace
                            </p>
                            <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-all text-red-300/90">
                              {entry.stack}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
};
