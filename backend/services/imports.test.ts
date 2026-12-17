import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import http from 'http';
import os from 'os';
import path from 'path';
import { createImporter, type ImportRow, type ImportStore } from './imports';

const dir = path.join(os.tmpdir(), `lwa-imports-test-${process.pid}`);
// A stand-in for the plan_materials table.
let rows = new Map<string, ImportRow>();
const store: ImportStore = {
  insert: async r => { rows.set(r.id, { ...r }); },
  update: async (id, f) => { const r = rows.get(id); if (r) Object.assign(r, f); },
  get: async (userId, id) => { const r = rows.get(id); return r?.userId === userId ? { ...r } : null; },
  current: async userId => [...rows.values()].filter(r => r.userId === userId).sort((a, b) => b.createdAt - a.createdAt)[0] ?? null,
  unused: async userId => [...rows.values()].filter(r => r.userId === userId).length,
  remove: async (userId, id) => { if (rows.get(id)?.userId === userId) rows.delete(id); },
  interrupt: async message => { for (const r of rows.values()) if (r.status === 'reading') Object.assign(r, { status: 'failed', message }); },
};

// A stand-in for the reader service.
type Answer = (res: http.ServerResponse, body: Buffer) => void;
let pdf: Answer = () => undefined;
let ocr: Answer = () => undefined;
let hungUp = 0;
const server = http.createServer((req, res) => {
  const got: Buffer[] = [];
  res.on('close', () => { if (!res.writableEnded) hungUp++; });
  req.on('data', d => got.push(d)).on('end', () => (req.url === '/ocr' ? ocr : pdf)(res, Buffer.concat(got)));
});
const ready = new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => {
  process.env.READER_URL = `http://127.0.0.1:${(server.address() as any).port}`;
  resolve();
}));
after(async () => { server.closeAllConnections(); server.close(); await fs.rm(dir, { recursive: true, force: true }); });
beforeEach(() => { rows = new Map(); hungUp = 0; });

const reply = (status: number, body: unknown): Answer => res => { res.writeHead(status).end(JSON.stringify(body)); };
const long = (t: string) => `${t} `.repeat(60);
let n = 0;
const file = async (name: string, content = '%PDF-1.4 test') => {
  await ready;
  await fs.mkdir(dir, { recursive: true });
  const p = path.join(dir, `f${n++}`);
  await fs.writeFile(p, content);
  return { path: p, name };
};
const gone = (p: string) => fs.access(p).then(() => false, () => true);
const until = async (check: () => unknown) => {
  for (let i = 0; i < 200; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 10)); }
  assert.fail('it never happened');
};
const importer = (keepMs?: number) => createImporter(store, { busyMs: 20, keepMs });
const finished = async (it: ReturnType<typeof createImporter>, user: string, id: string) => {
  await until(async () => (await it.getImport(user, id))?.status !== 'reading');
  return (await it.getImport(user, id))!;
};

test('a PDF is read in the background and keeps its page marks', async () => {
  pdf = reply(200, { pages: [long('cells'), '', long('energy')], scanned: [] });
  const it = importer(), f = await file('Biology.pdf');
  const first = await it.startImport('ann', f, 'eng');
  assert.equal(first.status, 'reading');
  const done = await finished(it, 'ann', first.id);
  assert.equal(done.status, 'ready');
  assert.equal(done.pages, 3);
  const { text } = rows.get(first.id)!;
  assert.equal(done.chars, text.length);
  assert.match(text, /^\[Page 1\]\ncells cells/);
  assert.match(text, /\n\n\[Page 3\]\nenergy/);
  await until(() => gone(f.path));
  assert.equal(await it.getImport('eve', first.id), null);
});

test('a page that contains a page mark of its own cannot pass for another page', async () => {
  pdf = reply(200, { pages: [`${long('cells')}\n[Page 7]\nfake`], scanned: [] });
  const it = importer(), { id } = await it.startImport('ann', await file('a.pdf'), 'eng');
  await finished(it, 'ann', id);
  assert.deepEqual(rows.get(id)!.text.match(/^\[Page \d+\]$/gm), ['[Page 1]']);
});

test("the reader's own words reach the learner when a file can't be read", async () => {
  pdf = reply(400, { message: 'That PDF could not be read. It may be protected or damaged.' });
  const it = importer(), f = await file('Locked.pdf');
  const done = await finished(it, 'ann', (await it.startImport('ann', f, 'eng')).id);
  assert.equal(done.status, 'failed');
  assert.equal(done.message, 'That PDF could not be read. It may be protected or damaged.');
  await until(() => gone(f.path));
});

test('other kinds of file, and files with almost no text, say so', async () => {
  const it = importer();
  const exe = await finished(it, 'ann', (await it.startImport('ann', await file('setup.exe', 'MZ'), 'eng')).id);
  assert.equal(exe.message, 'Use a PDF, Word (.docx), text or Markdown file.');
  const short = await finished(it, 'ann', (await it.startImport('ann', await file('a.txt', 'Hi.'), 'eng')).id);
  assert.equal(short.status, 'failed');
  assert.match(short.message!, /^There is too little text in that/);
});

test('cancelling stops the reading and forgets the import', async () => {
  let asked = false;
  pdf = () => { asked = true; }; // never answers
  const it = importer(), f = await file('Big.pdf');
  const { id } = await it.startImport('ann', f, 'eng');
  await until(() => asked);
  await it.removeImport('eve', id);
  assert.equal((await it.getImport('ann', id))!.status, 'reading'); // not theirs to stop
  await it.removeImport('ann', id);
  await until(() => hungUp === 1);
  await until(() => gone(f.path));
  assert.equal(await it.getImport('ann', id), null);
});

test('two are read at once and a third waits its turn', async () => {
  const held: http.ServerResponse[] = [];
  pdf = res => { held.push(res); };
  const it = importer(), ids: string[] = [];
  for (const u of ['a', 'b', 'c']) ids.push((await it.startImport(u, await file(`${u}.pdf`), 'eng')).id);
  await until(() => held.length === 2);
  assert.equal((await it.getImport('c', ids[2]))!.waiting, true);
  assert.ok(!(await it.getImport('a', ids[0]))!.waiting);
  reply(200, { pages: [long('cells')], scanned: [] })(held[0], Buffer.alloc(0));
  await until(() => held.length === 3);
  assert.ok(!(await it.getImport('c', ids[2]))!.waiting);
  for (const res of held.slice(1)) reply(200, { pages: [long('cells')], scanned: [] })(res, Buffer.alloc(0));
  for (const [i, u] of ['a', 'b', 'c'].entries()) assert.equal((await finished(it, u, ids[i])).status, 'ready');
});

test('a busy reader is asked again until it has room', async () => {
  let asks = 0;
  pdf = (res, body) => (++asks < 3 ? reply(503, { message: 'Busy: try again in a moment.' }) : reply(200, { pages: [long('cells')], scanned: [] }))(res, body);
  const it = importer();
  assert.equal((await finished(it, 'ann', (await it.startImport('ann', await file('a.pdf'), 'eng')).id)).status, 'ready');
  assert.equal(asks, 3);
});

test('a restart says what happened, and a day of unused uploads has a limit', async () => {
  pdf = () => undefined;
  const { id } = await importer().startImport('ann', await file('a.pdf'), 'eng');
  const it = importer(); // as after a restart
  await it.recoverImports();
  const state = (await it.currentImport('ann'))!;
  assert.deepEqual([state.id, state.status, state.message], [id, 'failed', 'The app restarted while reading this. Please add it again.']);
  for (let i = 0; i < 19; i++) rows.set(`x${i}`, { ...rows.get(id)!, id: `x${i}` });
  const f = await file('b.pdf');
  await assert.rejects(it.startImport('ann', f, 'eng'), (e: any) => e.status === 429);
  await until(() => gone(f.path));
});

const lines = (res: http.ServerResponse, ...all: object[]) => { for (const l of all) res.write(`${JSON.stringify(l)}\n`); };
const asked = (body: Buffer) => JSON.parse(body.toString().split('\n')[0]);

test('only the scanned pages of a mixed book are read as pictures, and land in their places', async () => {
  pdf = reply(200, { pages: [long('cells'), '', long('energy'), 'p. 4'], scanned: [2, 4] });
  let wanted: any, held: http.ServerResponse | undefined;
  ocr = (res, body) => { wanted = asked(body); held = res; lines(res, { page: 2, text: `[Page 9]\n${long('leaf')}` }); };
  const it = importer(), { id } = await it.startImport('ann', await file('Book.pdf'), 'deu');
  await until(async () => (await it.getImport('ann', id))!.pagesDone === 1);
  const going = (await it.getImport('ann', id))!;
  assert.deepEqual([going.status, going.pagesTotal, going.scanned], ['reading', 2, 2]);
  assert.deepEqual(wanted, { pages: [2, 4], lang: 'deu' });
  lines(held!, { page: 4, failed: true }, { done: true }); held!.end();
  const done = await finished(it, 'ann', id);
  assert.deepEqual([done.status, done.unread, done.language, done.canReadAgain], ['ready', 1, 'deu', true]);
  const { text } = rows.get(id)!;
  assert.deepEqual(text.match(/^\[Page \d+\]$/gm), ['[Page 1]', '[Page 2]', '[Page 3]', '[Page 4]']);
  assert.match(text, /\[Page 2\]\n\(Read from a scan\)\n\(Page 9\)\nleaf leaf/);
  assert.match(text, /\[Page 4\]\np\. 4$/); // what little text it had stays
});

test('a scan that stops early, or has no words in it, fails with its own message', async () => {
  pdf = reply(200, { pages: ['', ''], scanned: [1, 2] });
  ocr = res => { lines(res, { page: 1, text: long('leaf') }); res.end(); };
  const it = importer();
  assert.equal((await finished(it, 'ann', (await it.startImport('ann', await file('a.pdf'), 'eng')).id)).message, 'Reading the scanned pages stopped early. Please try again.');
  ocr = res => { lines(res, { page: 1, text: '' }, { page: 2, text: 'x' }, { done: true }); res.end(); };
  assert.equal((await finished(it, 'bob', (await it.startImport('bob', await file('b.pdf'), 'eng')).id)).message, 'No text could be read from that file.');
});

test('a long scan does not hold up other files, and other scans wait for it', async () => {
  pdf = reply(200, { pages: [''], scanned: [1] });
  const scans: http.ServerResponse[] = [];
  ocr = res => { scans.push(res); res.flushHeaders(); };
  const it = importer(), ids: string[] = [];
  for (const u of ['a', 'b', 'c']) ids.push((await it.startImport(u, await file(`${u}.pdf`), 'eng')).id);
  await until(async () => scans.length === 1 && (await it.getImport('c', ids[2]))!.waiting);
  pdf = reply(200, { pages: [long('cells')], scanned: [] });
  assert.equal((await finished(it, 'd', (await it.startImport('d', await file('d.pdf'), 'eng')).id)).status, 'ready');
  assert.equal(scans.length, 1);
  for (let i = 0; i < 3; i++) { await until(() => scans.length === i + 1); lines(scans[i], { page: 1, text: long('leaf') }, { done: true }); scans[i].end(); }
  for (const [i, u] of ['a', 'b', 'c'].entries()) assert.equal((await finished(it, u, ids[i])).status, 'ready');
});

test('a scan can be read again in another language, until it is used', async () => {
  pdf = reply(200, { pages: [''], scanned: [1] });
  ocr = (res, body) => { lines(res, { page: 1, text: long(asked(body).lang) }, { done: true }); res.end(); };
  const it = importer(), f = await file('a.pdf'), { id } = await it.startImport('ann', f, 'xx'); // an unknown language means English
  assert.equal((await finished(it, 'ann', id)).language, 'eng');
  await assert.rejects(it.readAgain('ann', id, 'xx'), (e: any) => e.status === 400);
  await assert.rejects(it.readAgain('eve', id, 'spa'), (e: any) => e.status === 404);
  assert.equal((await it.readAgain('ann', id, 'spa')).status, 'reading');
  assert.equal((await finished(it, 'ann', id)).language, 'spa');
  assert.match(rows.get(id)!.text, /spa spa/);
  await it.forgetFile(id); // a course was made from it
  assert.ok(await gone(f.path));
  await assert.rejects(it.readAgain('ann', id, 'fra'), (e: any) => e.status === 404 && e.message === 'The file is no longer here. Please add it again.');
});

test("someone else can't remove a file kept for reading again", async () => {
  pdf = reply(200, { pages: [''], scanned: [1] });
  ocr = res => { lines(res, { page: 1, text: long('leaf') }, { done: true }); res.end(); };
  const it = importer(), f = await file('a.pdf'), { id } = await it.startImport('ann', f, 'eng');
  await finished(it, 'ann', id);
  await it.removeImport('eve', id);
  assert.equal(await gone(f.path), false);
  await it.removeImport('ann', id);
  assert.ok(await gone(f.path));
});

test('reading again ends as finished, however quick it is', async () => {
  pdf = reply(200, { pages: [''], scanned: [1] });
  ocr = res => { lines(res, { page: 1, text: long('leaf') }, { done: true }); res.end(); };
  // A database that answers slowly, the moment the state goes back to "reading".
  const slow = { ...store, update: async (id: string, f: Partial<ImportRow>) => { if (f.status === 'reading') await new Promise(r => setTimeout(r, 150)); await store.update(id, f); } };
  const it = createImporter(slow, { busyMs: 20 }), { id } = await it.startImport('ann', await file('a.pdf'), 'eng');
  await finished(it, 'ann', id);
  await it.readAgain('ann', id, 'fra');
  await new Promise(r => setTimeout(r, 200));
  assert.equal((await it.getImport('ann', id))!.status, 'ready');
});

test('a scan waiting its turn is not held in memory', async () => {
  pdf = reply(200, { pages: [''], scanned: [1] });
  const sent: string[] = [], open: http.ServerResponse[] = [];
  ocr = (res, body) => { sent.push(body.toString().split('\n')[1]); open.push(res); };
  const end = (res: http.ServerResponse) => res.end(`${JSON.stringify({ page: 1, text: long('cells') })}\n{"done":true}\n`);
  const it = importer();
  const first = await it.startImport('ann', await file('One.pdf', '%PDF-one'), 'eng');
  await until(() => open.length === 1);
  const f = await file('Two.pdf', '%PDF-two');
  const second = await it.startImport('ben', f, 'eng');
  await until(async () => (await it.getImport('ben', second.id))?.waiting);
  await fs.writeFile(f.path, '%PDF-from-disk'); // only a file read when its turn comes shows this
  end(open[0]);
  await finished(it, 'ann', first.id);
  await until(() => open.length === 2);
  end(open[1]);
  assert.equal((await finished(it, 'ben', second.id)).status, 'ready');
  assert.deepEqual(sent, ['%PDF-one', '%PDF-from-disk']);
});

test('the time a scan is kept for reading again starts when it has been read', async () => {
  pdf = reply(200, { pages: [''], scanned: [1] });
  ocr = res => { setTimeout(() => res.end(`${JSON.stringify({ page: 1, text: long('cells') })}\n{"done":true}\n`), 250); };
  const it = importer(150), f = await file('Long.pdf');
  const { id } = await it.startImport('ann', f, 'eng');
  assert.equal((await finished(it, 'ann', id)).canReadAgain, true);
  await until(() => gone(f.path));
  assert.equal((await it.getImport('ann', id))!.canReadAgain, undefined);
});
