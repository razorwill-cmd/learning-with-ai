import { useCallback, useEffect, useRef, useState } from 'react';
import * as db from '../services/db';

const isTyping = () => {
  const el = document.activeElement;
  return el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

// Follows an update of the app from start to finish, through the restart in the middle, then loads the new version.
export const useUpdateProgress = () => {
  const [progress, setProgress] = useState<db.UpdateProgress | null>(null);
  const [watching, setWatching] = useState(false);
  const [lostSince, setLostSince] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(false);
  const isOpen = useRef(open);
  isOpen.current = open;

  // The server's times as this computer's, so a clock that is off doesn't show in the durations.
  const keep = (p: db.UpdateProgress) => {
    const off = Date.now() - p.now;
    setProgress({
      ...p,
      steps: p.steps.map(s => ({ ...s, startedAt: s.startedAt + off })),
      finishedAt: p.finishedAt && p.finishedAt + off,
    });
  };

  // An update may already be running (the page was reloaded, or another admin started it), or have just ended.
  useEffect(() => {
    let gone = false;
    db.getUpdateProgress().then(p => {
      if (gone || !p.supported) return;
      keep(p);
      if (p.state === 'running') { setWatching(true); setOpen(true); }
    }).catch(() => undefined);
    return () => { gone = true; };
  }, []);

  useEffect(() => {
    if (!watching) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      try {
        const p = await db.getUpdateProgress();
        if (gone) return;
        setLostSince(null);
        // The old version may answer once more without knowing how to report: that isn't an answer.
        if (p.supported) {
          keep(p);
          if (p.state !== 'running') {
            setWatching(false);
            if (p.state === 'succeeded' && p.updated) setRefreshing(true);
            return;
          }
        }
      } catch {
        if (gone) return;
        setLostSince(since => since ?? Date.now()); // restarting: keep asking
      }
      timer = setTimeout(look, 2000);
    };
    void look();
    return () => { gone = true; clearTimeout(timer); };
  }, [watching]);

  // Loads the new version after a moment to read the result. With the window hidden, waits while something is typed.
  useEffect(() => {
    if (!refreshing) return;
    const timer = setInterval(() => { if (isOpen.current || !isTyping()) window.location.reload(); }, 3000);
    return () => clearInterval(timer);
  }, [refreshing]);

  // Starts an update. `followed` is false when the updater can't report how far it is.
  const start = useCallback(async (): Promise<{ message: string; followed: boolean }> => {
    setProgress(null);
    setOpen(true);
    try {
      const { message } = await db.applyHostUpdate();
      const p = await db.getUpdateProgress().catch(() => null);
      if (p && !p.supported) { setOpen(false); return { message, followed: false }; }
      setWatching(true);
      return { message, followed: true };
    } catch (err: any) {
      // It didn't start: the window says why, and how to solve it.
      const now = Date.now();
      setProgress({
        supported: true, state: 'stopped', step: 0, steps: [{ step: 0, startedAt: now }], lines: [], updated: false,
        message: err?.message || 'The update could not be started.', problem: err?.problem, startedAt: now, finishedAt: now, now,
      });
      return { message: '', followed: true };
    }
  }, []);

  return { progress, running: watching, lostSince, refreshing, open, setOpen, start };
};
