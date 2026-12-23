import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableLayout, compareWeeks, defaults, milestones, nextStep, readLayout, reorderTiles } from '../src/lib/dashboard.ts';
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

test('old dashboards retain their order and hidden mastery preference when the chart becomes independent', () => {
  const old = defaults().filter(t => t.id !== 'scores').reverse();
  const mastery = old.find(t => t.id === 'mastery')!;
  mastery.hidden = true;
  const migrated = readLayout(JSON.stringify(old));
  assert.deepEqual(migrated.slice(0, -1), old);
  assert.deepEqual(migrated.at(-1), { id: 'scores', hidden: true, wide: false });
  assert.deepEqual(availableLayout(migrated, false), old);
  migrated.at(-1)!.hidden = false;
  assert.deepEqual(readLayout(JSON.stringify(migrated)), migrated);
  const justChart = migrated.map(t => ({ ...t, hidden: t.id !== 'scores' }));
  assert.deepEqual(availableLayout(justChart, true), justChart);
  assert.ok(availableLayout(justChart, false).some(t => !t.hidden));
});

test('dragging visible dashboard cards keeps hidden slots and width choices intact', () => {
  const tiles = defaults();
  tiles[1].hidden = true;
  const moved = reorderTiles(tiles, 'today', 'courses', false);
  assert.deepEqual(moved.slice(0, 3), [tiles[2], tiles[1], tiles[0]]);
  assert.equal(moved[0].wide, true);
  assert.deepEqual(reorderTiles(moved, 'today', 'courses', false), tiles);
  assert.equal(reorderTiles(tiles, 'week', 'courses', false), tiles);
  assert.equal(reorderTiles(tiles, 'today', 'today', false), tiles);
  assert.equal(reorderTiles(tiles, 'week', 'today', true)[0].id, 'week');
  assert.equal(tiles[0].id, 'today');
});
