import type { ForumComment, ForumPost } from '../types';

export type Mark = { saved: boolean; following: boolean };
export type Activity = { latest: number; recent: number; participated: boolean };
export interface Hub {
  marks: Record<string, Mark>;
  activity: Record<string, Activity>;
  featured: ForumComment | null;
}
export type Feed = 'all' | 'personal' | 'trending' | 'questions' | 'saved' | 'following';
export const emptyHub: Hub = { marks: {}, activity: {}, featured: null };
export const emptyMark: Mark = { saved: false, following: false };
const week = 7 * 86400000;

export function discussionFeed(posts: ForumPost[], hub: Hub, userId: string, feed: Feed, now: number) {
  const latest = (p: ForumPost) => hub.activity[p.id]?.latest || p.createdAt;
  // Recent replies count twice. Only discussions active this week can trend.
  const rank = (p: ForumPost) => (2 * (hub.activity[p.id]?.recent || 0) + Math.max(0, p.upvotes - p.downvotes))
    / (1 + Math.max(0, now - latest(p)) / 86400000);
  const matches = posts.filter(p => {
    const mark = hub.marks[p.id] || emptyMark;
    if (feed === 'saved') return mark.saved;
    if (feed === 'following') return mark.following;
    if (feed === 'personal') return p.userId === userId || mark.following || mark.saved || hub.activity[p.id]?.participated;
    if (feed === 'questions') return /^\[Question\]/i.test(p.title) && !p.commentCount;
    if (feed === 'trending') return latest(p) >= now - week && rank(p) > 0;
    return true;
  });
  if (feed === 'trending') matches.sort((a, b) => rank(b) - rank(a) || latest(b) - latest(a));
  if (feed === 'personal') matches.sort((a, b) => latest(b) - latest(a));
  return matches;
}
