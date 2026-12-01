import { useEffect, useRef, useState } from 'react';
import { Note } from '../types';
import * as db from '../services/db';
import { useConfirm } from '../components/Confirm';
import { attempt } from '../lib/attempt';

export const useNotes = (userId?: string) => {
  const confirm = useConfirm();
  const [notes, setNotes] = useState<Note[]>([]);
  const latest = useRef(userId);
  latest.current = userId;

  const refresh = async () => {
    if (!userId) return;
    const fresh = await db.getNotesForUser(userId);
    if (latest.current === userId) setNotes(fresh);
  };
  useEffect(() => {
    setNotes([]);
    refresh().catch(error => console.error('Loading notes failed', error));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  return {
    notes,
    add: (title: string, content: string) => attempt('Adding the note', async () => { await db.addNoteForUser(userId!, { title, content }); await refresh(); }),
    update: (id: string, updates: Partial<Note>) => attempt('Saving the note', async () => { await db.updateNote(id, updates); await refresh(); }),
    remove: async (id: string) => {
      if (await confirm({ title: 'Delete this note?', body: 'It’s deleted for good. This can’t be undone.', action: 'Delete note', danger: true })) await attempt('Deleting the note', async () => { await db.deleteNote(id); await refresh(); });
    },
  };
};
export type Notes = ReturnType<typeof useNotes>;
