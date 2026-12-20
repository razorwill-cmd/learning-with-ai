import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareWeeks, defaults, milestones, nextStep, readLayout } from '../src/lib/dashboard.ts';
import type { LearningPlan } from '../src/types.ts';

const course = { modules: [
  { id: 'first', lessons: [{ id: 'a', completed: true }, { id: 'b' }, { id: 'c' }] },
  { id: 'later', lessons: [{ id: 'd' }] },
] } as LearningPlan;

test('layout migration keeps a valid order and appends new sections exactly once', () => {
  const layout = readLayout('[{"id":"activity","hidden":true},{"id":"deleted"},{"id":"activity"},null]');
  assert.deepEqual(layout[0], { id: 'activity', hidden: true, wide: false });
  assert.equal(new Set(layout.map(t => t.id)).size, defaults().length);
  for (const bad of [null, '{', '{}', JSON.stringify(defaults().map(t => ({ ...t, hidden: true })))]) {
    assert.deepEqual(readLayout(bad), defaults());
  }
});
test('seven day comparison includes quiet days, excludes old history and handles missing data', () => {
  const cells = [90, 3, 0, 1, 0, 0, 0, 0, 2, 0, 1, 3, 0, 0, 1].map((count, day) => ({ day: String(day), count }));
  const week = compareWeeks(cells);
  assert.equal(week.change, 3);
  assert.equal(week.peak, 3);
  assert.equal(week.total, 7);
  assert.equal(compareWeeks([]).change, null);
  assert.equal(compareWeeks([]).peak, 1);
});
test('resume keeps a bookmark in the current module and never jumps past an unfinished quiz', () => {
  assert.equal(nextStep(course, 'c').lesson?.id, 'c');
  assert.equal(nextStep(course, 'd').lesson?.id, 'b');
  const ready = structuredClone(course);
  ready.modules[0].lessons.forEach(l => { l.completed = true; });
  assert.equal(nextStep(ready, 'd').quiz, true);
  assert.equal(nextStep(ready, 'd').lesson, undefined);
  ready.modules[0].quizPassed = true;
  assert.equal(nextStep(ready).lesson?.id, 'd');
});
test('quiz-only plans and unwritten modules have different next steps', () => {
  const plan = { modules: [{ lessons: [], quizCount: 5 }] } as LearningPlan;
  assert.ok(nextStep(plan).quiz);
  plan.modules[0].quizCount = 0;
  assert.equal(nextStep(plan).quiz, false);
});
test('earned XP and badges reflect saved completions and exclude empty plans', () => {
  const passed = { modules: [{ quizPassed: true, quizScore: 100, lessons: [] }] } as LearningPlan;
  const result = milestones([passed, course, { modules: [] } as LearningPlan]);
  assert.equal(result.xp, 35);
  assert.equal(result.completed, 1);
  assert.equal(result.badges.filter(b => b.count >= b.goal).length, 3);
  assert.equal(milestones([]).xp, 0);
});
