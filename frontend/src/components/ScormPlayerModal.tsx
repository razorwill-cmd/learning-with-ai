import React, { useEffect, useRef, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Modal } from './Modal';
import * as db from '../services/db';
import { XIcon } from './icons/XIcon';
import { notify } from './Toast';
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
  const closeFailedOnceRef = useRef(false);
  const onProgressUpdatedRef = useRef(onProgressUpdated);
  onProgressUpdatedRef.current = onProgressUpdated;

  const flushCmi = React.useCallback(async (silent = true): Promise<boolean> => {
    if (!dirtyRef.current) return true;
    dirtyRef.current = false;
    try {
      const res = await db.saveScormCmi(pkg.id, cmiRef.current);
      setStatus(res.status);
      setScore(res.scoreRaw);
      closeFailedOnceRef.current = false;
      onProgressUpdatedRef.current?.();
      if (!silent) notify('SCORM progress saved.');
      return true;
    } catch {
      dirtyRef.current = true;
      notify('Could not save SCORM progress. Please try saving again.', 'error');
      return false;
    }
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

      // SCORM 1.2 Runtime API (window.API)
      win.API = {
        LMSInitialize: () => 'true',
        LMSFinish: () => {
          void flushCmi(true);
          return 'true';
        },
        LMSGetValue: (key: string) => cmiRef.current[String(key)] ?? '',
        LMSSetValue: (key: string, value: string) => {
          const k = String(key);
          const v = String(value ?? '');
          cmiRef.current[k] = v;
          dirtyRef.current = true;
          if (k === 'cmi.core.lesson_status') setStatus(v);
          if (k === 'cmi.core.score.raw' && v !== '') {
            const n = Math.round(Number(v));
            if (Number.isFinite(n)) setScore(n);
          }
          return 'true';
        },
        LMSCommit: () => {
          void flushCmi(true);
          return 'true';
        },
        LMSGetLastError: () => '0',
        LMSGetErrorString: () => 'No error',
        LMSGetDiagnostic: () => '',
      };

      // SCORM 2004 Runtime API (window.API_1484_11)
      win.API_1484_11 = {
        Initialize: () => 'true',
        Terminate: () => {
          void flushCmi(true);
          return 'true';
        },
        GetValue: (key: string) => cmiRef.current[String(key)] ?? '',
        SetValue: (key: string, value: string) => {
          const k = String(key);
          const v = String(value ?? '');
          cmiRef.current[k] = v;
          dirtyRef.current = true;
          if (k === 'cmi.completion_status' || k === 'cmi.success_status') setStatus(v);
          if (k === 'cmi.score.raw' && v !== '') {
            const n = Math.round(Number(v));
            if (Number.isFinite(n)) setScore(n);
          }
          return 'true';
        },
        Commit: () => {
          void flushCmi(true);
          return 'true';
        },
        GetLastError: () => '0',
        GetErrorString: () => 'No error',
        GetDiagnostic: () => '',
      };

      if (alive) setReady(true);
    };

    void setupRuntime();

    return () => {
      alive = false;
      void flushCmi(true);
      delete win.API;
      delete win.API_1484_11;
    };
  }, [pkg.id, flushCmi]);

  const handleClose = async () => {
    const saved = await flushCmi(true);
    if (!saved && !closeFailedOnceRef.current) {
      closeFailedOnceRef.current = true;
      notify('Progress could not be saved. Click Exit & Save again to close anyway.', 'error');
      return;
    }
    // Avoid firing a duplicate failing save during unmount cleanup after an explicit force-close.
    if (!saved) dirtyRef.current = false;
    onClose();
  };

  return (
    <Modal label={pkg.title} onClose={onClose} className="flex h-[calc(100dvh-1rem)] max-h-none w-[calc(100vw-1rem)] max-w-none flex-col overflow-hidden sm:h-[calc(100dvh-2rem)] sm:w-[calc(100vw-2rem)]" outside={false} escape={false}>
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border bg-brand-surface px-4 py-3 text-xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <Badge variant="secondary" className="bg-brand-gold/15 px-2.5 text-[10px] font-bold uppercase tracking-wider text-brand-gold-text">
              SCORM {pkg.version}
            </Badge>
            <h2 className="truncate text-sm font-semibold text-brand-text">{pkg.title}</h2>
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
          <div className="flex items-center gap-2">
            <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={() => void flushCmi(false)}>
              Save progress
            </Button>
            <Button className="px-3.5 py-1.5 text-xs" type="button" onClick={() => void handleClose()}>
              Exit &amp; Save
            </Button>
            <Button variant="ghost" size="icon" className="text-muted-foreground" type="button" onClick={() => void handleClose()} aria-label="Close SCORM player">
              <XIcon className="h-5 w-5" />
            </Button>
          </div>
        </header>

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
              src={`${db.scormContentUrl(pkg.id, pkg.launchFile)}${pkg.launchFile.includes('?') ? '&' : '?'}_lwa=${launchBust}`}
              className="h-full w-full border-0"
              allow="fullscreen; autoplay"
            />
          )}
        </div>
      </Modal>
  );
};
