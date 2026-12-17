// A learner's file arrives in pieces, so no proxy's request limit matters (the app's nginx takes 26 MB, and tunnels
// have limits of their own). Pieces are joined in a temporary folder under a name made here, never the learner's.
// There is one backend process, so what is under way is kept in memory; a restart drops it and the files with it.
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { v4 as uuid } from 'uuid';

export const MAX_FILE_BYTES = 100_000_000;
export const PIECE_BYTES = 8_000_000;
const KEEP_MS = 3_600_000;

export class UploadError extends Error { constructor(public status: number, message: string) { super(message); } }

interface Upload { id: string; name: string; size: number; received: number; next: number; last: Promise<unknown> }
const uploads = new Map<string, Upload>(); // by user: one each
const replaced = new Map<string, number>(); // ids a newer upload took over, for the right message
const folder = () => process.env.UPLOAD_DIR || path.join(os.tmpdir(), 'lwa-uploads');
const at = (id: string) => path.join(folder(), id);
const remove = (file: string) => fs.rm(file, { force: true });

const find = (userId: string, id: string): Upload => {
  const u = uploads.get(userId);
  if (u?.id === id) return u;
  throw new UploadError(404, replaced.has(id) ? 'That upload was replaced by a newer one.' : 'That upload was not found. Please choose the file again.');
};

// One thing at a time per upload, so a piece sent again while the first is being written can't be written twice.
const inTurn = <T>(u: Upload, work: () => Promise<T>): Promise<T> => {
  const run = u.last.then(work);
  u.last = run.catch(() => undefined);
  return run;
};

export const startUpload = async (userId: string, name: unknown, size: unknown): Promise<{ id: string; pieceBytes: number }> => {
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0) throw new UploadError(400, 'Choose a file.');
  if (size === 0) throw new UploadError(400, 'That file is empty.');
  if (size > MAX_FILE_BYTES) throw new UploadError(413, 'That file is too large. The limit is 100 MB.');
  const id = uuid();
  const before = uploads.get(userId);
  uploads.set(userId, { id, name: String(name || 'My file').replace(/[\\/]/g, ' ').trim().slice(0, 200) || 'My file', size, received: 0, next: 0, last: Promise.resolve() });
  if (before) {
    replaced.set(before.id, Date.now());
    await inTurn(before, () => remove(at(before.id)));
  }
  await fs.mkdir(folder(), { recursive: true, mode: 0o700 });
  await fs.writeFile(at(id), '', { mode: 0o600 });
  return { id, pieceBytes: PIECE_BYTES };
};

export const addPiece = async (userId: string, id: string, index: number, bytes: Buffer): Promise<{ received: number }> => {
  const u = find(userId, id);
  return inTurn(u, async () => {
    find(userId, id); // a newer one may have taken over while this waited
    if (index < u.next) return { received: u.received };
    if (index !== u.next) throw new UploadError(409, 'Part of the file is missing. Please choose it again.');
    if (u.received + bytes.length > u.size) throw new UploadError(413, 'The file is larger than it said. Please choose it again.');
    // Written at its place, not appended: a write that failed half-way is simply written over.
    const file = await fs.open(at(id), 'r+');
    try {
      const { bytesWritten } = await file.write(bytes, 0, bytes.length, u.received);
      if (bytesWritten !== bytes.length) throw new UploadError(503, 'The app has no room for that file right now.');
    } finally { await file.close(); }
    u.received += bytes.length;
    u.next++;
    return { received: u.received };
  });
};

// The caller now owns the file, and deletes it.
export const finishUpload = async (userId: string, id: string): Promise<{ path: string; name: string }> => {
  const u = find(userId, id);
  return inTurn(u, async () => {
    find(userId, id);
    if (u.received !== u.size) throw new UploadError(400, 'The upload did not finish. Please try again.');
    const done = `${at(id)}.file`;
    await fs.rename(at(id), done);
    uploads.delete(userId);
    return { path: done, name: u.name };
  });
};

// Uploads nobody finished within an hour; at startup, every file.
export const cleanUploads = async (all = false): Promise<void> => {
  const before = Date.now() - KEEP_MS;
  for (const [id, when] of replaced) if (all || when < before) replaced.delete(id);
  for (const name of await fs.readdir(folder()).catch(() => [] as string[])) {
    if (!all && name.endsWith('.file')) continue;
    const touched = (await fs.stat(at(name)).catch(() => null))?.mtimeMs ?? 0;
    if (!all && touched >= before) continue;
    for (const [user, u] of uploads) if (u.id === name) uploads.delete(user);
    await remove(at(name));
  }
};
