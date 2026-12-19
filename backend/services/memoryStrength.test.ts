// Run: docker run --rm -v "$PWD/backend:/app" -w /app node:22-bookworm-slim node -r ts-node/register --test services/memoryStrength.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonStrength, ModuleReview } from './memoryStrength';

const DAY = 86_400_000;
const now = 1_800_000_000_000;
const mod = (o: Partial<ModuleReview>): ModuleReview => ({ total: 10, weak: 0, due: 0, overdue3d: 0, maxStage: 2, ...o });

test('one weak question out of ten does not turn the module red', () => {
  assert.equal(lessonStrength(mod({ weak: 1 }), now - DAY, true, now), 'fading');
});

test('a module whose missed questions were since answered right twice is strong', () => {
  // lapses stay on the card forever; only still-weak cards (missed, not yet right twice) count
  assert.equal(lessonStrength(mod({ weak: 0 }), now - DAY, true, now), 'strong');
});

test('a third or more weak questions is weak', () => {
  assert.equal(lessonStrength(mod({ weak: 4 }), now - DAY, true, now), 'weak');
  assert.equal(lessonStrength(mod({ total: 3, weak: 1 }), now - DAY, true, now), 'weak');
});

test('reviews left 3+ days overdue are weak', () => {
  assert.equal(lessonStrength(mod({ due: 1, overdue3d: 1 }), now - DAY, true, now), 'weak');
});

test('questions due now are fading', () => {
  assert.equal(lessonStrength(mod({ due: 2 }), now - DAY, true, now), 'fading');
});

test('a lesson finished over two weeks ago with no settled reviews is fading', () => {
  assert.equal(lessonStrength(undefined, now - 15 * DAY, false, now), 'fading');
  assert.equal(lessonStrength(mod({ maxStage: 2 }), now - 15 * DAY, false, now), 'strong');
});

test('nothing done is unstarted', () => {
  assert.equal(lessonStrength(undefined, null, false, now), 'unstarted');
});

test('an unstarted lesson stays unstarted even if its module has missed quiz questions', () => {
  assert.equal(lessonStrength(mod({ weak: 5, due: 3, overdue3d: 2 }), null, false, now), 'unstarted');
});
