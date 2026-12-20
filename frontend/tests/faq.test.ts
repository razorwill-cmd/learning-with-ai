import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFaq, searchFaq } from '../src/lib/faq.ts';

test('search ranks question text first and combines words across fields in either order', () => {
  const entries = parseFaq(JSON.stringify({ faqs: [
    { id: 'save', category: 'SCORM', question: 'How do I save a course?', answer: 'You can resume later.', keywords: 'bookmark' },
    { id: 'resume', category: 'SCORM', question: 'How do I résumé?', answer: 'Open your course.' },
    { id: 'error', category: 'SCORM', question: 'What if it won’t save?', answer: 'Try again.' },
  ] }));
  assert.equal(searchFaq(entries, 'resume')[0].id, 'resume');
  assert.deepEqual(searchFaq(entries, '  BOOKMARK scorm course  ').map(i => i.id), ['save']);
  assert.deepEqual(searchFaq(entries, "SCORM won't save").map(i => i.id), ['error']);
  assert.deepEqual(searchFaq(entries, 'xyzunmatched'), []);
  assert.deepEqual(searchFaq(entries, '  '), entries);
});

test('old entries still work and malformed rows do not break other answers', () => {
  assert.deepEqual(parseFaq('{invalid'), []);
  assert.deepEqual(parseFaq('{"faqs":null}'), []);
  const item = { question: 'Héllo', answer: 'World' };
  const old = parseFaq(JSON.stringify({ faqs: [null, {}, item, { ...item, id: 'hello' }, { ...item, id: 'hello' }, { ...item, id: 'bad id' }] }));
  assert.deepEqual(old.map(i => i.id), ['3', 'hello', '5', '6']);
  assert.equal(old[0].category, 'General');
  assert.equal(searchFaq(old, 'hello world').length, 4);
});
