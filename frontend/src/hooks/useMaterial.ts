import { useCallback, useEffect, useRef, useState } from 'react';
import * as db from '../services/db';

// The file, text or address a new course is built from. It lives above the set-up steps, so a file goes on being
// sent and read while the learner fills in the rest, and is shown again when they come back to the page.
export const useMaterial = (onNamed: (name: string) => void) => {
  const [material, setMaterial] = useState<db.ImportState | null>(null);
  const [sending, setSending] = useState<{ name: string; fraction: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const stop = useRef<AbortController | null>(null);
  const touched = useRef(false); // once they choose something, an older import found on the server is not shown
  const named = useRef(onNamed);
  useEffect(() => { named.current = onNamed; });

  useEffect(() => {
    let here = true;
    db.currentMaterial().then(m => {
      if (!here || !m || touched.current) return;
      setMaterial(m);
      if (m.status !== 'failed') named.current(m.name);
    }).catch(() => undefined);
    return () => { here = false; stop.current?.abort(); };
  }, []);

  // A file that can't be used is forgotten, and its reason shown beside the way to add another.
  const failed = material?.status === 'failed' ? material : null;
  useEffect(() => {
    if (!failed || failed.canReadAgain) return;
    setError(failed.message || 'That file could not be read. Please try again.');
    setMaterial(null);
    db.removeMaterial(failed.id).catch(() => undefined);
  }, [failed]);

  const readingId = material?.status === 'reading' ? material.id : null;
  useEffect(() => {
    if (!readingId) return;
    let here = true;
    let timer = 0;
    const ask = async () => {
      try {
        const m = await db.getMaterial(readingId);
        if (here) setMaterial(m);
      } catch (e: any) {
        if (here && e?.status === 404) { setMaterial(null); setError(e.message); return; }
      }
      if (here) timer = window.setTimeout(ask, 2000); // also after a failed ask: the app may be restarting
    };
    timer = window.setTimeout(ask, 700);
    return () => { here = false; window.clearTimeout(timer); };
  }, [readingId]);

  const add = useCallback(async (name: string, work: (signal: AbortSignal) => Promise<db.ImportState>) => {
    touched.current = true;
    setError('');
    stop.current?.abort();
    const control = new AbortController();
    stop.current = control;
    try {
      const m = await work(control.signal);
      if (control.signal.aborted) { db.removeMaterial(m.id).catch(() => undefined); return; }
      setMaterial(m);
      named.current(m.name || name);
    } catch (e: any) {
      if (!control.signal.aborted) setError(e?.message || 'That could not be added.');
    } finally {
      if (stop.current === control) { setSending(null); setBusy(false); }
    }
  }, []);

  const addFile = (file: File) => {
    setSending({ name: file.name, fraction: 0 });
    return add(file.name, signal => db.uploadFile(file, fraction => { if (!signal.aborted) setSending({ name: file.name, fraction }); }, signal));
  };
  const addText = (m: { name?: string; text?: string; url?: string }) => {
    setBusy(true);
    return add(m.name || '', () => db.uploadMaterial(m));
  };
  // Cancel, or take it off again.
  const remove = () => {
    touched.current = true;
    stop.current?.abort();
    stop.current = null;
    setSending(null);
    setBusy(false);
    if (material) db.removeMaterial(material.id).catch(() => undefined);
    setMaterial(null);
  };
  const readAgain = async (language: string) => {
    if (!material) return;
    setError('');
    try { setMaterial(await db.readMaterialAgain(material.id, language)); } catch (e: any) { setError(e?.message || 'That file could not be read again.'); }
  };

  return { material, sending, busy, error, setError, addFile, addText, remove, readAgain, reading: Boolean(sending) || material?.status === 'reading' };
};
