import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captionText, fitText, indexedPage, overview } from './materials';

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

test('a video without captions and one YouTube keeps back get different answers', async () => {
  const page = (tracks: unknown) => `<script>{"captionTracks":${JSON.stringify(tracks)},"audioTracks":[]}</script>`;
  const track = { baseUrl: 'https://www.youtube.com/api/timedtext?v=x', languageCode: 'en' };
  assert.equal(await captionText(page([track]), async () => '<text start="0">Hello &amp; welcome</text><text start="1">to the lesson</text>'), 'Hello & welcome\nto the lesson');
  await assert.rejects(captionText('<html></html>', async () => ''), { message: 'That video has no captions. Paste its transcript instead.' });
  const refused = { message: "YouTube did not let the app read that video's captions. Try again later, or paste the transcript." };
  await assert.rejects(captionText(page([track]), async () => ''), refused); // what YouTube sends today: an empty file
  await assert.rejects(captionText(page([track]), async () => { throw new Error('429'); }), refused);
});
