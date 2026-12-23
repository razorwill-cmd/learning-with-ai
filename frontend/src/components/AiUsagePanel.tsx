import React, { useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, KeyRound, Plus, RefreshCw, Wallet } from 'lucide-react';
import { SpendArea } from './AreaCharts';
import { Panel } from './Page';
import * as db from '../services/db';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/src/components/ui/table';
import { Progress } from '@/src/components/ui/progress';

const usd = (n: number) => `$${n.toFixed(2)}`;
const usdPrecise = (n: number) => (n > 0 && n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);

const formatShortTime = (ms: number) => {
  try {
    return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
};

interface Props {
  onBalanceChange?: (balance: db.AiCreditBalance | null) => void;
}

export const AiUsagePanel: React.FC<Props> = ({ onBalanceChange }) => {
  const [report, setReport] = useState<db.AiUsageReport | null>(null);
  const [error, setError] = useState('');
  const [editMode, setEditMode] = useState<'none' | 'set' | 'topup'>('none');
  const [amountInput, setAmountInput] = useState('');
  const [thresholdInput, setThresholdInput] = useState('1.00');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showAdminKeyForm, setShowAdminKeyForm] = useState(false);
  const [adminKeyInput, setAdminKeyInput] = useState('');
  const [refreshingBilling, setRefreshingBilling] = useState(false);

  const loadUsage = async (refreshBilling = false) => {
    try {
      const r = await db.getAiUsage(refreshBilling);
      setReport(r);
      onBalanceChange?.(r.balance ?? null);
      if (r.balance) setThresholdInput(r.balance.lowThreshold.toFixed(2));
      setError('');
    } catch {
      setError('Could not load AI usage.');
    }
  };

  useEffect(() => {
    let live = true;
    db.getAiUsage()
      .then(r => {
        if (!live) return;
        setReport(r);
        onBalanceChange?.(r.balance ?? null);
        if (r.balance) setThresholdInput(r.balance.lowThreshold.toFixed(2));
      })
      .catch(() => {
        if (live) setError('Could not load AI usage.');
      });
    return () => {
      live = false;
    };
  }, [onBalanceChange]);

  const openSet = () => {
    setNotice(null);
    setEditMode(m => (m === 'set' ? 'none' : 'set'));
    setAmountInput(report?.balance ? Math.max(0, report.balance.remainingBalance).toFixed(2) : '');
    setThresholdInput(report?.balance ? report.balance.lowThreshold.toFixed(2) : '1.00');
  };

  const openTopUp = () => {
    setNotice(null);
    setEditMode(m => (m === 'topup' ? 'none' : 'topup'));
    setAmountInput('');
  };

  const handleSaveBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res =
        editMode === 'topup'
          ? await db.topUpAiBalance(amountInput)
          : await db.setAiBalance(amountInput, thresholdInput);
      setReport(prev => (prev ? { ...prev, balance: res.balance } : prev));
      onBalanceChange?.(res.balance);
      setEditMode('none');
      setAmountInput('');
      setNotice({
        ok: true,
        text: editMode === 'topup' ? `Added credit. Remaining balance: ${usd(Math.max(0, res.balance.remainingBalance))}.` : `Balance synced to ${usd(Math.max(0, res.balance.remainingBalance))}.`,
      });
    } catch (err: any) {
      setNotice({ ok: false, text: err?.message || 'Could not update balance.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAdminKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await db.saveAnthropicAdminKey(adminKeyInput);
      setReport(prev => (prev ? { ...prev, anthropicBilling: res.anthropicBilling } : prev));
      setAdminKeyInput('');
      setShowAdminKeyForm(false);
      setNotice({ ok: true, text: 'Anthropic Admin key verified and connected.' });
    } catch (err: any) {
      setNotice({ ok: false, text: err?.message || 'Could not save Anthropic Admin key.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveAdminKey = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await db.removeAnthropicAdminKey();
      setReport(prev => (prev ? { ...prev, anthropicBilling: res.anthropicBilling } : prev));
      setNotice({ ok: true, text: 'Anthropic Admin key removed.' });
    } catch (err: any) {
      setNotice({ ok: false, text: err?.message || 'Could not remove Admin key.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshBilling = async () => {
    setRefreshingBilling(true);
    try {
      await loadUsage(true);
    } finally {
      setRefreshingBilling(false);
    }
  };

  if (error) return <Panel title="AI spending"><p className="text-sm text-brand-text-muted">{error}</p></Panel>;
  if (!report) return <Panel title="AI spending"><p className="text-sm text-brand-text-muted">Loading…</p></Panel>;

  const pct = Math.min(100, report.today.limit > 0 ? Math.round((report.today.cost / report.today.limit) * 100) : 0);
  const monthTotal = report.days.reduce((s, d) => s + d.cost, 0);
  const monthCalls = report.days.reduce((s, d) => s + d.calls, 0);
  const recent = report.days.slice(-14);
  const bal = report.balance;
  const billing = report.anthropicBilling;
  const remainingShown = bal ? Math.max(0, bal.remainingBalance) : 0;
  const remainingPct =
    bal && bal.startingBalance > 0 ? Math.min(100, Math.max(0, Math.round((remainingShown / bal.startingBalance) * 100))) : 0;

  return (
    <Panel title="AI spending" intro={`Today: ${usd(report.today.cost)} of ${usd(report.today.limit)} daily limit (${report.today.calls} calls) · Last 30 days: ${usd(monthTotal)} (${monthCalls} calls)`}>
      {/* Anthropic Credit Balance Tracker */}
      <div className="mb-5 rounded-xl border border-brand-border bg-brand-surface-light/40 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
                <Wallet className="size-3.5 text-brand-gold-text" aria-hidden="true" />
                Anthropic API balance
              </span>
              {bal?.isDepleted && (
                <Badge variant="secondary" className="bg-brand-bad/15 text-[11px] font-semibold text-brand-bad">
                  Out of credit
                </Badge>
              )}
              {bal?.isLow && (
                <Badge variant="secondary" className="bg-brand-amber/15 text-[11px] font-semibold text-brand-amber">
                  Low balance
                </Badge>
              )}
            </div>

            {bal ? (
              <>
                <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                  <span
                    className={`text-2xl font-semibold tabular-nums ${
                      bal.isDepleted ? 'text-brand-bad' : bal.isLow ? 'text-brand-amber' : 'text-brand-text'
                    }`}
                  >
                    {usd(remainingShown)}
                  </span>
                  <span className="text-xs text-brand-text-muted">
                    remaining · −{usdPrecise(bal.spentSinceReset)} across {bal.callsSinceReset} {bal.callsSinceReset === 1 ? 'call' : 'calls'} since {formatShortTime(bal.resetAt)}
                  </span>
                </div>
                {bal.remainingBalance < -0.005 && (
                  <p className="mt-1 text-xs text-brand-bad">
                    Estimated spend exceeded your synced balance by {usd(Math.abs(bal.remainingBalance))}. Check Anthropic Billing to resync.
                  </p>
                )}
              </>
            ) : (
              <p className="mt-1 text-sm text-brand-text-muted">
                Not tracked yet. Enter your current Anthropic Console balance and the app will deduct each API call live.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" size="sm" variant="outline" className="h-8 px-2.5 text-xs" onClick={openSet}>
              {bal ? 'Sync balance' : 'Set balance'}
            </Button>
            {bal && (
              <Button type="button" size="sm" variant="outline" className="h-8 gap-1 px-2.5 text-xs" onClick={openTopUp}>
                <Plus className="size-3.5" aria-hidden="true" />
                Top up
              </Button>
            )}
            <Button asChild size="sm" variant="ghost" className="h-8 gap-1 px-2.5 text-xs text-brand-gold-text">
              <a href="https://console.anthropic.com/settings/billing" target="_blank" rel="noopener noreferrer">
                Anthropic Billing
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </Button>
          </div>
        </div>

        {bal?.outOfCreditAt && (
          <div role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-brand-bad/40 bg-brand-bad/10 px-3 py-2 text-xs text-brand-bad">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Anthropic reported your credit balance was too low ({formatShortTime(bal.outOfCreditAt)}). Add credits in Anthropic Billing, then click <strong>Sync balance</strong> or <strong>Top up</strong>.
            </span>
          </div>
        )}

        {bal && bal.startingBalance > 0 && (
          <div className="mt-3">
            <Progress
              value={remainingPct}
              aria-label="Remaining Anthropic API balance"
              className="h-1.5"
              indicatorClassName={bal.isDepleted ? 'bg-brand-bad' : bal.isLow ? 'bg-brand-amber' : undefined}
            />
            <p className="mt-1.5 text-[11px] text-brand-text-muted">
              Synced from {usd(bal.startingBalance)} · Low alert at {usd(bal.lowThreshold)} · Auto-deducted from live token usage (Anthropic does not expose a balance API).
            </p>
          </div>
        )}

        {editMode !== 'none' && (
          <form onSubmit={handleSaveBalance} className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-brand-border bg-brand-surface p-3">
            <div className="min-w-[8rem] flex-1">
              <label htmlFor="ai-balance-amount" className="mb-1 block text-xs font-medium text-brand-text-muted">
                {editMode === 'topup' ? 'Credits added (USD)' : 'Current Anthropic balance (USD)'}
              </label>
              <Input
                id="ai-balance-amount"
                type="number"
                step="0.01"
                min={editMode === 'topup' ? '0.01' : '0'}
                required
                placeholder={editMode === 'topup' ? '5.00' : '4.24'}
                value={amountInput}
                onChange={e => setAmountInput(e.target.value)}
                className="h-8 font-mono text-xs"
              />
            </div>
            {editMode === 'set' && (
              <div className="w-32">
                <label htmlFor="ai-balance-threshold" className="mb-1 block text-xs font-medium text-brand-text-muted">
                  Low alert (USD)
                </label>
                <Input
                  id="ai-balance-threshold"
                  type="number"
                  step="0.25"
                  min="0"
                  value={thresholdInput}
                  onChange={e => setThresholdInput(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
            )}
            {editMode === 'topup' && (
              <div className="flex items-center gap-1">
                {['5.00', '10.00', '25.00'].map(preset => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 px-2 text-xs tabular-nums"
                    onClick={() => setAmountInput(preset)}
                  >
                    +${preset.replace('.00', '')}
                  </Button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <Button type="submit" size="sm" className="h-8 px-3 text-xs" disabled={busy || !amountInput.trim()}>
                {busy ? 'Saving…' : editMode === 'topup' ? 'Add credits' : 'Save'}
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 px-2.5 text-xs" onClick={() => setEditMode('none')}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {/* Optional Official Anthropic Cost Report (Organization Admin Key) */}
        <div className="mt-3 border-t border-brand-border/70 pt-2.5">
          {billing?.configured ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-medium text-brand-text">Anthropic Cost Report</span>{' '}
                <span className="text-brand-text-muted">(key …{billing.last4})</span>
                {billing.error ? (
                  <p className="mt-0.5 text-brand-bad">{billing.error}</p>
                ) : (
                  <p className="mt-0.5 text-brand-text-muted tabular-nums">
                    Billed today: <strong className="text-brand-text">{usd(billing.todayUsd ?? 0)}</strong> · Month to date:{' '}
                    <strong className="text-brand-text">{usd(billing.monthUsd ?? 0)}</strong>
                    {billing.fetchedAt ? ` · Updated ${formatShortTime(billing.fetchedAt)}` : ''}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 gap-1 px-2 text-xs"
                  onClick={handleRefreshBilling}
                  disabled={refreshingBilling}
                >
                  <RefreshCw className={`size-3 ${refreshingBilling ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Refresh
                </Button>
                {billing.source === 'admin' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs text-brand-text-muted hover:text-brand-bad"
                    onClick={handleRemoveAdminKey}
                    disabled={busy}
                  >
                    Disconnect
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setShowAdminKeyForm(v => !v);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-text-muted transition hover:text-brand-text"
              >
                <KeyRound className="size-3.5" aria-hidden="true" />
                {showAdminKeyForm ? 'Hide Anthropic Admin key setup' : 'Connect Anthropic Admin key for official billed spend (optional)'}
              </button>
              {showAdminKeyForm && (
                <form onSubmit={handleSaveAdminKey} className="mt-2.5 flex flex-wrap items-center gap-2">
                  <Input
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="sk-ant-admin…"
                    value={adminKeyInput}
                    onChange={e => setAdminKeyInput(e.target.value)}
                    className="h-8 min-w-0 flex-1 font-mono text-xs"
                  />
                  <Button type="submit" size="sm" className="h-8 px-3 text-xs" disabled={busy || !adminKeyInput.trim()}>
                    {busy ? 'Checking…' : 'Connect'}
                  </Button>
                  <p className="w-full text-[11px] text-brand-text-muted">
                    Requires an Anthropic Organization Admin key (starts with <code className="font-mono">sk-ant-admin</code>). Pulls official USD spend from Anthropic&apos;s Cost Report API.
                  </p>
                </form>
              )}
            </div>
          )}
        </div>

        {notice && (
          <p role="status" className={`mt-2 text-xs font-medium ${notice.ok ? 'text-brand-good' : 'text-brand-bad'}`}>
            {notice.text}
          </p>
        )}
      </div>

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
