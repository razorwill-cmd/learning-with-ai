import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Activity, Download, RefreshCw } from 'lucide-react';
import * as db from '../services/db';
import { messageOf } from '../lib/attempt';
import { Button } from './ui/button';
import { Dropdown } from './Dropdown';

const metrics = { active: 'Active accounts', lessons: 'Lessons completed', reviews: 'Review answers', calls: 'AI calls', cost: 'AI spend' };
type Metric = keyof typeof metrics;
const pretty = (n: number, metric: Metric) => metric === 'cost' ? '$' + n.toFixed(4) : n.toLocaleString();
const date = (value: string) => new Date(value + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

function download(rows: db.InsightDay[]) {
  const csv = ['Day,Active accounts,Lessons completed,Review answers,Correct reviews,AI calls,Estimated cost USD',
    ...rows.map(d => [d.day, d.active, d.lessons, d.reviews, d.correct, d.calls, d.cost.toFixed(6)].join(','))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'learning-activity-' + rows[0].day + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Trends({ data }: { data: db.AdminInsights }) {
  const [metric, setMetric] = useState<Metric>('active');
  const [selected, setSelected] = useState('');
  const rows = data.daily;
  const day = rows.find(d => d.day === selected) || rows[rows.length - 1];
  const peak = Math.max(...rows.map(d => d[metric]));
  const sum = (key: Metric | 'correct') => rows.reduce((acc, d) => acc + d[key], 0);
  const reviews = sum('reviews');
  const metricsList = [
    ['Active accounts', data.active], ['Lessons completed', sum('lessons')],
    ['Review accuracy', reviews ? Math.round(100 * sum('correct') / reviews) + '%' : 'No answers'],
    ['AI calls', sum('calls')], ['Estimated spend', pretty(sum('cost'), 'cost')],
  ];
  return <section className="card min-w-0 space-y-5 p-4 sm:p-6" aria-label="Learning trends">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold">Learning trends</h2>
        <p className="text-xs text-brand-text-muted">{date(rows[0].day)} – {date(rows[rows.length - 1].day)} · {reviews} review answers</p>
      </div>
      <Button size="sm" variant="outline" onClick={() => download(rows)}><Download />Export CSV</Button>
    </div>
    <dl className="grid grid-cols-2 gap-2 lg:grid-cols-5">
      {metricsList.map(([label, value]) => <div className="rounded-xl bg-primary/5 p-3" key={label}>
        <dt className="text-xs text-brand-text-muted">{label}</dt>
        <dd className="mt-1 break-words text-lg font-semibold tabular-nums">{value}</dd>
      </div>)}
    </dl>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Dropdown aria-label="Chart metric" value={metric} onChange={e => setMetric(e.target.value as Metric)}>
        {Object.entries(metrics).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </Dropdown>
      <p aria-live="polite" className="text-sm font-medium tabular-nums">{date(day.day)} · {pretty(day[metric], metric)}</p>
    </div>
    <div>
      <div className="flex h-36 items-end gap-px border-b border-brand-border sm:gap-1" role="group" aria-label="Daily values">
        {rows.map(d => {
          const label = date(d.day) + ' · ' + pretty(d[metric], metric);
          return <button key={d.day} type="button" className="flex h-full min-w-0 flex-1 items-end justify-center rounded-t-md hover:bg-primary/10"
            title={label} aria-label={label} aria-pressed={d.day === day.day} onClick={() => setSelected(d.day)} onFocus={() => setSelected(d.day)}>
            <span className={`w-full max-w-14 rounded-t-sm ${d[metric] ? d.day === day.day ? 'bg-primary' : 'bg-primary/50' : 'bg-brand-border'}`}
              style={{ height: d[metric] && peak ? Math.max(3, 100 * d[metric] / peak) + '%' : '2px' }} />
          </button>;
        })}
      </div>
      <div className="mt-2 flex justify-between gap-2 text-xs text-brand-text-muted">
        <span>{date(rows[0].day)}</span><span>{peak ? 'Peak ' + pretty(peak, metric) : 'No activity yet'}</span><span>{date(rows[rows.length - 1].day)}</span>
      </div>
    </div>
    <p className="text-xs leading-relaxed text-brand-text-muted">Select a bar to inspect a day. Activity uses each account’s recorded date. Lesson and review events use UTC. AI usage follows the billing day.</p>
  </section>;
}

function Health({ data }: { data: db.DebugDiagnostics }) {
  const { runtime, metrics: traffic } = data;
  return <section className="card min-w-0 space-y-4 p-4 sm:p-6" aria-label="Service checks">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Activity className="size-5 text-brand-gold-text" />Service checks</h2>
      <span className="text-xs text-brand-text-muted">Checked {new Date(data.timestamp).toLocaleTimeString()}</span>
    </div>
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {data.services.map(service => <div key={service.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-border p-3 text-sm">
        <span>{service.name}</span>
        <span className={service.status === 'healthy' ? 'text-brand-good' : service.status === 'unconfigured' ? 'text-brand-text-muted' : 'text-brand-bad'}>
          {service.status}{service.latencyMs != null ? ' · ' + service.latencyMs + ' ms' : ''}
        </span>
      </div>)}
    </div>
    <p className="text-sm leading-relaxed text-brand-text-muted">Backend uptime {Math.floor(runtime.uptimeSeconds / 60)} min · Memory {Math.round(runtime.memory.rssBytes / 1048576)} MB · Event loop delay {runtime.eventLoopLagMs} ms · Request latency (p95) {traffic.latencyMs.p95} ms · Server errors {traffic.status.s5xx}</p>
    {data.services.some(s => s.status === 'offline' || s.status === 'degraded') &&
      <p className="rounded-lg bg-primary/5 p-3 text-sm">Check affected services in Debug &amp; Logs. Optional services can appear offline when disabled.</p>}
  </section>;
}

export function AdminInsights() {
  const [days, setDays] = useState(7);
  const [version, refresh] = useState(0);
  const [data, setData] = useState<db.AdminInsights>();
  const [health, setHealth] = useState<db.DebugDiagnostics>();
  const [error, setError] = useState('');
  const [healthError, setHealthError] = useState('');
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let live = true, pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      setBusy(true);
      const [stats, diagnostic] = await Promise.allSettled([db.getAdminInsights(days), db.getAdminDebugDiagnostics()]);
      if (!live) return;
      if (stats.status === 'fulfilled') { setData(stats.value); setError(''); }
      else setError(messageOf(stats.reason, 'Activity data unavailable.'));
      if (diagnostic.status === 'fulfilled') { setHealth(diagnostic.value); setHealthError(''); }
      else setHealthError(messageOf(diagnostic.reason, 'Service checks unavailable.'));
      pending = false; setBusy(false);
    };
    void load();
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 60000);
    return () => { live = false; clearInterval(timer); };
  }, [days, version]);
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm text-brand-text-muted" role="status">{busy ? 'Checking activity and services…' : 'Refreshes every minute while visible'}</span>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link to="/admin?tab=cohorts">Cohort analytics</Link></Button>
        <Dropdown aria-label="Reporting period" value={String(days)} onChange={e => { setData(undefined); setDays(Number(e.target.value)); }}>
          <option value="7">Last 7 days</option><option value="30">Last 30 days</option>
        </Dropdown>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => refresh(v => v + 1)}><RefreshCw />Refresh insights</Button>
      </div>
    </div>
    {(error || healthError) && <p role="alert" className="card p-3 text-sm">{[error, healthError].filter(Boolean).join(' ')} Any previously loaded results may be out of date.</p>}
    {data && <>
      <Trends data={data} />
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <p>AI jobs · {data.running} running now · {data.done} completed and {data.failed} failed in the past 24 hours</p>
        <span>{data.weak} unresolved weak spots</span>
      </div>
    </>}
    {health && <Health data={health} />}
  </div>;
}
