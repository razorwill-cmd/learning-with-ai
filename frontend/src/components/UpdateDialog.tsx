import React, { useEffect, useRef, useState } from 'react';
import { Check, Circle, X } from 'lucide-react';
import type { UpdateProgress } from '../services/db';
import { updateHelp, type UpdateHelp } from '../lib/updateHelp';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/src/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/src/components/ui/dialog';
import { Spinner } from '@/src/components/ui/spinner';

// What the person sees, and the steps of scripts/update.sh each one covers (0 is the download before it).
const STEPS = [
  { label: 'Downloading the new version', upTo: 0 },
  { label: 'Checking the app and Docker', upTo: 1 },
  { label: 'Backing up your data', upTo: 3 },
  { label: 'Building the new version', upTo: 4 },
  { label: 'Testing database changes on a copy', upTo: 5 },
  { label: 'Restarting the app', upTo: 6 },
  { label: 'Checking that it works', upTo: 7 },
];
const stageOf = (step: number) => STEPS.findIndex(s => step <= s.upTo);

const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const HEADINGS: Record<UpdateProgress['state'], { title: string; text: string }> = {
  running: { title: 'Updating the app', text: 'This usually takes a few minutes. You can hide this window; the update carries on.' },
  succeeded: { title: 'Update finished', text: '' },
  stopped: { title: 'The update stopped', text: 'The app wasn’t changed. It still runs the version it had.' },
  rolled_back: { title: 'The update didn’t work', text: 'The app was switched back to the version it had.' },
  broken: { title: 'The update failed', text: '' },
  idle: { title: 'Lost track of the update', text: 'The updater on the server was restarted, so the result isn’t known. Check for updates to see which version runs.' },
};

const Fix: React.FC<{ help: UpdateHelp }> = ({ help }) => {
  const copy = async (command: string) => {
    try {
      await navigator.clipboard.writeText(command);
      notify('Copied. Run it in a terminal on the server.', 'info');
    } catch {
      notify('Copying isn’t allowed here. Select the command and copy it yourself.');
    }
  };
  return (
    <section aria-label="How to fix it" className="min-w-0 rounded-lg border border-brand-border bg-brand-surface-light/40 p-4 text-sm">
      <h3 className="font-semibold">How to fix it</h3>
      <p className="mt-1 break-words text-brand-text-muted">{help.why}</p>
      <ol className="mt-3 list-decimal space-y-3 pl-5">
        {help.steps.map(({ text, command }) => (
          <li key={text}>
            {text}
            {command && (
              <div className="mt-1.5 flex items-center gap-2 rounded-md border border-brand-border bg-brand-well py-1 pl-2.5 pr-1">
                <code className="min-w-0 flex-1 break-all font-mono text-xs">{command}</code>
                <Button variant="ghost" size="xs" type="button" aria-label={`Copy: ${command}`} onClick={() => void copy(command)}>Copy</Button>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  progress: UpdateProgress | null; // null until the updater first answers
  lostSince: number | null;        // since when the app hasn't answered, as while it restarts
  refreshing: boolean;
  onRetry: () => void;
}

export const UpdateDialog: React.FC<Props> = ({ open, onOpenChange, progress, lostSince, refreshing, onRetry }) => {
  const state = progress?.state ?? 'running';
  const running = state === 'running';
  const [time, setTime] = useState(Date.now());
  const log = useRef<HTMLPreElement>(null);
  const [showLog, setShowLog] = useState(false);

  useEffect(() => {
    if (!open || !running) return;
    const timer = setInterval(() => setTime(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open, running]);

  // Keeps the newest line of the log in view.
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [progress?.lines, showLog]);

  const stage = stageOf(progress?.step ?? 0);
  const startOf = (index: number) => progress?.steps.find(s => stageOf(s.step) === index)?.startedAt;
  const took = (index: number) => {
    const from = startOf(index);
    if (!progress || from === undefined) return '';
    const next = progress.steps.find(s => stageOf(s.step) > index)?.startedAt;
    return clock((next ?? (progress.finishedAt || time)) - from);
  };

  const upToDate = state === 'succeeded' && !progress?.updated; // it was already the newest: no steps to show
  const heading = upToDate ? { title: 'Already up to date', text: 'The app runs the newest version. There was nothing to do.' } : HEADINGS[state];
  const failed = state === 'stopped' || state === 'rolled_back' || state === 'broken';
  const help = failed && progress ? updateHelp(progress) : null;
  const detail = lostSince
    ? time - lostSince > 300_000
      ? 'The app hasn’t answered for over 5 minutes. Check it on the server.'
      : 'The app is restarting. This page reconnects on its own.'
    : progress?.step === 4 || progress?.step === 6 ? progress?.lines.filter(l => !/^\d\. /.test(l)).slice(-1)[0] : '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="bg-black/40 backdrop-blur-md"
        className="max-h-[90dvh] overflow-y-auto"
        onInteractOutside={e => { if (running) e.preventDefault(); }}
      >
        <DialogHeader>
          <DialogTitle>{heading.title}</DialogTitle>
          <DialogDescription>
            {refreshing ? `${progress?.message.split('. ')[0]}. Refreshing the page…` : heading.text || progress?.message}
          </DialogDescription>
        </DialogHeader>

        {state !== 'idle' && !upToDate && (
          <ol className="space-y-3">
            {STEPS.map((step, i) => {
              const done = i < stage || state === 'succeeded';
              const current = i === stage && !done;
              return (
                <li key={step.label} className="flex items-start gap-3 text-sm" aria-current={current ? 'step' : undefined}>
                  <span className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center" aria-hidden="true">
                    {done ? <Check className="h-4 w-4 text-brand-good" />
                      : current && running ? <Spinner className="h-4 w-4" />
                      : current ? <X className="h-4 w-4 text-brand-bad" />
                      : <Circle className="h-3 w-3 text-brand-text-muted" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className={current ? 'font-medium' : done ? '' : 'text-brand-text-muted'}>{step.label}</span>
                    <span className="sr-only">{done ? ' (done)' : current ? (running ? ' (in progress)' : ' (failed)') : ''}</span>
                    {current && running && detail && <p className="mt-0.5 break-words text-xs text-brand-text-muted">{detail}</p>}
                    {current && !running && progress?.message && <p className="mt-0.5 break-words text-xs text-brand-bad">{progress.message}</p>}
                  </div>
                  {(done || current) && <span className="text-xs tabular-nums text-brand-text-muted">{took(i)}</span>}
                </li>
              );
            })}
          </ol>
        )}
        <p className="sr-only" role="status">{running ? (lostSince ? detail : STEPS[stage]?.label) : `${heading.title}. ${progress?.message ?? ''}`}</p>

        {help && <Fix help={help} />}

        {!!progress?.lines.length && (
          <Collapsible open={showLog} onOpenChange={setShowLog} className="min-w-0">
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="-ml-3">{showLog ? 'Hide details' : 'Show details'}</Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <pre ref={log} tabIndex={0} aria-label="Update log" className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-brand-border bg-brand-well p-3 font-mono text-xs">
                {progress.lines.join('\n')}
              </pre>
            </CollapsibleContent>
          </Collapsible>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{running ? 'Hide' : 'Close'}</Button>
          {failed && <Button onClick={onRetry}>Try again</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
