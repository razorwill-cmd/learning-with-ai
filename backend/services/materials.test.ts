import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indexedPage } from './materials';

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
