import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupRequests, findRequests, similarRequests } from '../src/lib/featureRequests.ts';
import type { ForumComment } from '../src/types.ts';

const request = (id: string, fields: Partial<ForumComment>): ForumComment => ({
  id, userId: 'learner', userName: 'Casey', userAvatar: 'avatar01', postId: 'static-request-post',
  createdAt: 1, content: 'Please add practice labs', upvotes: 0, downvotes: 0, userVotes: {}, ...fields,
});
const old = request('original', { upvotes: 3, downvotes: 1 });
const planned = request('planned', { userId: 'other', createdAt: 2, upvotes: 3,
  requestInfo: { title: 'Interactive SQL lessons', kind: 'module', status: 'planned', response: 'Coming this spring' } });
const reply = request('reply', { requestInfo: { parentId: 'original' } });
const filters = { query: '', kind: '', status: '', author: '', sort: 'top' };
test('legacy suggestions stay open and discussion replies stay under their request', () => {
  const { requests, replies } = groupRequests([reply, old, planned]);
  assert.deepEqual(replies.get('original'), [reply]);
  assert.deepEqual(findRequests(requests, filters), [planned, old]);
  assert.deepEqual(findRequests(requests, { ...filters, status: 'open', author: 'learner' }), [old]);
  assert.deepEqual(requests, [old, planned]);
});
test('combined filters include admin notes and suggest existing ideas without altering the list', () => {
  assert.deepEqual(findRequests([old, planned], { ...filters, query: ' Spring SQL ', kind: 'module' }), [planned]);
  assert.deepEqual(findRequests([old, planned], { ...filters, status: 'released' }), []);
  assert.deepEqual(similarRequests([old, planned], 'SQL lessons'), [planned]);
  assert.deepEqual(similarRequests([old, planned], 'Practice labs'), [old]);
  assert.deepEqual(similarRequests([old, planned], '   '), []);
});
