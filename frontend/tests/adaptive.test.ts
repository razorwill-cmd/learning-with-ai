import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseNext, priority } from '../src/lib/adaptive.ts';

const now = 1800000000000;
const make = (key: string, moduleId: string, stage: number, lapses: number) => ({
  key, kind: 'quiz' as const, card: { moduleId, stage, lapses, dueAt: now },
});
const missed = make('a', 'one', 0, 3);
const related = make('b', 'one', 3, 0);
const fresh = make('c', 'two', 0, 1);

test('weak and overdue questions are prioritized without mutating the caller', () => {
  const items = [related, fresh, missed];
  assert.deepEqual(chooseNext(items, now).ordered, [missed, fresh, related]);
  assert.equal(items[0], related);
  assert.ok(priority(related, now + 86400000) > priority(related, now));
});
test('a miss selects another question on the same module and defers the retry', () => {
  const prev = { moduleId: 'one', right: false, retryKey: missed.key };
  assert.deepEqual(chooseNext([fresh, missed, related], now, prev).ordered, [related, fresh, missed]);
  assert.deepEqual(chooseNext([missed], now, prev).ordered, [missed]);
  assert.deepEqual(chooseNext([], now, prev).ordered, []);
});
test('a successful answer encourages switching modules and preserves every eligible card', () => {
  const items = [missed, fresh, related];
  const next = chooseNext(items, now, { moduleId: 'one', right: true });
  assert.deepEqual(next.ordered, [fresh, missed, related]);
  assert.match(next.reason, /Switch topics/);
});

test('quick rounds include high priority items from the end of the pool', () => {
  const cards = Array.from({ length: 12 }, (_, i) => make(String(i), 'three', 3, 0));
  const quick = chooseNext([...cards, fresh, missed], now).ordered.slice(0, 10);
  assert.deepEqual(quick.slice(0, 2), [missed, fresh]);
});
test('repeated misses leave room for new questions and retries rotate fairly', () => {
  const prev = { moduleId: 'one', right: false, retryKey: missed.key, missed: new Set([missed.key, fresh.key]) };
  assert.equal(chooseNext([fresh, related, missed], now, prev).ordered[0], related);
  prev.missed.add(related.key);
  assert.deepEqual(chooseNext([related, fresh, missed], now, prev).ordered, [related, fresh, missed]);
});
