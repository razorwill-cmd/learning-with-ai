import React, { useEffect, useState } from 'react';
import { Panel } from './Page';
import * as db from '../services/db';

const usd = (n: number) => `$${n.toFixed(2)}`;

export const AiUsagePanel: React.FC = () => {
  const [report, setReport] = useState<db.AiUsageReport | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    db.getAiUsage().then(r => { if (live) setReport(r); }).catch(() => { if (live) setError('Could not load AI usage.'); });
    return () => { live = false; };
  }, []);

  if (error) return <Panel title="AI spending"><p className="text-sm text-brand-text-muted">{error}</p></Panel>;
  if (!report) return <Panel title="AI spending"><p className="text-sm text-brand-text-muted">Loading…</p></Panel>;

  const pct = Math.min(100, report.today.limit > 0 ? Math.round((report.today.cost / report.today.limit) * 100) : 0);
  const monthTotal = report.days.reduce((s, d) => s + d.cost, 0);
  const monthCalls = report.days.reduce((s, d) => s + d.calls, 0);
  const recent = report.days.slice(-14);
  const maxDay = Math.max(0.01, ...recent.map(d => d.cost));

  return (
    <Panel title="AI spending" intro={`Today: ${usd(report.today.cost)} of ${usd(report.today.limit)} daily limit (${report.today.calls} calls) · Last 30 days: ${usd(monthTotal)} (${monthCalls} calls)`}>
      <div className="mb-4">
        <div className="h-2 w-full overflow-hidden rounded-full bg-brand-well">
          <div className="h-full rounded-full bg-brand-gold transition-all" style={{ width: `${Math.max(pct, report.today.cost > 0 ? 2 : 0)}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-brand-text-muted">Per-user daily limit: {usd(report.today.perUserLimit)} · App daily limit: {usd(report.today.limit)}</p>
      </div>

      {recent.length > 0 && (
        <div className="mb-5">
          <p className="mb-2 text-xs text-brand-text-muted">Recent daily spend</p>
          <div className="flex h-20 items-end gap-1.5 rounded-lg bg-brand-well/60 p-2">
            {recent.map(d => (
              <div key={d.day} className="group relative flex flex-1 flex-col items-center justify-end h-full" title={`${d.day}: ${usd(d.cost)} (${d.calls} calls)`}>
                <div className="w-full rounded-t bg-brand-gold/80 transition-opacity group-hover:bg-brand-gold" style={{ height: `${Math.max(8, Math.round((d.cost / maxDay) * 100))}%` }} />
              </div>
            ))}
          </div>
        </div>
      )}

      {report.users.length > 0 && (
        <div className="max-h-56 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-brand-text-muted">
              <tr>
                <th className="px-2 py-1.5 font-normal">User</th>
                <th className="px-2 py-1.5 text-right font-normal">Today</th>
                <th className="px-2 py-1.5 text-right font-normal">30 days</th>
                <th className="px-2 py-1.5 text-right font-normal">Calls</th>
              </tr>
            </thead>
            <tbody>
              {report.users.map(u => (
                <tr key={u.userId} className="border-t border-brand-border">
                  <td className="px-2 py-2">{u.name}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-brand-text-muted">{usd(u.todayCost)}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-brand-text-muted">{usd(u.monthCost)}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-brand-text-muted">{u.calls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
};
