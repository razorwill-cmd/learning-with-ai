import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterLearners, finished, learnerRows, matches, reportCsv, step } from '../src/lib/cohortAnalytics.ts';

const accounts = ['Alex', 'Robin', 'Casey', 'Staff'].map(name => ({
  id: name, name, email: name.toLowerCase() + '@example.invalid', isAdmin: name === 'Staff',
}));
const member = (userId: string, score: number | null, status: 'completed' | 'overdue' | 'not_started') => ({
  userId, name: userId, email: userId + '@example.invalid', avgScore: score, status, percent: score,
  lastActivityAt: score == null ? null : 9000, needsRetry: score === 0, lessonsDone: 0, lessonsTotal: 0,
  quizzesPassed: Number(status === 'completed'), modulesTotal: 1, scormStatus: null, nextModule: null,
});
const course = { name: 'Spring', id: 'one', planId: 'p', planTitle: 'Data, analysis', dueAt: null, createdAt: 1,
  members: [member('Alex', 0, 'overdue'), member('Robin', 80, 'completed')] };
const groups = [course, { ...course, id: 'two', name: 'Second' },
  { ...course, id: 'three', planId: 'other', members: [member('Alex', 90, 'completed')] }];
const rows = learnerRows(accounts, groups);

test('one person per row and one grade per course even with multiple deadlines', () => {
  assert.equal(rows.length, 3);
  const alex = rows[0];
  assert.equal(alex.assignments.length, 3);
  assert.equal(alex.completed, 1);
  assert.equal(alex.overdue, 2);
  assert.equal(alex.score, 45);
  assert.equal(alex.latest, 9000);
  assert.ok(matches(alex, 'overdue') && matches(alex, 'retry'));
  assert.ok(finished(rows[1]));
  assert.ok(!finished(rows[2]) && matches(rows[2], 'unassigned'));
});
test('single cohort, empty cohort, missing score and zero score stay distinct', () => {
  const selected = learnerRows(accounts, groups, 'one');
  assert.equal(selected.length, 2);
  assert.equal(selected[0].score, 0);
  assert.equal(rows[2].score, null);
  assert.equal(learnerRows(accounts, [{ ...course, members: [] }], 'one').length, 0);
  assert.deepEqual(filterLearners(rows, '  ALEX@ ', 'retry', 'name'), [rows[0]]);
  assert.deepEqual(filterLearners(rows, '', 'all', 'score').map(r => r.score), [45, 80, null]);
});
test('CSV escapes formulas, commas and quotes and includes unassigned learners', () => {
  const result = reportCsv([{ ...rows[0], name: ' =1+1' }, { ...rows[2], name: 'Sam "Q"' }], new Map());
  assert.equal(result.split('\r\n').length, 5);
  assert.ok(result.includes("' =1+1,"));
  assert.ok(result.includes('"Data, analysis"'));
  assert.ok(result.includes('"Sam ""Q"""'));
  assert.ok(result.includes(',Unassigned,'));
});
test('standalone quizzes, ungenerated lessons and failed SCORM packages suggest different steps', () => {
  const m = member('Robin', null, 'not_started');
  const nextModule = { position: 1, title: 'Trees', done: 0, total: 0, hasQuiz: true };
  assert.equal(step({ ...m, nextModule }), 'Take quiz · Trees');
  assert.equal(step({ ...m, nextModule: { ...nextModule, hasQuiz: false } }), 'Start module · Trees');
  assert.equal(step({ ...m, scormStatus: 'failed', needsRetry: true }), 'Retry SCORM assessment');
});
