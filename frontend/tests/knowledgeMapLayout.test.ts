import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutCourses, layoutModules, wrapText } from '../src/lib/knowledgeMapLayout.ts';

const measure = (s: string, size: number) => [...s].length * size * 0.55;
const strength = 'unstarted' as const;
const course = (id: string, modules: number, concepts: number): any => ({
  id, title: `Course ${id} with a name long enough to need more than one line on a card`, percent: 10, next: { kind: 'lesson', id: 'l', title: 'A lesson', moduleId: `${id}m0` },
  modules: Array.from({ length: modules }, (_, i) => ({ id: `${id}m${i}`, title: `Module ${i} about several things at once`, lessonsDone: 0, lessonsTotal: i ? 0 : 3, passed: false, open: !i, strength })),
  concepts: Array.from({ length: concepts }, (_, i) => ({ id: `${id}:${i}`, label: `Concept number ${i} ${'long '.repeat(i % 9)}`, moduleId: `${id}m${i % 3 ? 0 : modules - 1}`, lessonId: `l${i % 3}`, lessonTitle: 'Lesson', strength })),
});
const apart = (boxes: { x: number; y: number; w: number; h: number }[], width: number) => boxes.forEach((a, i) => {
  assert.ok(a.x >= 0 && a.x + a.w <= width + 0.01);
  for (const b of boxes.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
});

test('text wraps between words, and only what is left over is cut', () => {
  const m = (s: string) => [...s].length;
  assert.deepEqual(wrapText('one two three', 8, 2, 1, 1, m), ['one two', 'three']);
  assert.deepEqual(wrapText('one two three four five', 8, 2, 1, 1, m), ['one two', 'three…']);
  assert.deepEqual(wrapText('기억강도와망각곡선', 5, 2, 1, 1, m), ['기억강도와', '망각곡선']);
  assert.deepEqual(wrapText('', 5, 2, 1, 1, m), []);
});

for (const width of [300, 560, 900, 1500]) {
  test(`at ${width}px nothing overlaps or is left out`, () => {
    const courses = [course('a', 12, 70), course('b', 1, 0), course('c', 40, 3), course('d', 0, 0)];
    const all = layoutCourses(courses, width, measure);
    apart(all.cards, width);
    for (const c of all.cards) {
      assert.equal(c.dots.length, c.course.modules.length);
      for (const d of c.dots) assert.ok(d.x - 11 >= c.x && d.x + 11 <= c.x + c.w && d.y + 11 < c.footY - 10 && d.y - 11 > c.barY);
    }
    const one = layoutModules(courses[0], width, measure);
    apart(one.boxes, width);
    assert.equal(one.boxes.flatMap(b => b.rows).length, 70);
    assert.equal(one.arrows.length, 11);
    assert.equal(one.boxes.filter(b => b.next).length, 1);
    for (const b of one.boxes) for (const r of b.rows) assert.ok(r.y > b.subY && r.y + r.h <= b.y + b.h);
  });
}
