import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

const dir = path.join(os.tmpdir(), `lwa-uploads-test-${process.pid}`);
process.env.UPLOAD_DIR = dir;
import { addPiece, cleanUploads, finishUpload, startUpload } from './uploads';

after(() => fs.rm(dir, { recursive: true, force: true }));
const refused = (status: number, message?: string) => (e: any) => {
  assert.equal(e.status, status);
  if (message) assert.equal(e.message, message);
  return true;
};
const b = (t: string) => Buffer.from(t);

test('pieces in order become the same file, with the name it was given', async () => {
  const { id, pieceBytes } = await startUpload('ann', 'Cell biology.pdf', 9);
  assert.equal(pieceBytes, 8_000_000);
  await addPiece('ann', id, 0, b('one'));
  await addPiece('ann', id, 1, b('two'));
  assert.deepEqual(await addPiece('ann', id, 2, b('six')), { received: 9 });
  const done = await finishUpload('ann', id);
  assert.equal(done.name, 'Cell biology.pdf');
  assert.equal(await fs.readFile(done.path, 'utf8'), 'onetwosix');
  await assert.rejects(finishUpload('ann', id), refused(404)); // the file now belongs to whoever finished it
  await fs.rm(done.path);
});

test('a piece sent twice changes nothing, even at the same time; a gap is refused', async () => {
  const { id } = await startUpload('bob', 'a.txt', 6);
  await Promise.all([addPiece('bob', id, 0, b('one')), addPiece('bob', id, 0, b('one'))]);
  await assert.rejects(addPiece('bob', id, 2, b('six')), refused(409));
  await addPiece('bob', id, 1, b('two'));
  assert.deepEqual(await addPiece('bob', id, 0, b('one')), { received: 6 });
  assert.equal(await fs.readFile((await finishUpload('bob', id)).path, 'utf8'), 'onetwo');
});

test('sizes are checked at the start and as pieces arrive', async () => {
  await assert.rejects(startUpload('cat', 'a.pdf', 100_000_001), refused(413, 'That file is too large. The limit is 100 MB.'));
  await assert.rejects(startUpload('cat', 'a.pdf', 0), refused(400, 'That file is empty.'));
  await assert.rejects(startUpload('cat', 'a.pdf', 'lots'), refused(400));
  const { id } = await startUpload('cat', 'a.pdf', 4);
  await assert.rejects(addPiece('cat', id, 0, b('12345')), refused(413));
  await addPiece('cat', id, 0, b('123'));
  await assert.rejects(finishUpload('cat', id), refused(400, 'The upload did not finish. Please try again.'));
});

test("someone else's upload can't be found", async () => {
  const { id } = await startUpload('dan', 'a.txt', 3);
  await assert.rejects(addPiece('eve', id, 0, b('one')), refused(404));
  await assert.rejects(finishUpload('eve', id), refused(404));
});

test('a newer upload by the same person replaces the older one', async () => {
  const old = await startUpload('fay', 'a.txt', 3);
  const next = await startUpload('fay', 'b.txt', 3);
  await assert.rejects(addPiece('fay', old.id, 0, b('one')), refused(404, 'That upload was replaced by a newer one.'));
  await addPiece('fay', next.id, 0, b('two'));
  assert.equal((await finishUpload('fay', next.id)).name, 'b.txt');
});

test('cleaning removes files more than an hour old, or every one', async () => {
  await cleanUploads(true);
  const old = await startUpload('gus', 'a.txt', 3), fresh = await startUpload('hal', 'a.txt', 3);
  await addPiece('gus', old.id, 0, b('one'));
  await addPiece('hal', fresh.id, 0, b('one'));
  const past = new Date(Date.now() - 3_700_000);
  await fs.utimes(path.join(dir, old.id), past, past);
  await cleanUploads();
  assert.deepEqual(await fs.readdir(dir), [fresh.id]);
  await assert.rejects(finishUpload('gus', old.id), refused(404));
  await cleanUploads(true);
  assert.deepEqual(await fs.readdir(dir), []);
});

test('a finished file belongs to the import, however long that takes', async () => {
  await cleanUploads(true);
  const { id } = await startUpload('ivy', 'a.txt', 3);
  await addPiece('ivy', id, 0, b('one'));
  const { path: file } = await finishUpload('ivy', id);
  const past = new Date(Date.now() - 3_700_000);
  await fs.utimes(file, past, past);
  await cleanUploads();
  assert.equal(await fs.readFile(file, 'utf8'), 'one');
});
