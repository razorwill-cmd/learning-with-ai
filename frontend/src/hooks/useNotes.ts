import { useCallback, useEffect, useRef, useState } from 'react';
import { Note } from '../types';
import * as db from '../services/db';
import { useConfirm } from '../components/Confirm';
import { attempt } from '../lib/attempt';

export const useNotes = (userId?: string, active = true) => {
  const confirm = useConfirm();
  const [notes, setNotes] = useState<Note[]>([]);
  const latest = useRef(userId);
  latest.current = userId;
  const loadedFor = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    const owner = latest.current;
    if (!owner) return;
    loadedFor.current = owner;
    const fresh = await db.getNotesForUser(owner);
    if (latest.current === owner) setNotes(fresh);
  }, []);

  const ensureLoaded = useCallback(() => {
    const owner = latest.current;
    if (!owner || loadedFor.current === owner) return;
    refresh().catch(error => console.error('Loading notes failed', error));
  }, [refresh]);

  useEffect(() => {
    if (!userId) { loadedFor.current = null; setNotes([]); return; }
    if (loadedFor.current && loadedFor.current !== userId) { loadedFor.current = null; setNotes([]); }
    if (active && loadedFor.current !== userId) {
      refresh().catch(error => console.error('Loading notes failed', error));
    }
  }, [userId, active, refresh]);

  return {
    notes,
    ensureLoaded,
    add: (title: string, content: string) => attempt('Adding the note', async () => { await db.addNoteForUser(userId!, { title, content }); await refresh(); }),
    update: (id: string, updates: Partial<Note>) => attempt('Saving the note', async () => { await db.updateNote(id, updates); await refresh(); }),
    remove: async (id: string) => {
      if (await confirm({ title: 'Delete this note?', body: 'It’s deleted for good. This can’t be undone.', action: 'Delete note', danger: true })) await attempt('Deleting the note', async () => { await db.deleteNote(id); await refresh(); });
    },
  };
};
export type Notes = ReturnType<typeof useNotes>;
