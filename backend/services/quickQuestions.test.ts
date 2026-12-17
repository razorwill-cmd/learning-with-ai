import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAbout, lessonCard, usableQuestions } from './quickQuestions';

const q = (question: string, more = {}) => ({ question, options: ['a', 'b', 'c', 'd'], correctOptionIndex: 1, explanation: 'Because b.', ...more });

test('two or three good questions are kept, and extra ones dropped', () => {
  assert.equal(usableQuestions([q('1'), q('2'), q('3'), q('4')]).length, 3);
  assert.deepEqual(usableQuestions([q('1'), q('2', { extra: true })]), [q('1'), q('2')]);
});

test('fewer than two good ones is none at all', () => {
  assert.deepEqual(usableQuestions([q('1')]), []);
  for (const raw of [null, 'x', {}, [null, 3]]) assert.deepEqual(usableQuestions(raw), []);
});

test('a question that can\'t be answered fairly is dropped', () => {
  const bad = [q(''), q('x', { options: ['a', 'a', 'b', 'c'] }), q('x', { options: ['a', ' A ', 'b', 'c'] }), q('x', { options: ['a', '', 'b', 'c'] }), q('x', { options: ['a', 'b'] }), q('x', { correctOptionIndex: 4 }), q('x', { correctOptionIndex: '1' }), q('x', { explanation: 5 })];
  for (const b of bad) assert.deepEqual(usableQuestions([q('1'), q('2'), b]).map(x => x.question), ['1', '2'], JSON.stringify(b));
});

test('lesson questions never share a place with quiz questions or each other', () => {
  const places = new Set<number>();
  for (let lesson = 0; lesson < 60; lesson++) for (let n = 0; n < 3; n++) places.add(lessonCard(lesson, n));
  assert.equal(places.size, 180);
  assert.ok(Math.min(...places) >= 1000); // a quiz has at most 50
});

test('a quiz question is about every lesson of its module, a lesson question only about its own', () => {
  assert.deepEqual([0, 1, 2].map(i => isAbout(7, i)), [true, true, true]);
  assert.deepEqual([0, 1, 2].map(i => isAbout(lessonCard(1, 2), i)), [false, true, false]);
});
