import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitText, indexedPage, isPrivateIp, overview } from './materials';

test('textbook citations use original page numbers across skipped PDF pages', () => {
  const book = '[Page 1]\nFirst paragraph.\n\nSecond paragraph.\n\n[Page 3]\nLast page.';
  assert.equal(indexedPage(book, 1), 'First paragraph.\n\nSecond paragraph.');
  assert.equal(indexedPage(book, 2), null);
  assert.equal(indexedPage(book, 3), 'Last page.');
  assert.equal(indexedPage(book, 4), null);
});

test('a reference in ordinary notes or an empty page supplies no passage', () => {
  assert.equal(indexedPage('See [Page 1] for more.', 1), null);
  assert.equal(indexedPage('[Page 4]\n', 4), null);
});

test('four million characters are kept whole', () => {
  const text = 'a'.repeat(4_000_000);
  assert.deepEqual(fitText(text), { text });
});

test('a longer book is cut at the end of a page, and says which pages were kept', () => {
  const page = 'word '.repeat(2_000).trim();
  const book = Array.from({ length: 500 }, (_, i) => `[Page ${i + 1}]\n${page}`).join('\n\n');
  const { text, note } = fitText(book, 500);
  const kept = Number(text.match(/\[Page (\d+)\]/g)!.pop()!.slice(6, -1));
  assert.ok(text.length <= 4_000_000 && text.length > 3_980_000);
  assert.ok(text.endsWith(page));
  assert.equal(note, `Kept pages 1 to ${kept} of 500. The rest is too long for one course.`);
});

test('a longer text without pages is cut between paragraphs', () => {
  const para = 'word '.repeat(200).trim();
  const { text, note } = fitText(Array(5_000).fill(para).join('\n\n'));
  assert.ok(text.length <= 4_000_000 && text.endsWith(para));
  assert.equal(note, 'Kept about the first 80%. The rest is too long for one course.');
});

test('planning sees the start of a long book and then all the way through it', () => {
  const book = Array.from({ length: 2_000 }, (_, i) => `Section ${i} ${'x'.repeat(985)}`).join('\n\n');
  const seen = overview(book);
  assert.ok(seen.startsWith(book.slice(0, 14_000)));
  assert.match(seen, /Section 1[89]\d\d /);
  assert.ok(seen.length <= 125_000, String(seen.length));
  assert.ok(seen.length > 100_000, String(seen.length));
});

test('isPrivateIp blocks IPv4 private/metadata ranges and IPv4-mapped IPv6 canonical forms', () => {
  for (const blocked of [
    '127.0.0.1',
    '10.0.0.1',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '198.18.0.1',
    '192.0.0.1',
    '0.0.0.0',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:7f00:0001',
    '::ffff:a9fe:a9fe',
    '::ffff:169.254.169.254',
    '::ffff:0:127.0.0.1',
    '64:ff9b::7f00:1',
    '64:ff9b::a9fe:a9fe',
    '2002:7f00:1::1',
    '2001:0:4136:e378::1',
    'fec0::1',
    '100::1',
  ]) {
    assert.equal(isPrivateIp(blocked), true, `expected ${blocked} to be blocked`);
  }
  for (const allowed of ['1.1.1.1', '8.8.8.8', '93.184.216.34', '2606:4700:4700::1111', '2001:4860:4860::8888']) {
    assert.equal(isPrivateIp(allowed), false, `expected ${allowed} to be allowed`);
  }
});
