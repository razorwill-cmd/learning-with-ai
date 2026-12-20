import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discussionFeed } from '../src/lib/communityHub.ts';
import type { ForumPost } from '../src/types.ts';

const now = 1800000000000;
const make = (id: string, fields: Partial<ForumPost> = {}): ForumPost => ({
  id, title: '[Discussion] Plants', content: '', userId: 'other', createdAt: now,
  userVotes: {}, upvotes: 0, downvotes: 0, commentCount: 0, userName: 'Tom', userAvatar: 'avatar01', ...fields,
});
const old = make('old', { upvotes: 100, createdAt: now - 10 * 86400000 });
const question = make('question', { title: '[Question] Seeds', userId: 'me' });
const recent = make('recent', { title: '[Question] Soil', commentCount: 3 });
const voted = make('voted', { upvotes: 3, downvotes: 1 });
const posts = [old, question, recent, voted, make('other')];
const hub = {
  marks: { old: { saved: true, following: false }, voted: { following: true, saved: false } },
  activity: { recent: { recent: 3, latest: now, participated: true } }, featured: null,
};
test('trending excludes stale and inactive posts and rewards recent discussion', () => {
  assert.deepEqual(discussionFeed(posts, hub, 'me', 'trending', now), [recent, voted]);
  assert.equal(posts[0], old);
});
test('user feeds include participation, own posts, follows and bookmarks exactly once', () => {
  assert.deepEqual(discussionFeed(posts, hub, 'me', 'personal', now), [question, recent, voted, old]);
  assert.deepEqual(discussionFeed(posts, hub, 'me', 'saved', now), [old]);
  assert.deepEqual(discussionFeed(posts, hub, 'me', 'following', now), [voted]);
});
test('only questions without replies appear in the unanswered questions feed', () => {
  assert.deepEqual(discussionFeed(posts, hub, 'me', 'questions', now), [question]);
});
