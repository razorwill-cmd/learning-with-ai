// Reading an uploaded file can take a while, so it happens in the background: the plan_materials row is made at once,
// the picker asks how it is going, and the course can be made once it is ready. Nobody's request waits on it, and no
// AI is used.
import fs from 'fs/promises';
import { v4 as uuid } from 'uuid';
import { pool } from './database';
import { joinPages, MAX_PENDING_PER_USER, MaterialError, readFile, TOO_MANY_UNUSED, usable } from './materials';

export interface ImportRow {
  id: string; userId: string; name: string; text: string; status: 'reading' | 'ready' | 'failed'; message: string | null; language: string | null;
  pages: number | null; pagesDone: number | null; pagesTotal: number | null; scanned: number | null; unread: number | null; createdAt: number;
}
// `message` is why it failed or, when ready, what was left out.
export interface ImportState {
  id: string; name: string; status: ImportRow['status']; chars: number; waiting?: boolean;
  pages?: number; pagesDone?: number; pagesTotal?: number; scanned?: number; unread?: number; language?: string; message?: string;
}
// Rows come back with `chars` rather than the text, which can be 4 MB and is never needed here.
export type StoredImport = Omit<ImportRow, 'text'> & { text?: string; chars?: number };
export interface ImportStore {
  insert: (row: ImportRow) => Promise<void>;
  update: (id: string, fields: Partial<ImportRow>) => Promise<void>;
  get: (userId: string, id: string) => Promise<StoredImport | null>;
  current: (userId: string) => Promise<StoredImport | null>;
  unused: (userId: string) => Promise<number>;
  remove: (userId: string, id: string) => Promise<void>;
  interrupt: (message: string) => Promise<void>;
}

const AT_ONCE = 2;
const BUSY = 'Busy: try again in a moment.'; // the reader's word for a full line

export const createImporter = (store: ImportStore, { busyMs = 5_000 } = {}) => {
  const running = new Map<string, { userId: string; stop: AbortController; waiting: boolean }>();
  const line: (() => void)[] = [];
  let busy = 0;

  const turn = async () => {
    if (busy < AT_ONCE) { busy++; return; }
    await new Promise<void>(resolve => line.push(resolve)); // the turn is handed over, so `busy` stays as it is
  };
  const giveBack = () => { const next = line.shift(); if (next) next(); else busy--; };

  const state = (r: StoredImport): ImportState => ({
    id: r.id, name: r.name, status: r.status, chars: r.chars ?? r.text?.length ?? 0,
    ...(running.get(r.id)?.waiting ? { waiting: true } : {}),
    ...Object.fromEntries((['pages', 'pagesDone', 'pagesTotal', 'scanned', 'unread', 'language', 'message'] as const).filter(k => r[k] !== null && r[k] !== undefined).map(k => [k, r[k]])),
  });

  // The reader reads two files at once. When others (a SCORM package, say) are ahead, ask again until there is room.
  const patiently = async <T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> => {
    for (;;) {
      try { return await work(); } catch (e) {
        if (signal.aborted || !(e instanceof MaterialError) || e.message !== BUSY) throw e;
        await new Promise(r => setTimeout(r, busyMs));
        signal.throwIfAborted();
      }
    }
  };

  const read = async (id: string, file: { path: string; name: string }, signal: AbortSignal) => {
    const bytes = await fs.readFile(file.path);
    const found = await patiently(signal, () => readFile(file.name, bytes, signal));
    signal.throwIfAborted();
    const pages = 'pages' in found ? found.pages.length : undefined;
    const { text, note } = usable('pages' in found ? joinPages(found.pages) : found.text, pages);
    await store.update(id, { status: 'ready', text, pages: pages ?? null, message: note ?? null });
  };

  const run = async (id: string, file: { path: string; name: string }) => {
    const job = running.get(id)!;
    await turn();
    job.waiting = false;
    try {
      job.stop.signal.throwIfAborted();
      await read(id, file, job.stop.signal);
    } catch (e: any) {
      if (job.stop.signal.aborted) return;
      if (!(e instanceof MaterialError)) console.error('[import] failed:', e?.code || e?.name || 'error'); // never what was in the file
      await store.update(id, { status: 'failed', message: e instanceof MaterialError ? e.message : 'That file could not be read. Please try again.' })
        .catch(err => console.error('[import] could not record the failure:', err?.code || err?.name));
    } finally {
      running.delete(id);
      giveBack();
      await fs.rm(file.path, { force: true }).catch(() => undefined);
    }
  };

  const getImport = async (userId: string, id: string): Promise<ImportState | null> => {
    const r = await store.get(userId, id);
    return r && state(r);
  };

  return {
    getImport,
    startImport: async (userId: string, file: { path: string; name: string }, language: string): Promise<ImportState> => {
      try {
        if (await store.unused(userId) >= MAX_PENDING_PER_USER) throw new MaterialError(429, TOO_MANY_UNUSED);
        const row: ImportRow = { id: `mat-${uuid()}`, userId, name: file.name, text: '', status: 'reading', message: null, language, pages: null, pagesDone: null, pagesTotal: null, scanned: null, unread: null, createdAt: Date.now() };
        await store.insert(row);
        running.set(row.id, { userId, stop: new AbortController(), waiting: busy >= AT_ONCE });
        void run(row.id, file);
        return state(row);
      } catch (e) {
        await fs.rm(file.path, { force: true });
        throw e;
      }
    },
    // What to show when the page is opened again.
    currentImport: async (userId: string): Promise<ImportState | null> => {
      const r = await store.current(userId);
      return r && state(r);
    },
    removeImport: async (userId: string, id: string): Promise<void> => {
      await store.remove(userId, id);
      const job = running.get(id);
      if (job?.userId === userId) job.stop.abort();
    },
    // Reading can't be picked up again after a restart: the file is gone.
    recoverImports: () => store.interrupt('The app restarted while reading this. Please add it again.'),
  };
};

const COLUMNS = 'id, userId, name, CHAR_LENGTH(text) AS chars, status, message, language, pages, pagesDone, pagesTotal, scanned, unread, createdAt';
const one = async (where: string, values: unknown[]): Promise<StoredImport | null> => {
  const [rows]: any[] = await pool.query(`SELECT ${COLUMNS} FROM plan_materials WHERE planId IS NULL AND ${where}`, values);
  return rows[0] ?? null;
};
const DAY = 86_400_000;
const database: ImportStore = {
  insert: async row => { await pool.query('INSERT INTO plan_materials SET ?', [{ ...row, planId: null }]); },
  update: async (id, fields) => { await pool.query('UPDATE plan_materials SET ? WHERE id = ? AND planId IS NULL', [fields, id]); },
  get: (userId, id) => one('userId = ? AND id = ?', [userId, id]),
  current: userId => one('userId = ? AND createdAt > ? ORDER BY createdAt DESC LIMIT 1', [userId, Date.now() - DAY]),
  unused: async userId => {
    await pool.query("DELETE FROM plan_materials WHERE planId IS NULL AND status <> 'reading' AND createdAt < ?", [Date.now() - DAY]);
    const [[{ n }]]: any = await pool.query('SELECT COUNT(*) AS n FROM plan_materials WHERE userId = ? AND planId IS NULL', [userId]);
    return Number(n);
  },
  remove: async (userId, id) => { await pool.query('DELETE FROM plan_materials WHERE id = ? AND userId = ? AND planId IS NULL', [id, userId]); },
  interrupt: async message => { await pool.query("UPDATE plan_materials SET status = 'failed', message = ? WHERE status = 'reading'", [message]); },
};

export const { startImport, getImport, currentImport, removeImport, recoverImports } = createImporter(database);
