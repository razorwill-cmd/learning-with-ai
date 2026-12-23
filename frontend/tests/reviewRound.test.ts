import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beginRound, leaveItems, mix, recordAnswer, selectItems } from '../src/lib/reviewRound.ts';
import type { Flashcard, ReviewCard } from '../src/services/db';

const cards = ['a', 'b', 'a'].map((planId, position) => ({ moduleId: 'm', position, planId } as ReviewCard));
const deck = [{ id: '1', back: 'Definition' } as Flashcard];
const pool = mix(cards, deck);
const result = { correct: false, correctOption: 'Answer', explanation: 'Reason', nextAt: 50 };

test('course and flashcard selection happens before the round limit', () => {
  assert.deepEqual(pool.map(i => i.key), ['q:m:0', 'f:1', 'q:m:1', 'q:m:2']);
  const selected = selectItems(pool, 'course:a');
  assert.deepEqual(selected, [pool[0], pool[3]]);
  assert.deepEqual(beginRound(selected, 1, 'course:a').queue, [pool[0]]);
  assert.deepEqual(selectItems(pool, 'flashcards'), [pool[1]]);
  assert.deepEqual(selectItems(pool, 'course:gone'), []);
  assert.equal(beginRound(pool, 10).size, 4);
});

test('leaving early excludes unanswered items and counts a missed question just once', () => {
  let round = recordAnswer(beginRound(pool), false, false, result, 50);
  assert.equal(round.queue.at(-1), pool[0]);
  round = leaveItems(round, round.queue.length);
  assert.deepEqual([round.size, round.missed.size, round.skipped, round.queue.length], [1, 1, 3, 0]);
  assert.equal(round.recall.get(pool[0].key)?.explanation, 'Reason');
});

test('repeated flashcard retries keep the first rating and its due date', () => {
  let round = beginRound([pool[1]]);
  round = recordAnswer(round, false, false, null, 123);
  round = recordAnswer(round, false, false, null);
  round = recordAnswer(round, true, false, null);
  assert.equal(round.recall.get('f:1')?.answer, 'Definition');
  assert.equal(round.back.get('f:1'), 123);
  assert.equal(round.missed.size, 1);
  assert.equal(round.queue.length, 0);
});

test('a guess is right first time and appears in the recap without a retry', () => {
  const round = recordAnswer(beginRound(pool), true, true, { ...result, correct: true }, 30);
  assert.equal(round.missed.size, 0);
  assert.equal(round.queue.length, 3);
  assert.equal(round.recall.get(pool[0].key)?.guessed, true);
});
