import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemsLeft, moreTime, PlanInput, PlanItem, simulate } from './studyPlan';

const lessons = (name: string, n: number, minutes = 30): PlanItem[] =>
  Array.from({ length: n }, (_, i) => ({ kind: 'lesson', id: `${name}${i}`, title: `${name}${i}`, moduleId: 'm', moduleTitle: 'M', minutes, estimated: false }));
const input = (o: Partial<PlanInput>): PlanInput => ({ week: [30, 30, 30, 30, 30, 0, 0], weekday: 3, spentToday: 0, reviewedToday: 0, reviews: [], courses: [], ...o }); // a Thursday
const course = (id: string, n: number, target: number | null = null, minutes = 30) => ({ id, title: id, target, items: lessons(id, n, minutes) });
const ids = (p: ReturnType<typeof simulate>) => p.days.map(d => `${d.day}:${d.entries.map(e => e.id).join(',')}`);

test('days off are skipped, and the finish is the day of the last lesson', () => {
  const p = simulate(input({ courses: [course('a', 3)] }));
  assert.deepEqual(ids(p), ['0:a0', '1:a1', '4:a2']); // Thursday, Friday, Monday
  assert.deepEqual(p.courses, [{ id: 'a', finish: 4 }]);
});

test('finished work uses up today, and nothing new is added to it', () => {
  const p = simulate(input({ spentToday: 30, courses: [course('a', 2)] }));
  assert.deepEqual(p.days[0].entries, []);
  assert.deepEqual(ids(p), ['0:', '1:a0', '4:a1']);
  assert.deepEqual(simulate(input({ spentToday: 20, courses: [course('a', 1)] })).days[0].entries, []); // ten minutes left isn't worth starting
});

test('a lesson longer than the day carries on the next day', () => {
  const p = simulate(input({ courses: [course('a', 1, null, 75)] }));
  assert.deepEqual(p.days.map(d => [d.day, d.entries[0].spend, d.entries[0].before]), [[0, 30, 0], [1, 30, 30], [4, 15, 60]]);
  assert.equal(p.courses[0].finish, 4);
});

test('a day runs over a little rather than leave a few minutes of a lesson', () => {
  const p = simulate(input({ courses: [course('a', 2, null, 40)] }));
  assert.deepEqual(p.days.map(d => d.entries.map(e => e.spend)), [[40], [40]]);
});

test('courses take turns', () => {
  const p = simulate(input({ week: Array(7).fill(60), courses: [course('a', 3), course('b', 2)] }));
  assert.deepEqual(ids(p), ['0:a0,b0', '1:a1,b1', '2:a2']);
});

test('a tight target goes first, and both targets are met when there is time', () => {
  const p = simulate(input({ week: Array(7).fill(30), courses: [course('a', 5), course('b', 3, 2)] }));
  assert.deepEqual(ids(p).slice(0, 4), ['0:b0', '1:b1', '2:b2', '3:a0']);
  const two = simulate(input({ week: Array(7).fill(30), courses: [course('a', 4, 7), course('b', 3, 3), course('c', 9)] }));
  assert.ok(two.courses[0].finish! <= 7 && two.courses[1].finish! <= 3);
});

test('a target is late only when putting it first is not enough', () => {
  const others = [course('b', 20, null, 40), course('c', 20, null, 40)];
  for (let n = 1; n <= 20; n++) {
    const a = course('a', n, 13, 40);
    const alone = simulate(input({ week: Array(7).fill(45), reviews: [9, 9, 9, 9, 9, 9], courses: [a] })).courses[0].finish!;
    const shared = simulate(input({ week: Array(7).fill(45), reviews: [9, 9, 9, 9, 9, 9], courses: [...others, a] })).courses[2].finish!;
    assert.equal(shared <= 13, alone <= 13, `${n} lessons: alone ${alone}, shared ${shared}`);
  }
});

test('reviews come first, but leave half the day', () => {
  const p = simulate(input({ week: Array(7).fill(30), reviews: [100, 3], courses: [course('a', 3, null, 15)] }));
  assert.deepEqual(p.days.map(d => d.reviews), [45, 45, 13]);
  assert.deepEqual(ids(p), ['0:a0', '1:a1', '2:a2']);
  // Those already answered count towards today's half.
  assert.equal(simulate(input({ spentToday: 10, reviewedToday: 30, reviews: [70] })).days[0].reviews, 15);
});

test('reviews on a day off wait for the next study day', () => {
  const p = simulate(input({ weekday: 5, reviews: [6] })); // Saturday
  assert.deepEqual(p.days.map(d => [d.day, d.reviews]), [[0, 0], [2, 6]]);
});

test('no time, no plan and no finish', () => {
  assert.deepEqual(simulate(input({ week: Array(7).fill(0), courses: [course('a', 1)] })), { days: [], courses: [{ id: 'a', finish: null }] });
});

test('more time is the least that meets the target, and keeps days off', () => {
  const i = input({ courses: [course('a', 8, 7)] }); // 6 study days until then, 240 minutes to do
  const week = moreTime(i, 'a')!;
  assert.deepEqual(week, [45, 45, 45, 45, 45, 0, 0]);
  assert.ok(simulate({ ...i, week }).courses[0].finish! <= 7);
  assert.equal(moreTime(input({ courses: [course('a', 100, 1)] }), 'a'), null);
  assert.equal(moreTime(input({ courses: [course('a', 1, -1)] }), 'a'), null); // the date has passed
});

test('modules that are not written yet are counted, as estimates', () => {
  const l = (n: number, done: number) => Array.from({ length: n }, (_, i) => ({ id: `l${i}`, title: `L${i}`, completed: i < done }));
  const items = itemsLeft([
    { id: '1', title: 'One', passed: true, lessons: l(8, 8) },
    { id: '2', title: 'Two', passed: false, lessons: l(6, 4) },
    { id: '3', title: 'Three', passed: false, lessons: [] },
  ], 60, 7);
  assert.equal(items.length, 2 + 1 + 7 + 1);
  assert.equal(items.filter(i => i.estimated).length, 8);
  assert.deepEqual([items[2].kind, items[2].id], ['quiz', '2']);
  assert.equal(itemsLeft([{ id: '1', title: 'One', passed: false, lessons: [] }], 40, 4).length, 5);
});

test('quiz-only modules do not fabricate phantom lessons', () => {
  const items = itemsLeft([{ id: 'q1', title: 'Quiz Only', passed: false, hasQuiz: true, lessons: [] }], 40, 7);
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'quiz');
  assert.equal(items[0].estimated, false);
});

test('reviews never overflow remaining free minutes today', () => {
  // 30-min day with 25 min spent leaves 5 min = at most 15 reviews (not half the day = 45 reviews).
  const p = simulate(input({ week: Array(7).fill(30), spentToday: 25, reviewedToday: 0, reviews: [100] }));
  assert.equal(p.days[0].reviews, 15);
});

test('an already-overdue course does not starve an achievable future target', () => {
  const overdue = course('late', 4, -2, 30);
  const achievable = course('on-time', 3, 2, 30);
  const p = simulate(input({ week: Array(7).fill(30), courses: [overdue, achievable] }));
  const onTimeFinish = p.courses.find(c => c.id === 'on-time')!.finish!;
  assert.ok(onTimeFinish <= 2, `expected achievable course to finish by day 2, got day ${onTimeFinish}`);
});
