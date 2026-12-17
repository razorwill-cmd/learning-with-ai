// Reading an uploaded file can take a while, so it happens in the background: the plan_materials row is made at once,
// the picker asks how it is going, and the course can be made once it is ready. Nobody's request waits on it, and no
// AI is used.
import fs from 'fs/promises';
import { v4 as uuid } from 'uuid';
import { pool } from './database';
import { joinPages, MAX_PENDING_PER_USER, MaterialError, readFile, tooLittle, TOO_MANY_UNUSED, usable } from './materials';
import { ReaderError, readScans } from './reader';

// Languages scanned pages can be read in, by the reader's names (reader/src/ocr.rs).
const LANGUAGES = ['eng', 'spa', 'fra', 'deu', 'ita', 'por'];

export interface ImportRow {
  id: string; userId: string; name: string; text: string; status: 'reading' | 'ready' | 'failed'; message: string | null; language: string | null;
  pages: number | null; pagesDone: number | null; pagesTotal: number | null; scanned: number | null; unread: number | null; createdAt: number;
}
// `message` is why it failed or, when ready, what was left out.
export interface ImportState {
  id: string; name: string; status: ImportRow['status']; chars: number; waiting?: boolean;
  pages?: number; pagesDone?: number; pagesTotal?: number; scanned?: number; unread?: number; language?: string; message?: string; canReadAgain?: boolean;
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

const KEEP_MS = 3_600_000; // how long a scanned file stays, so it can be read again in another language
const BUSY = 'Busy: try again in a moment.'; // the reader's word for a full line

// At most `size` at once; the rest wait in line. A turn is given back by calling what it gave.
const createLine = (size: number) => {
  const waiting: (() => void)[] = [];
  let busy = 0;
  return {
    full: () => busy >= size,
    turn: async (): Promise<() => void> => {
      if (busy < size) busy++;
      else await new Promise<void>(resolve => waiting.push(resolve)); // the turn is handed over, so `busy` stays as it is
      let given = false;
      return () => {
        if (given) return;
        given = true;
        const next = waiting.shift();
        if (next) next(); else busy--;
      };
    },
  };
};

export const createImporter = (store: ImportStore, { busyMs = 5_000, keepMs = KEEP_MS } = {}) => {
  const running = new Map<string, { userId: string; stop: AbortController; waiting: boolean }>();
  const files = createLine(2), scans = createLine(1); // a scan can take an hour, so it has a line of its own
  const kept = new Map<string, { userId: string; path: string; name: string; timer?: NodeJS.Timeout }>();

  const forgetFile = async (id: string): Promise<void> => {
    const file = kept.get(id);
    if (!file) return;
    kept.delete(id);
    clearTimeout(file.timer);
    await fs.rm(file.path, { force: true });
  };

  const state = (r: StoredImport): ImportState => ({
    id: r.id, name: r.name, status: r.status, chars: r.chars ?? r.text?.length ?? 0,
    ...(running.get(r.id)?.waiting ? { waiting: true } : {}),
    ...(kept.has(r.id) ? { canReadAgain: true } : {}),
    ...Object.fromEntries((['pages', 'pagesDone', 'pagesTotal', 'scanned', 'unread', 'language', 'message'] as const).filter(k => r[k] !== null && r[k] !== undefined).map(k => [k, r[k]])),
  });

  // The reader reads two files at once. When others (a SCORM package, say) are ahead, ask again until there is room.
  const patiently = async <T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> => {
    for (;;) {
      try { return await work(); } catch (e) {
        if (signal.aborted || !(e instanceof MaterialError || e instanceof ReaderError) || e.message !== BUSY) throw e;
        await new Promise(r => setTimeout(r, busyMs));
        signal.throwIfAborted();
      }
    }
  };

  // Reads the scanned pages into their places. A page that can't be read keeps what little text it had.
  const readPictures = async (id: string, path: string, pages: string[], scanned: number[], language: string, signal: AbortSignal): Promise<number> => {
    const job = running.get(id)!;
    job.waiting = scans.full();
    const giveBack = await scans.turn();
    job.waiting = false;
    try {
      let done = 0, unread = 0;
      await patiently(signal, async () => readScans(await fs.readFile(path), scanned, language, async (page, text) => {
        if (text === null) unread++;
        else if (text.trim()) pages[page - 1] = `(Read from a scan)\n${text}`;
        await store.update(id, { pagesDone: ++done });
      }, signal));
      return unread;
    } finally { giveBack(); }
  };

  const read = async (id: string, file: { path: string; name: string }, language: string, signal: AbortSignal, giveBack: () => void): Promise<void> => {
    // Up to 100 MB, so it is never held while waiting in a line: each step reads it from disk when its turn comes.
    const found = await patiently(signal, async () => readFile(file.name, await fs.readFile(file.path), signal));
    signal.throwIfAborted();
    if (!('pages' in found)) {
      const { text, note } = usable(found.text);
      await store.update(id, { status: 'ready', text, message: note ?? null });
      return;
    }
    const { pages, scanned } = found;
    let unread = 0;
    if (scanned.length) {
      giveBack();
      kept.set(id, { ...file, userId: running.get(id)!.userId });
      await store.update(id, { pages: pages.length, pagesDone: 0, pagesTotal: scanned.length, scanned: scanned.length });
      unread = await readPictures(id, file.path, pages, scanned, language, signal);
      signal.throwIfAborted();
      if (tooLittle(pages.join(' ').replaceAll('(Read from a scan)', ''))) throw new MaterialError(400, 'No text could be read from that file.');
    }
    const { text, note } = usable(joinPages(pages), pages.length);
    await store.update(id, { status: 'ready', text, pages: pages.length, unread: unread || null, message: note ?? null });
  };

  const run = async (id: string, file: { path: string; name: string }, language: string) => {
    const job = running.get(id)!;
    const giveBack = await files.turn();
    job.waiting = false;
    try {
      job.stop.signal.throwIfAborted();
      await read(id, file, language, job.stop.signal, giveBack);
    } catch (e: any) {
      if (job.stop.signal.aborted) return;
      const told = e instanceof MaterialError || e instanceof ReaderError;
      if (!told) console.error('[import] failed:', e?.code || e?.name || 'error'); // never what was in the file
      await store.update(id, { status: 'failed', message: told ? e.message : 'That file could not be read. Please try again.' })
        .catch(err => console.error('[import] could not record the failure:', err?.code || err?.name));
    } finally {
      running.delete(id);
      giveBack();
      if (job.stop.signal.aborted) await forgetFile(id).catch(() => undefined);
      const left = kept.get(id);
      if (left) {
        left.timer = setTimeout(() => { forgetFile(id).catch(() => undefined); }, keepMs);
        left.timer.unref();
      } else await fs.rm(file.path, { force: true }).catch(() => undefined);
    }
  };
  const begin = (id: string, userId: string, file: { path: string; name: string }, language: string) => {
    running.set(id, { userId, stop: new AbortController(), waiting: files.full() });
    void run(id, file, language);
  };

  const getImport = async (userId: string, id: string): Promise<ImportState | null> => {
    const r = await store.get(userId, id);
    return r && state(r);
  };

  return {
    getImport,
    forgetFile,
    startImport: async (userId: string, file: { path: string; name: string }, asked: string): Promise<ImportState> => {
      const language = LANGUAGES.includes(asked) ? asked : 'eng';
      try {
        if (await store.unused(userId) >= MAX_PENDING_PER_USER) throw new MaterialError(429, TOO_MANY_UNUSED);
        const row: ImportRow = { id: `mat-${uuid()}`, userId, name: file.name, text: '', status: 'reading', message: null, language, pages: null, pagesDone: null, pagesTotal: null, scanned: null, unread: null, createdAt: Date.now() };
        await store.insert(row);
        begin(row.id, userId, file, language);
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
      else if (kept.get(id)?.userId === userId) await forgetFile(id);
    },
    // The same file once more, for a scan read in the wrong language.
    readAgain: async (userId: string, id: string, language: string): Promise<ImportState> => {
      if (!LANGUAGES.includes(language)) throw new MaterialError(400, 'Choose one of the languages listed.');
      const row = await store.get(userId, id), file = kept.get(id);
      if (!row || file?.userId !== userId || running.has(id)) throw new MaterialError(404, 'The file is no longer here. Please add it again.');
      clearTimeout(file.timer);
      kept.delete(id);
      const again = { status: 'reading' as const, language, message: null, pagesDone: 0, unread: null };
      await store.update(id, again); // before it starts, or a quick one would be marked as reading after it finished
      begin(id, userId, file, language);
      return state({ ...row, ...again });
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
  // Files only (pasted text has no language): what was pasted is not worth bringing back.
  current: userId => one('userId = ? AND language IS NOT NULL AND createdAt > ? ORDER BY createdAt DESC LIMIT 1', [userId, Date.now() - DAY]),
  unused: async userId => {
    await pool.query("DELETE FROM plan_materials WHERE planId IS NULL AND status <> 'reading' AND createdAt < ?", [Date.now() - DAY]);
    const [[{ n }]]: any = await pool.query('SELECT COUNT(*) AS n FROM plan_materials WHERE userId = ? AND planId IS NULL', [userId]);
    return Number(n);
  },
  remove: async (userId, id) => { await pool.query('DELETE FROM plan_materials WHERE id = ? AND userId = ? AND planId IS NULL', [id, userId]); },
  interrupt: async message => { await pool.query("UPDATE plan_materials SET status = 'failed', message = ? WHERE status = 'reading'", [message]); },
};

export const { startImport, getImport, currentImport, removeImport, recoverImports, readAgain, forgetFile } = createImporter(database);
