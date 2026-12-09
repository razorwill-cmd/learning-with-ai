import React, { useEffect, useState } from 'react';
import { SpendArea } from './AreaCharts';
import { Panel } from './Page';
import * as db from '../services/db';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/src/components/ui/table';
import { Progress } from '@/src/components/ui/progress';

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

  return (
    <Panel title="AI spending" intro={`Today: ${usd(report.today.cost)} of ${usd(report.today.limit)} daily limit (${report.today.calls} calls) · Last 30 days: ${usd(monthTotal)} (${monthCalls} calls)`}>
      <div className="mb-4">
        <Progress value={Math.max(pct, report.today.cost > 0 ? 2 : 0)} className="h-2" />
        <p className="mt-1.5 text-xs text-brand-text-muted">Per-user daily limit: {usd(report.today.perUserLimit)} · App daily limit: {usd(report.today.limit)}</p>
      </div>

      {recent.length > 0 && (
        <div className="mb-5">
          <p className="mb-2 text-xs text-brand-text-muted">Recent daily spend</p>
          <SpendArea days={recent} usd={usd} />
        </div>
      )}

      {report.users.length > 0 && (
        <div className="max-h-56 overflow-auto">
          <Table>
            <TableHeader className="text-brand-text-muted">
              <TableRow>
                <TableHead className="font-normal">User</TableHead>
                <TableHead className="text-right font-normal">Today</TableHead>
                <TableHead className="text-right font-normal">30 days</TableHead>
                <TableHead className="text-right font-normal">Calls</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.users.map(u => (
                <TableRow key={u.userId}>
                  <TableCell>{u.name}</TableCell>
                  <TableCell className="text-right tabular-nums text-brand-text-muted">{usd(u.todayCost)}</TableCell>
                  <TableCell className="text-right tabular-nums text-brand-text-muted">{usd(u.monthCost)}</TableCell>
                  <TableCell className="text-right tabular-nums text-brand-text-muted">{u.calls}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Panel>
  );
};
