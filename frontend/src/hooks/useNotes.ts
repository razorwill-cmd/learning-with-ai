import { useCallback, useEffect, useRef, useState } from 'react';
import { Note } from '../types';
import * as db from '../services/db';
import { useConfirm } from '../components/Confirm';
import { attempt, messageOf } from '../lib/attempt';
import { notify } from '../components/Toast';

type Draft = Pick<Note, 'title' | 'content'>;
interface Pending {
  draft: Draft;
  timer?: number;
  writing?: { draft: Draft; done: Promise<void> };
}

export const useNotes = (userId?: string, active = true) => {
  const confirm = useConfirm();
  const [notes, setNotes] = useState<Note[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [status, setStatus] = useState<Record<string, 'saving' | 'failed' | 'deleting'>>({});
  const pending = useRef(new Map<string, Pending>());
  const deleting = useRef(new Set<string>());
  const loadingFor = useRef<string | null>(null);
  const latest = useRef(userId);
  latest.current = userId;

  const ensureLoaded = useCallback(async () => {
    if (!userId || loadingFor.current === userId) return;
    loadingFor.current = userId;
    setLoadError('');
    try {
      const fresh = await db.getNotesForUser(userId);
      if (latest.current !== userId) return;
      setNotes(fresh);
      setLoaded(true);
    } catch (error) {
      if (latest.current !== userId) return;
      loadingFor.current = null;
      setLoadError(messageOf(error, 'Your notes could not be loaded.'));
    }
  }, [userId]);

  useEffect(() => {
    const edits = pending.current;
    const removals = deleting.current;
    setNotes([]);
    setLoaded(false);
    setLoadError('');
    setStatus({});
    return () => {
      loadingFor.current = null;
      for (const edit of edits.values()) window.clearTimeout(edit.timer);
      edits.clear();
      removals.clear();
    };
  }, [userId]);

  useEffect(() => { if (active) void ensureLoaded(); }, [active, ensureLoaded]);

  // Keep the draft across route changes. Only one PUT per note can be in flight, and
  // only the response for the latest revision can clear its unsaved indicator.
  const flush = useCallback(async (id: string) => {
    const edit = pending.current.get(id);
    if (!edit || deleting.current.has(id)) return;
    window.clearTimeout(edit.timer);
    edit.timer = undefined;
    const draft = edit.draft;
    setNotes(prev => prev.map(n => n.id === id ? { ...n, ...draft } : n));
    while (edit.writing) {
      if (edit.writing.draft === draft) return edit.writing.done;
      await edit.writing.done;
      if (pending.current.get(id) !== edit || edit.draft !== draft || deleting.current.has(id)) return;
    }
    setStatus(prev => ({ ...prev, [id]: 'saving' }));
    const done = db.updateNote(id, draft).then(() => {
      if (pending.current.get(id) !== edit || edit.draft !== draft) return;
      pending.current.delete(id);
      if (deleting.current.has(id)) return;
      setStatus(prev => { const next = { ...prev }; delete next[id]; return next; });
    }).catch(error => {
      if (pending.current.get(id) !== edit || edit.draft !== draft || deleting.current.has(id)) return;
      setStatus(prev => ({ ...prev, [id]: 'failed' }));
      notify(messageOf(error, 'Your note could not be saved.'));
    }).finally(() => { edit.writing = undefined; });
    edit.writing = { draft, done };
    await done;
  }, []);

  const update = (id: string, title: string, content: string) => {
    if (deleting.current.has(id)) return;
    const draft = { title: title.trim() || 'Untitled note', content };
    const edit: Pending = pending.current.get(id) ?? { draft };
    window.clearTimeout(edit.timer);
    edit.draft = draft;
    edit.timer = window.setTimeout(() => void flush(id), 550);
    pending.current.set(id, edit);
    if (status[id] !== 'saving') setStatus(prev => ({ ...prev, [id]: 'saving' }));
  };

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!pending.current.size) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const beforeLogout = useCallback(async () => {
    await Promise.all([...pending.current.keys()].map(flush));
    return !pending.current.size || confirm({ title: 'Leave unsaved notes?', body: 'Some changes could not be saved. Signing out will discard them.', action: 'Discard and sign out', danger: true });
  }, [confirm, flush]);

  const add = async (title: string, content: string) => {
    if (!userId) return;
    try {
      const note = await db.addNoteForUser(userId, { title, content });
      if (latest.current !== userId) return;
      setNotes(prev => [note, ...prev]);
      return note.id;
    } catch (error) {
      notify(messageOf(error, 'Your note could not be added.'));
    }
  };

  const remove = async (id: string) => {
    if (!await confirm({ title: 'Delete this note?', body: 'It’s deleted for good. This can’t be undone.', action: 'Delete note', danger: true })) return;
    if (latest.current !== userId || deleting.current.has(id)) return;
    deleting.current.add(id);
    setStatus(prev => ({ ...prev, [id]: 'deleting' }));
    await attempt('Deleting the note', async () => {
      // Pause saves but keep the draft available until the server confirms deletion.
      const edit = pending.current.get(id);
      if (edit) {
        window.clearTimeout(edit.timer);
        edit.timer = undefined;
        setNotes(prev => prev.map(n => n.id === id ? { ...n, ...edit.draft } : n));
      }
      try {
        await edit?.writing?.done;
        if (latest.current !== userId) return;
        await db.deleteNote(id);
        if (latest.current !== userId) return;
        pending.current.delete(id);
        setNotes(prev => prev.filter(n => n.id !== id));
      } finally {
        if (latest.current === userId) {
          deleting.current.delete(id);
          const unsaved = pending.current.has(id);
          setStatus(prev => {
            const next = { ...prev };
            if (unsaved) next[id] = 'failed';
            else delete next[id];
            return next;
          });
        }
      }
    });
  };

  return { notes, loaded, loadError, ensureLoaded, add, update, flush, status, beforeLogout, remove };
};
export type Notes = ReturnType<typeof useNotes>;
