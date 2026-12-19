import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conceptKey, linkConcepts } from './conceptLinks';

const c = (planId: string, ...labels: string[]) => labels.map((label, i) => ({ id: `${planId}:${i}`, planId, label }));
const pairs = (...courses: ReturnType<typeof c>[]) => linkConcepts(courses.flat()).map(l => `${l.from} ${l.to} ${l.sharedTerm}`);

test('the same idea in two courses is linked, whatever its capitals, plural or punctuation', () => {
  assert.deepEqual(pairs(c('a', 'Neural Networks'), c('b', 'neural network')), ['a:0 b:0 Neural Networks']);
});

test('one common word is not enough', () => {
  assert.deepEqual(pairs(c('a', 'Data types'), c('b', 'Data privacy')), []);
  assert.deepEqual(pairs(c('a', 'Data'), c('b', 'Data privacy')), []);
});

test('a name inside a longer one, or two shared words, is enough', () => {
  assert.deepEqual(pairs(c('a', 'Ownership'), c('b', 'Ownership in Rust')), ['a:0 b:0 Ownership']);
  assert.deepEqual(pairs(c('a', 'Training neural networks'), c('b', 'Neural network layers')), ['a:0 b:0 neural networks']);
});

test('a name made only of common words matches just the same name', () => {
  assert.deepEqual(pairs(c('a', 'Design patterns'), c('b', 'Design Pattern', 'Design process')), ['a:0 b:0 Design patterns']);
  assert.deepEqual(pairs(c('a', 'Introduction'), c('b', 'Introduction')), []);
});

test('never within one course', () => assert.deepEqual(pairs(c('a', 'Recursion', 'Recursion depth')), []));

test('best matches come first', () => {
  assert.deepEqual(pairs(c('a', 'Training neural networks', 'Recursion'), c('b', 'Neural network layers', 'Recursion')),
    ['a:1 b:1 Recursion', 'a:0 b:0 neural networks']);
});

test('one concept never crowds out the rest', () => {
  const many = Array.from({ length: 10 }, (_, i) => c(`p${i}`, 'Recursion')).flat();
  const links = linkConcepts(many);
  for (const n of many) assert.ok(links.filter(l => l.from === n.id || l.to === n.id).length <= 3);
});

test('thousands of concepts are quick', () => {
  const big = Array.from({ length: 6000 }, (_, i) => ({ id: String(i), planId: `p${i % 40}`, label: `Topic word${i % 900} item${i % 700}` }));
  const t = Date.now();
  assert.ok(linkConcepts(big).length <= 60);
  assert.ok(Date.now() - t < 2000);
});

test('names in other alphabets, and C++ beside C#, stay themselves', () => {
  assert.notEqual(conceptKey('C++'), conceptKey('C#'));
  assert.ok(conceptKey('기억 강도'));
  assert.deepEqual(pairs(c('a', '기억 강도'), c('b', '기억 강도')), ['a:0 b:0 기억 강도']);
  assert.equal(conceptKey('  ?! '), '');
});
