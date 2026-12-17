// Run: docker run --rm -v "$PWD:/r" -w /r/backend node:22-bookworm-slim node -r ts-node/register --test services/reader.test.ts
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { AddressInfo } from 'net';
import { readPdf, readDocx, readScans, readZip, ReaderError } from './reader';

const UNAVAILABLE = 'Reading files is unavailable right now. Try again in a minute.';
type Reply = { status: number; type?: string; body: Buffer | string; delay?: number };
let reply: Reply = { status: 200, body: '{}' };
let seen: { method?: string; url?: string; body: Buffer } = { body: Buffer.alloc(0) };
const server = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', (c: Buffer) => chunks.push(c));
  req.on('end', () => {
    seen = { method: req.method, url: req.url, body: Buffer.concat(chunks) };
    const send = () => { res.writeHead(reply.status, { 'Content-Type': reply.type || 'application/json' }); res.end(reply.body); };
    if (reply.delay) setTimeout(send, reply.delay); else send();
  });
});

before(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  process.env.READER_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  process.env.READER_TIMEOUT_MS = '200';
});
after(() => { server.closeAllConnections(); server.close(); });

const refusal = async (p: Promise<unknown>): Promise<[number, string]> => {
  try { await p; } catch (e) { assert.ok(e instanceof ReaderError, String(e)); return [e.status, e.message]; }
  assert.fail('expected a ReaderError');
};

test('a PDF comes back as its pages, sent as the raw bytes', async () => {
  reply = { status: 200, body: JSON.stringify({ pages: ['one', '', 'three'] }) };
  assert.deepEqual(await readPdf(Buffer.from('%PDF-1.4 x')), { pages: ['one', '', 'three'], scanned: [] });
  assert.equal(seen.method, 'POST');
  assert.equal(seen.url, '/pdf');
  assert.equal(seen.body.toString(), '%PDF-1.4 x');
});

test('pages that are pictures come back by number, and impossible numbers are not believed', async () => {
  reply = { status: 200, body: JSON.stringify({ pages: ['one', ''], scanned: [2] }) };
  assert.deepEqual((await readPdf(Buffer.from('%PDF-1.4 x'))).scanned, [2]);
  reply = { status: 200, body: JSON.stringify({ pages: ['one', ''], scanned: [3] }) };
  assert.deepEqual(await refusal(readPdf(Buffer.from('x'))), [503, UNAVAILABLE]);
});

test('a Word file comes back as its text', async () => {
  reply = { status: 200, body: JSON.stringify({ text: 'Hello\n\nWorld' }) };
  assert.equal(await readDocx(Buffer.from('PK')), 'Hello\n\nWorld');
  assert.equal(seen.url, '/docx');
});

test('a SCORM package comes back as its files', async () => {
  const head = JSON.stringify({ files: [{ path: 'imsmanifest.xml', size: 3 }, { path: 'a/b.html', size: 0 }, { path: 'c.bin', size: 2 }] });
  reply = { status: 200, type: 'application/octet-stream', body: Buffer.concat([Buffer.from(head + '\n'), Buffer.from('<m>'), Buffer.from([0, 255])]) };
  assert.deepEqual(await readZip(Buffer.from('PK')), [
    { filePath: 'imsmanifest.xml', data: Buffer.from('<m>') },
    { filePath: 'a/b.html', data: Buffer.alloc(0) },
    { filePath: 'c.bin', data: Buffer.from([0, 255]) },
  ]);
  assert.equal(seen.url, '/zip');
});

test("the reader's refusals pass through with its message", async () => {
  for (const [status, message] of [[400, 'That PDF has too many pages (limit is 1000).'], [413, 'Extracted SCORM package exceeds 60 MB limit.'], [503, 'Busy: try again in a moment.']] as const) {
    reply = { status, body: JSON.stringify({ message }) };
    assert.deepEqual(await refusal(readPdf(Buffer.from('x'))), [status, message]);
  }
});

test('anything else from the reader is "unavailable"', async () => {
  const cases: Reply[] = [
    { status: 500, body: JSON.stringify({ message: 'secret detail' }) },
    { status: 404, body: JSON.stringify({ message: 'Not found.' }) },
    { status: 400, body: 'not json' },
    { status: 200, body: 'not json' },
    { status: 200, body: JSON.stringify({ pages: 'nope' }) },
  ];
  for (const c of cases) {
    reply = c;
    assert.deepEqual(await refusal(readPdf(Buffer.from('x'))), [503, UNAVAILABLE], JSON.stringify(c));
  }
  reply = { status: 200, type: 'application/octet-stream', body: Buffer.from(JSON.stringify({ files: [{ path: 'a', size: 5 }] }) + '\nabc') };
  assert.deepEqual(await refusal(readZip(Buffer.from('x'))), [503, UNAVAILABLE], 'a frame that does not add up');
});

test('a reader that is not there, or too slow, is "unavailable"', async () => {
  reply = { status: 200, body: JSON.stringify({ text: 'late' }), delay: 600 };
  const start = Date.now();
  assert.deepEqual(await refusal(readDocx(Buffer.from('x'))), [503, UNAVAILABLE]);
  assert.ok(Date.now() - start < 550, `gave up after ${Date.now() - start} ms`);
  const was = process.env.READER_URL;
  const closed = http.createServer();
  await new Promise<void>((r) => closed.listen(0, '127.0.0.1', () => r()));
  const port = (closed.address() as AddressInfo).port;
  await new Promise<void>((r) => closed.close(() => r()));
  process.env.READER_URL = `http://127.0.0.1:${port}`;
  try { assert.deepEqual(await refusal(readPdf(Buffer.from('x'))), [503, UNAVAILABLE]); } finally { process.env.READER_URL = was; }
});

test('scanned pages are handed on one by one, and an answer cut short is an error', async () => {
  const got: [number, string | null][] = [];
  reply = { status: 200, body: '{"page":2,"text":"Léaf"}\n{"page":4,"failed":true}\n{"done":true}\n' };
  await readScans(Buffer.from('%PDF-1.4 x'), [2, 4], 'fra', (page, text) => { got.push([page, text]); });
  assert.deepEqual(got, [[2, 'Léaf'], [4, null]]);
  assert.equal(seen.url, '/ocr');
  assert.equal(seen.body.toString(), '{"pages":[2,4],"lang":"fra"}\n%PDF-1.4 x');
  reply = { status: 200, body: '{"page":2,"text":"Leaf"}\n' };
  assert.deepEqual(await refusal(readScans(Buffer.from('x'), [2, 4], 'fra', () => undefined)), [503, 'Reading the scanned pages stopped early. Please try again.']);
  reply = { status: 503, body: '{"message":"Busy: try again in a moment."}' };
  assert.deepEqual(await refusal(readScans(Buffer.from('x'), [2], 'fra', () => undefined)), [503, 'Busy: try again in a moment.']);
});
