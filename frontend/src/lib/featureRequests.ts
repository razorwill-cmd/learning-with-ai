import type { ForumComment, RequestKind, RequestStatus } from '../types';

export const requestKinds: Record<RequestKind, string> = {
  module: 'AI module', feature: 'App feature', improvement: 'Improvement',
};
export const requestStatuses: Record<RequestStatus, string> = {
  open: 'Open', planned: 'Planned', 'in-progress': 'In progress', released: 'Released', 'not-planned': 'Not planned',
};
export const score = (item: ForumComment) => item.upvotes - item.downvotes;

export function groupRequests(comments: ForumComment[]) {
  const requests: ForumComment[] = [];
  const replies = new Map<string, ForumComment[]>();
  for (const item of comments) {
    const parent = item.requestInfo?.parentId;
    if (!parent) requests.push(item);
    else {
      if (!replies.has(parent)) replies.set(parent, []);
      replies.get(parent)!.push(item);
    }
  }
  return { requests, replies };
}

export function findRequests(requests: ForumComment[], filters: {
  query: string; kind: string; status: string; author: string; sort: string;
}) {
  const words = filters.query.trim().toLowerCase().split(/\s+/);
  return requests.filter(item => {
    const data = item.requestInfo;
    if (filters.kind && data?.kind !== filters.kind) return false;
    if (filters.status && (data?.status || 'open') !== filters.status) return false;
    if (filters.author && item.userId !== filters.author) return false;
    const text = [data?.title, item.content, item.userName, data?.response, data?.kind && requestKinds[data.kind]].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  }).sort((a, b) => {
    if (filters.sort === 'oldest') return a.createdAt - b.createdAt;
    if (filters.sort === 'top' && score(a) !== score(b)) return score(b) - score(a);
    return b.createdAt - a.createdAt;
  });
}

// Only suggest close title matches, without preventing a related idea from being posted.
export function similarRequests(requests: ForumComment[], title: string) {
  const words = title.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
  if (!words.length) return [];
  return requests.filter(item => {
    const candidate = (item.requestInfo?.title || item.content).toLowerCase();
    return words.every(word => candidate.includes(word));
  }).slice(0, 3);
}
