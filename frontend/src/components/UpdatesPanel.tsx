import React, { useEffect, useState } from 'react';
import { Panel } from './Page';
import { notify } from './Toast';
import * as db from '../services/db';
import { useUpdateProgress } from '../hooks/useUpdateProgress';
import { UpdateDialog } from './UpdateDialog';
import { Button } from '@/src/components/ui/button';

export const UpdatesPanel: React.FC = () => {
  const [status, setStatus] = useState<db.UpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const update = useUpdateProgress();
  const last = update.progress;

  const check = async (refresh = false) => {
    setChecking(true);
    setError('');
    try {
      const s = await db.checkForUpdates(refresh);
      setStatus(s);
      if (refresh) {
        notify(s.updateAvailable ? `Update available (${s.latestCommit})!` : 'You are running the latest version.');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not check GitHub for updates.');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void check(false);
  }, []);

  const copyCommand = async () => {
    if (!status) return;
    try {
      await navigator.clipboard.writeText(status.updateCommand);
      notify('Update command copied to clipboard.');
    } catch {
      notify(status.updateCommand);
    }
  };

  const triggerUpdate = async () => {
    setApplying(true);
    try {
      const res = await update.start();
      if (!res.followed) notify(res.message, 'info');
    } catch (err: any) {
      notify(err?.message || 'Could not trigger host update.');
    } finally {
      setApplying(false);
    }
  };

  return (
    <Panel title="App updates" intro="Checks GitHub for newer commits and releases. Safely updates with automatic DB backup and rollback.">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          {error ? (
            <p className="text-sm text-brand-bad">{error}</p>
          ) : !status ? (
            <p className="text-sm text-brand-text-muted">Checking GitHub…</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span
                  className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${
                    status.updateAvailable ? 'bg-brand-gold animate-pulse' : 'bg-brand-good'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-semibold">
                  {status.updateAvailable
                    ? `Update available: ${status.currentCommit} → ${status.latestCommit}`
                    : status.currentCommit === 'unknown'
                      ? `Latest on GitHub: ${status.latestCommit}`
                      : `Up to date (${status.currentCommit})`}
                </span>
                {status.latestRelease && (
                  <a
                    href={status.releaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full border border-brand-border px-2 py-0.5 text-[11px] font-medium text-brand-text-muted hover:text-brand-text"
                  >
                    {status.latestRelease}
                  </a>
                )}
              </div>
              {status.latestMessage && (
                <p className="truncate text-xs text-brand-text-muted">
                  Latest commit: <span className="text-brand-text">{status.latestMessage}</span>
                  {status.latestDate && ` · ${new Date(status.latestDate).toLocaleDateString()}`}
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status && (
            <Button asChild variant="outline" className="px-3 py-1.5 text-xs"><a
              href={status.compareUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Changelog ↗
            </a></Button>
          )}
          <Button variant="outline" className="px-3 py-1.5 text-xs"
            type="button"
            disabled={checking}
            onClick={() => void check(true)}
          >
            {checking ? <span className="shimmer">Checking…</span> : 'Check for updates'}
          </Button>
          {update.running ? (
            <Button className="px-3.5 py-1.5 text-xs" type="button" onClick={() => update.setOpen(true)}>
              <span className="shimmer">Updating…</span> Show progress
            </Button>
          ) : status?.webhookConfigured && (
            <Button className="px-3.5 py-1.5 text-xs"
              type="button"
              disabled={applying}
              onClick={() => void triggerUpdate()}
            >
              {applying ? 'Updating…' : 'Update now'}
            </Button>
          )}
        </div>
      </div>

      {last && !update.running && (
        ['stopped', 'rolled_back', 'broken'].includes(last.state) || (last.state === 'succeeded' && Date.now() - last.finishedAt < 600_000)
      ) && (
        <p className="mt-3 flex flex-wrap items-center gap-x-2 text-xs">
          <span className={last.state === 'succeeded' ? 'text-brand-good' : 'text-brand-bad'}>
            {last.state === 'succeeded' ? last.message.split('. ')[0].replace(/\.$/, '') : 'The last update didn’t go through'}
            {` · ${new Date(last.finishedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}
          </span>
          <Button variant="link" className="h-auto p-0 text-xs" type="button" onClick={() => update.setOpen(true)}>Show details</Button>
        </p>
      )}

      <UpdateDialog open={update.open} onOpenChange={update.setOpen} progress={last} lostSince={update.lostSince} refreshing={update.refreshing} onRetry={() => void triggerUpdate()} />

      {status && (status.updateAvailable || !status.webhookConfigured) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-border bg-brand-surface-light/40 px-3.5 py-2.5 text-xs">
          <div className="min-w-0">
            <span className="text-brand-text-muted">Safe zero-downtime update command (auto-backups &amp; rehearses migrations):</span>
            <code className="mt-1 block truncate font-mono text-brand-text">{status.updateCommand}</code>
          </div>
          <Button variant="outline" className="flex-shrink-0 px-3 py-1 text-xs" type="button" onClick={copyCommand}>
            Copy
          </Button>
        </div>
      )}
    </Panel>
  );
};
