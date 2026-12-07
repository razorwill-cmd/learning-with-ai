// Run: docker run --rm -v "$PWD/backend:/app" -w /app node:22-bookworm-slim node -r ts-node/register --test services/scormZip.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'zlib';
import { extractZip } from './scormZip';

// One-entry .zip (deflate). `declared` is the uncompressed size written in the headers, which an attacker controls.
const zipOf = (name: string, deflated: Buffer, declared: number): Buffer => {
  const n = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(deflated.length, 18); local.writeUInt32LE(declared, 22); local.writeUInt16LE(n.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(deflated.length, 20); central.writeUInt32LE(declared, 24); central.writeUInt16LE(n.length, 28);
  central.writeUInt32LE(0, 42);
  const cdOffset = local.length + n.length + deflated.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + n.length, 12); end.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, n, deflated, central, n, end]);
};

// Deflated zeros, made a megabyte at a time so the test itself never holds the expanded size.
const deflatedZeros = async (mb: number): Promise<Buffer> => {
  const z = zlib.createDeflateRaw({ level: 9 });
  const out: Buffer[] = [];
  z.on('data', (c: Buffer) => out.push(c));
  const done = new Promise<void>((resolve) => z.on('end', () => resolve()));
  const chunk = Buffer.alloc(1024 * 1024);
  for (let i = 0; i < mb; i++) if (!z.write(chunk)) await new Promise((r) => z.once('drain', r));
  z.end();
  await done;
  return Buffer.concat(out);
};

const status = (fn: () => unknown): number | undefined => {
  try { fn(); } catch (e) { return (e as { status?: number }).status; }
  return undefined;
};

test('a small package that expands to 400 MB is refused without expanding it', async () => {
  const bomb = zipOf('index.html', await deflatedZeros(400), 1000); // headers lie: "1000 bytes"
  assert.ok(bomb.length < 1024 * 1024, 'the package itself is under 1 MB');
  const before = process.resourceUsage().maxRSS; // peak memory so far, in KB
  assert.equal(status(() => extractZip(bomb)), 413);
  const grewMb = (process.resourceUsage().maxRSS - before) / 1024;
  assert.ok(grewMb < 150, `peak memory grew by ${Math.round(grewMb)} MB while refusing it`);
});

test('a package that says it is too big is refused before any unpacking', async () => {
  const honest = zipOf('video.mp4', await deflatedZeros(1), 61 * 1024 * 1024);
  assert.equal(status(() => extractZip(honest)), 413);
});

test('a normal package still unpacks', () => {
  const html = Buffer.from('<html>hello</html>');
  const files = extractZip(zipOf('course/index.html', zlib.deflateRawSync(html), html.length));
  assert.equal(files.length, 1);
  assert.equal(files[0].filePath, 'course/index.html');
  assert.equal(files[0].data.toString(), '<html>hello</html>');
});
