// Run: docker run --rm -v "$PWD/backend:/app" -w /app node:22-bookworm-slim node -r ts-node/register --test services/inboxRules.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DmRow, expandCourseRecipients, isUnread, planDmMigration } from './inboxRules';

test('unread when never read and someone else wrote', () => {
  assert.equal(isUnread(null, 5), true);
  assert.equal(isUnread(10, 5), false);
  assert.equal(isUnread(3, null), false);
  assert.equal(isUnread(3, 4), true);
});

test('course recipients: owner, collaborators, cohort members, de-duplicated, never the sender', () => {
  assert.deepEqual(
    expandCourseRecipients({ ownerId: 'o', collaborators: ['c', 'o'], cohortMembers: ['m', 'c', 's'], senderId: 's' }),
    ['o', 'c', 'm'],
  );
  assert.deepEqual(expandCourseRecipients({ ownerId: 's', collaborators: [], cohortMembers: ['s'], senderId: 's' }), []);
});

const names = new Map([['A', 'Admin Ann'], ['L', 'Learner Lou'], ['M', 'Learner Max']]);
const admin = (id: string) => id === 'A';
let n = 0;
const newId = () => `id${++n}`;

test('no direct messages: nothing to move', () => {
  const out = planDmMigration([], names, new Map(), admin, newId);
  assert.deepEqual(out, { threads: [], participants: [], messages: [] });
});

test('a pair becomes one "Messages with" conversation with read state kept', () => {
  const rows: DmRow[] = [
    { id: 'd1', senderId: 'A', recipientId: 'L', content: 'hi', createdAt: 1, readAt: 2 },
    { id: 'd2', senderId: 'L', recipientId: 'A', content: 'yo', createdAt: 3, readAt: null },
  ];
  const out = planDmMigration(rows, names, new Map(), admin, newId);
  assert.equal(out.threads.length, 1);
  const t = out.threads[0];
  assert.equal(t.kind, 'conversation');
  assert.equal(t.noticeType, null);
  assert.equal(t.subject, 'Messages with Learner Lou');
  assert.equal(t.pairKey, 'A|L');
  assert.equal(t.lastMessageAt, 3);
  assert.equal(t.createdBy, 'A');
  assert.deepEqual(out.messages.map(m => [m.senderId, m.body, m.createdAt]), [['A', 'hi', 1], ['L', 'yo', 3]]);
  const part = (u: string) => out.participants.find(p => p.userId === u)!;
  assert.equal(part('L').lastReadAt, 2);
  assert.equal(part('A').lastReadAt, null);
});

test('a cohort-tagged message becomes a cohort notice for its recipient only', () => {
  const rows: DmRow[] = [{ id: 'd1', senderId: 'A', recipientId: 'L', content: '[[cohort:p1]] Keep going', createdAt: 5, readAt: 6 }];
  const out = planDmMigration(rows, names, new Map([['p1', 'Rust']]), admin, newId);
  assert.equal(out.threads.length, 1);
  const t = out.threads[0];
  assert.equal(t.kind, 'notice');
  assert.equal(t.noticeType, 'cohort');
  assert.equal(t.subject, 'Cohort reminder: Rust');
  assert.equal(t.planId, 'p1');
  assert.equal(t.link, '/plans/p1');
  assert.equal(t.pairKey, null);
  assert.deepEqual(out.messages.map(m => [m.senderId, m.body]), [['A', 'Keep going']]);
  assert.deepEqual(out.participants.map(p => [p.userId, p.lastReadAt]), [['L', 6]]);
});

test('a cohort notice whose course is gone has no course or link', () => {
  const rows: DmRow[] = [{ id: 'd1', senderId: 'A', recipientId: 'L', content: '[[cohort:gone]] Hi', createdAt: 5, readAt: null }];
  const t = planDmMigration(rows, names, new Map(), admin, newId).threads[0];
  assert.equal(t.subject, 'Cohort reminder');
  assert.equal(t.planId, null);
  assert.equal(t.link, null);
});

test('every message is moved exactly once', () => {
  const rows: DmRow[] = [
    { id: 'd1', senderId: 'A', recipientId: 'L', content: 'a', createdAt: 1, readAt: null },
    { id: 'd2', senderId: 'A', recipientId: 'M', content: 'b', createdAt: 2, readAt: null },
    { id: 'd3', senderId: 'A', recipientId: 'L', content: '[[cohort:p1]] c', createdAt: 3, readAt: null },
    { id: 'd4', senderId: 'L', recipientId: 'A', content: 'd', createdAt: 4, readAt: 5 },
  ];
  const out = planDmMigration(rows, names, new Map([['p1', 'Rust']]), admin, newId);
  assert.equal(out.messages.length, rows.length);
  assert.equal(out.threads.length, 3);
  assert.equal(out.threads.find(t => t.pairKey === 'A|M')!.subject, 'Messages with Learner Max');
});

test('two learners or two admins: named after the first message’s recipient', () => {
  const rows: DmRow[] = [{ id: 'd1', senderId: 'M', recipientId: 'L', content: 'x', createdAt: 1, readAt: null }];
  assert.equal(planDmMigration(rows, names, new Map(), admin, newId).threads[0].subject, 'Messages with Learner Lou');
});

test('long course titles and names never exceed the 150-character subject', () => {
  const long = 'T'.repeat(300);
  const rows: DmRow[] = [
    { id: 'd1', senderId: 'A', recipientId: 'L', content: '[[cohort:p1]] go', createdAt: 1, readAt: null },
    { id: 'd2', senderId: 'A', recipientId: 'X', content: 'hi', createdAt: 2, readAt: null },
  ];
  const out = planDmMigration(rows, new Map([...names, ['X', 'N'.repeat(300)]]), new Map([['p1', long]]), admin, newId);
  assert.equal(out.threads.length, 2);
  for (const t of out.threads) assert.ok(t.subject.length <= 150, `${t.subject.length}`);
});
