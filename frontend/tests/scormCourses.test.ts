import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterScormCourses, orderScormCourses, scormDueSoon, scormToDo } from '../src/lib/scormCourses.ts';
import type { ScormPackageSummary } from '../src/services/db.ts';

const now = Date.UTC(2026, 11, 19);
const week = 7 * 86400_000;
const course = (title: string, myStatus: string, dueAt?: number | null, myLastSavedAt: number | null = null): ScormPackageSummary => ({
  id: title, title, version: '2004', launchFile: 'index.html', fileCount: 1, sizeBytes: 100, createdAt: now,
  myStatus, myLastSavedAt, myScore: null, cohort: dueAt === undefined ? null : { id: '1', name: 'Winter class', dueAt },
});
const list = [
  course('Course 10', 'passed', now - week, now - 200),
  course('Course 2', 'not attempted'),
  course('Practice', 'browsed', null, now),
  course('First aid', 'failed', now - 1, now - 300),
  course('Orientation', 'incomplete', now + week, now - 100),
  course('Graduation', 'completed', now),
  course('Lab', 'not attempted', now + week + 1),
  course('Induction', 'not attempted', now),
];
const titles = (items: ScormPackageSummary[]) => items.map(p => p.title);

test('dashboard, library and sidebar agree on assignments, boundary dates and retries', () => {
  assert.equal(scormToDo(list), 5);
  assert.deepEqual(scormDueSoon(list, now), { count: 3, overdue: 1 });
  assert.deepEqual(titles(filterScormCourses(list, 'soon', '', now)), ['First aid', 'Orientation', 'Induction']);
  assert.deepEqual(titles(filterScormCourses(list, 'overdue', '', now)), ['First aid']);
  assert.deepEqual(titles(filterScormCourses(list, 'overdue', '', now + 1)), ['First aid', 'Induction']);
  assert.deepEqual(titles(filterScormCourses(list, 'done', '', now)), ['Course 10', 'Graduation']);
});

test('search by title or cohort combines with status without treating an unassigned course as assigned', () => {
  assert.deepEqual(titles(filterScormCourses(list, 'active', '  WINTER  ', now)), ['Practice', 'Orientation']);
  assert.deepEqual(titles(filterScormCourses(list, 'assigned', 'course', now)), []);
  assert.deepEqual(titles(filterScormCourses(list, 'new', 'cOuRse', now)), ['Course 2']);
  assert.deepEqual(titles(filterScormCourses(list, 'failed', '', now)), ['First aid']);
});

test('priority and last saved put undated ties in server order, without changing the shared list', () => {
  const before = titles(list);
  assert.deepEqual(titles(orderScormCourses(list)), ['First aid', 'Induction', 'Orientation', 'Lab', 'Course 2', 'Practice', 'Course 10', 'Graduation']);
  assert.deepEqual(titles(orderScormCourses(list, 'recent')), ['Practice', 'Orientation', 'Course 10', 'First aid', 'Course 2', 'Graduation', 'Lab', 'Induction']);
  assert.deepEqual(titles(orderScormCourses(list, 'title')).slice(0, 2), ['Course 2', 'Course 10']);
  assert.equal(orderScormCourses([...list, { ...list[1], createdAt: now + 1 }], 'newest')[0].createdAt, now + 1);
  assert.deepEqual(titles(list), before);
});
