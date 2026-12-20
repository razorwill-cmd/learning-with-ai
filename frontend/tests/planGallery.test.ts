import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availability, describePlan, findShares } from '../src/lib/planGallery.ts';
import type { ForumComment } from '../src/types.ts';

const item = (id: string, props: Partial<ForumComment>): ForumComment => ({
  id, userId: '1', userName: 'Alex', userAvatar: 'avatar01', postId: 'static-share-plan-post',
  upvotes: 1, downvotes: 0, userVotes: {}, createdAt: 1, sharedPlanTitle: 'Ocean science', content: '', ...props,
});
const filters = { query: '', type: '', author: '', sort: 'top' };
const course = item('a', { sharedAsCopy: true, sharedPlanToken: 'token', sharedPlanDescription: 'Open water', content: 'For beginners' });
const topic = item('b', { sharedPlanTopic: 'Ecology', userId: '2', createdAt: 2, upvotes: 9, downvotes: 9 });
const closed = item('c', { sharedAsCopy: true, sharedPlanToken: null, isPlanOfTheWeek: true });
const items = [topic, course, closed];

test('active links, revoked links, legacy topics and comments stay distinct', () => {
  assert.deepEqual(items.map(availability), ['topic', 'copy', 'closed']);
  assert.equal(availability(item('old', { sharedPlanTitle: undefined })), 'note');
  assert.deepEqual(findShares(items, { ...filters, type: 'copy' }), [course]);
  assert.deepEqual(findShares(items, { ...filters, type: 'closed' }), [closed]);
});
test('search combines title, summary, topic, author and recommendations with visibility filters', () => {
  assert.deepEqual(findShares(items, { ...filters, query: 'beginners ALEX water Ocean' }), [course]);
  assert.deepEqual(findShares(items, { ...filters, query: 'Ecology', author: '1' }), []);
  assert.deepEqual(findShares(items, { ...filters, query: 'Ecology', author: '2' }), [topic]);
});
test('feature stays first, sorting uses net votes and never mutates the original list', () => {
  assert.deepEqual(findShares(items, filters), [closed, course, topic]);
  assert.deepEqual(findShares(items, { ...filters, sort: 'newest' }), [closed, topic, course]);
  assert.deepEqual(findShares(items, { ...filters, sort: 'oldest' }), [closed, course, topic]);
  assert.equal(items[0], topic);
});
test('outline uses only counts and module titles', () => {
  const modules = ['Tides', 'Reefs', 'Waves', 'Depth'].map(title => ({ id: title, title, description: 'Private', lessons: [] }));
  assert.equal(describePlan({ modules }), '4 modules — Tides · Reefs · Waves…');
  assert.equal(describePlan({ modules: modules.slice(0, 1) }), '1 module — Tides');
});
