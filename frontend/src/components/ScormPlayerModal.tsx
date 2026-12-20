import React, { useEffect, useRef, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Modal } from './Modal';
import * as db from '../services/db';
import { XIcon } from './icons/XIcon';
import { Button } from '@/src/components/ui/button';

interface ScormPlayerModalProps {
  pkg: db.ScormPackageSummary;
  onClose: () => void;
  onProgressUpdated?: () => void;
}

export const ScormPlayerModal: React.FC<ScormPlayerModalProps> = ({ pkg, onClose, onProgressUpdated }) => {
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [status, setStatus] = useState(pkg.myStatus || 'not attempted');
  const [score, setScore] = useState<number | null>(pkg.myScore);
  const [launchBust] = useState(() => Date.now());
  const cmiRef = useRef<Record<string, string>>({});
  const dirtyRef = useRef(false);
  const savingRef = useRef<Promise<boolean> | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle');
  const [exiting, setExiting] = useState(false);
  const [exitFailed, setExitFailed] = useState(false);
  const [saveError, setSaveError] = useState('');
  const onProgressUpdatedRef = useRef(onProgressUpdated);
  onProgressUpdatedRef.current = onProgressUpdated;

  // A SCORM commit is synchronous to the course, but persistence is async. Share one
  // writer across commits and Exit, draining changes made during each request in order.
  const flushCmi = React.useCallback((): Promise<boolean> => {
    if (savingRef.current) return savingRef.current;
    if (!dirtyRef.current) return Promise.resolve(true);
    const save = async () => {
      setSaveState('saving');
      try {
        while (dirtyRef.current) {
          dirtyRef.current = false;
          const res = await db.saveScormCmi(pkg.id, { ...cmiRef.current });
          if (!dirtyRef.current) {
            setStatus(res.status);
            setScore(res.scoreRaw);
          }
        }
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : '');
        dirtyRef.current = true;
        setSaveState('error');
        return false;
      } finally {
        savingRef.current = null;
      }
      setSaveState('saved');
      setExitFailed(false);
      onProgressUpdatedRef.current?.();
      return true;
    };
    savingRef.current = save();
    return savingRef.current;
  }, [pkg.id]);

  useEffect(() => {
    let alive = true;
    setLoadError('');
    const win = window as unknown as Record<string, any>;

    const setupRuntime = async () => {
      try {
        const initial = await db.getScormCmi(pkg.id);
        if (!alive) return;
        cmiRef.current = { ...initial.cmi };
        setStatus(initial.status);
        setScore(initial.scoreRaw);
      } catch (err: any) {
        if (!alive) return;
        setLoadError(err?.message || 'Could not load your saved SCORM progress. Close and reopen to avoid overwriting earlier work.');
        return;
      }

      const commit = () => {
        void flushCmi();
        return 'true';
      };
      const getValue = (key: string) => cmiRef.current[String(key)] ?? '';
      const setValue = (key: string, value: string) => {
        const k = String(key);
        const v = String(value ?? '');
        if (cmiRef.current[k] === v) return 'true';
        cmiRef.current[k] = v;
        dirtyRef.current = true;
        if (!savingRef.current) setSaveState(previous => previous === 'error' ? previous : 'dirty');
        if (k === 'cmi.core.score.raw' || k === 'cmi.score.raw' || k === 'cmi.score.scaled') {
          const n = Number(v);
          if (v.trim() && Number.isFinite(n)) {
            const factor = k === 'cmi.score.scaled' ? 100 : 1;
            setScore(Math.min(100, Math.max(0, Math.round(n * factor))));
          }
        }
        if (k === 'cmi.core.lesson_status') setStatus(v);
        if (k === 'cmi.completion_status' || k === 'cmi.success_status') {
          const success = cmiRef.current['cmi.success_status'];
          setStatus(success === 'passed' || success === 'failed' ? success : cmiRef.current['cmi.completion_status'] || 'incomplete');
        }
        return 'true';
      };

      win.API = {
        LMSInitialize: () => 'true',
        LMSFinish: commit,
        LMSGetValue: getValue,
        LMSSetValue: setValue,
        LMSCommit: commit,
        LMSGetLastError: () => '0',
        LMSGetErrorString: () => 'No error',
        LMSGetDiagnostic: () => '',
      };
      win.API_1484_11 = {
        Initialize: () => 'true',
        Terminate: commit,
        GetValue: getValue,
        SetValue: setValue,
        Commit: commit,
        GetLastError: () => '0',
        GetErrorString: () => 'No error',
        GetDiagnostic: () => '',
      };

      if (alive) setReady(true);
    };

    void setupRuntime();
    const timer = window.setInterval(() => void flushCmi(), 15_000);
    const onHidden = () => { if (document.hidden) void flushCmi(); };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current || savingRef.current) event.preventDefault();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('beforeunload', onUnload);

    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('beforeunload', onUnload);
      void flushCmi();
      delete win.API;
      delete win.API_1484_11;
    };
  }, [pkg.id, flushCmi]);

  const handleClose = async () => {
    setExiting(true);
    if (!await flushCmi()) {
      setExiting(false);
      setExitFailed(true);
      return;
    }
    onClose();
  };

  return (
    <Modal label={pkg.title} onClose={handleClose} className="flex h-[calc(100dvh-1rem)] max-h-none w-[calc(100vw-1rem)] max-w-none flex-col overflow-hidden sm:h-[calc(100dvh-2rem)] sm:w-[calc(100vw-2rem)]" outside={false} escape={false}>
        <header className="glass-bar flex flex-wrap items-center justify-between gap-2 border-b border-brand-border bg-brand-surface px-4 py-3 text-xs">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <Badge variant="secondary" className="bg-brand-gold/15 px-2.5 text-[10px] font-bold uppercase tracking-wider text-brand-gold-text">
              SCORM {pkg.version}
            </Badge>
            <h2 className="min-w-0 max-w-full truncate text-sm font-semibold text-brand-text">{pkg.title}</h2>
            <Badge variant="secondary"
              className={`text-[11px] font-semibold capitalize ${ status === 'passed' || status === 'completed' ? 'bg-brand-good/15 text-brand-good' : status === 'failed' ? 'bg-brand-bad/15 text-brand-bad' : 'bg-brand-well text-brand-text-muted' }`}
            >
              {status}
            </Badge>
            {score !== null && (
              <Badge variant="outline" className="border-brand-border bg-brand-well font-semibold tabular-nums text-brand-text">
                Score: {score}%
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span role="status" className="text-brand-text-muted">
              {{ idle: '', dirty: 'Unsaved changes', saving: 'Saving…', saved: 'Saved', error: '' }[saveState]}
            </span>
            <Button variant="outline" size="sm" type="button" disabled={!ready || exiting || saveState === 'saving' || saveState === 'saved' || saveState === 'idle'} onClick={() => void flushCmi()}>
              {saveState === 'error' ? 'Retry save' : 'Save progress'}
            </Button>
            <Button size="sm" type="button" disabled={exiting} onClick={() => void handleClose()}>
              Exit &amp; Save
            </Button>
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" type="button" disabled={exiting} onClick={() => void handleClose()} aria-label="Close SCORM player">
              <XIcon className="h-5 w-5" />
            </Button>
          </div>
        </header>
        {saveState === 'error' && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 bg-brand-bad/10 px-4 py-2 text-sm text-brand-bad">
            <span>Progress could not be saved. {saveError} Keep this window open and retry.</span>
            {exitFailed && (
              <Button variant="destructive" size="sm" type="button" onClick={() => {
                dirtyRef.current = false;
                onClose();
              }}>Exit without saving</Button>
            )}
          </div>
        )}

        <div className="relative min-h-0 flex-1 bg-white">
          {loadError ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 bg-brand-well p-6 text-center text-sm text-brand-bad">
              <p>{loadError}</p>
              <Button variant="outline" type="button" onClick={onClose}>Close</Button>
            </div>
          ) : !ready ? (
            <div className="flex h-full items-center justify-center bg-brand-well text-sm text-brand-text-muted">
              Initializing SCORM {pkg.version} runtime…
            </div>
          ) : (
            <iframe
              title={pkg.title}
              src={db.scormContentUrl(pkg.id, pkg.launchFile, launchBust)}
              className="h-full w-full border-0"
              allow="fullscreen; autoplay"
            />
          )}
        </div>
      </Modal>
  );
};
