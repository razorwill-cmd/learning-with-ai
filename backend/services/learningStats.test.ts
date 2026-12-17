import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsWork, StudiedModule, studyWeeks, upcomingReviews } from './learningStats';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const now = Date.parse('2026-12-17T03:00:00Z'); // still the evening of the 16th in Chicago
const CHICAGO = 360;

test('weeks end today, in the learner’s own time zone', () => {
  const w = studyWeeks([now, now - 6 * DAY, now - 7 * DAY, now - 200 * DAY], [now - 55 * DAY], now, CHICAGO);
  assert.equal(w.length, 8);
  assert.equal(w[7].from, '2026-12-10');
  assert.equal(w[7].lessons, 2); // today and six days ago
  assert.equal(w[6].lessons, 1);
  assert.equal(w[0].quizzes, 1); // the oldest day that counts
  assert.equal(w.reduce((n, x) => n + x.lessons, 0), 3); // nothing from before the eight weeks
  assert.equal(studyWeeks([], [], now, 0)[7].from, '2026-12-11');
});

test('a time a little ahead of the server’s clock does not break the weeks', () => {
  assert.equal(studyWeeks([now + 2 * DAY], [], now, 0).reduce((n, x) => n + x.lessons, 0), 0);
});

test('reviews are counted once: ready now, later today, or on their day', () => {
  const u = upcomingReviews([now - 9 * DAY, now, now + HOUR, now + 2 * HOUR, now + 4 * HOUR, now + 6 * DAY, now + 9 * DAY], now, CHICAGO);
  assert.equal(u.now, 2);
  assert.equal(u.laterToday, 2); // before midnight in Chicago (06:00 UTC)
  assert.deepEqual(u.days.map(d => d.due), [1, 0, 0, 0, 0, 1]);
  assert.equal(u.days[0].day, '2026-12-17');
});

const mod = (id: string, o: Partial<StudiedModule>): StudiedModule => ({ planId: 'p', planTitle: 'P', moduleId: id, moduleTitle: id, questions: 10, missed: 0, missedLesson: null, stale: [], quizReady: false, ...o });

test('the most missed module comes first, lessons to read again last, and the rest are left out', () => {
  const list = needsWork([
    mod('fine', {}),
    mod('old', { questions: 0, stale: [{ id: 'l1', title: 'One' }, { id: 'l2', title: 'Two' }] }),
    mod('few', { missed: 2, missedLesson: { id: 'l3', title: 'Three' } }),
    mod('many', { missed: 6, missedLesson: { id: 'l4', title: 'Four' }, stale: [{ id: 'l5', title: 'Five' }] }),
    mod('few of fewer', { missed: 2, questions: 3 }),
  ]);
  assert.deepEqual(list.map(x => x.moduleId), ['many', 'few of fewer', 'few', 'old']);
  assert.deepEqual([list[0].kind, list[0].lessonId], ['practice', 'l4']);
  assert.deepEqual([list[3].kind, list[3].lessonId, list[3].lessons], ['reread', 'l1', 2]);
  assert.equal(needsWork([mod('done', { quizReady: true, stale: [{ id: 'l1', title: 'One' }] })])[0].kind, 'quiz');
});
