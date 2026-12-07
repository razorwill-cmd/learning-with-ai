// Inbox rules that need no database: unread, who a course-wide message goes to, and how old direct messages
// become Inbox threads. Unit-tested in inboxRules.test.ts.

export type ThreadKind = 'conversation' | 'notice';
export type NoticeType = 'grade' | 'invitation' | 'cohort';

export const COHORT_TAG = /^\[\[cohort:([^\]]+)\]\]\s*/;

// Unread: someone else wrote after I last read (or I never read it).
export const isUnread = (lastReadAt: number | null, lastOtherMessageAt: number | null): boolean =>
  lastOtherMessageAt !== null && (lastReadAt === null || lastOtherMessageAt > lastReadAt);

// Everyone in a course: the owner, its collaborators and the members of its cohorts, once each, never the sender.
export const expandCourseRecipients = (input: { ownerId: string; collaborators: string[]; cohortMembers: string[]; senderId: string }): string[] => {
  const out: string[] = [];
  for (const id of [input.ownerId, ...input.collaborators, ...input.cohortMembers]) {
    if (id && id !== input.senderId && !out.includes(id)) out.push(id);
  }
  return out;
};

export const pairKeyOf = (a: string, b: string) => [a, b].sort().join('|');

export interface DmRow { id: string; senderId: string; recipientId: string; content: string; createdAt: number; readAt: number | null }
export interface ThreadRec {
  id: string; kind: ThreadKind; noticeType: NoticeType | null; subject: string; planId: string | null; link: string | null;
  createdBy: string | null; createdAt: number; lastMessageAt: number; pairKey: string | null;
}
export interface PartRec { threadId: string; userId: string; lastReadAt: number | null }
export interface MsgRec { id: string; threadId: string; senderId: string | null; body: string; createdAt: number }

// Old direct messages → Inbox. Each pair of people becomes one "Messages with <name>" conversation; each
// cohort-tagged message becomes a cohort notice for its recipient, sent by the admin who sent it. Nothing is dropped.
export const planDmMigration = (
  rows: DmRow[],
  names: Map<string, string>,
  planTitles: Map<string, string>,
  isAdmin: (id: string) => boolean,
  newId: () => string,
): { threads: ThreadRec[]; participants: PartRec[]; messages: MsgRec[] } => {
  const threads: ThreadRec[] = [], participants: PartRec[] = [], messages: MsgRec[] = [];
  const pairs = new Map<string, { thread: ThreadRec; read: Map<string, number | null> }>();
  const sorted = [...rows].sort((x, y) => x.createdAt - y.createdAt);
  const name = (id: string) => names.get(id) || 'a learner';

  for (const r of sorted) {
    const tag = r.content.match(COHORT_TAG);
    if (tag) {
      const title = planTitles.get(tag[1]);
      const t: ThreadRec = {
        id: newId(), kind: 'notice', noticeType: 'cohort', subject: (title ? `Cohort reminder: ${title}` : 'Cohort reminder').slice(0, 150),
        planId: title ? tag[1] : null, link: title ? `/plans/${tag[1]}` : null, createdBy: r.senderId,
        createdAt: r.createdAt, lastMessageAt: r.createdAt, pairKey: null,
      };
      threads.push(t);
      participants.push({ threadId: t.id, userId: r.recipientId, lastReadAt: r.readAt });
      messages.push({ id: newId(), threadId: t.id, senderId: r.senderId, body: r.content.replace(COHORT_TAG, ''), createdAt: r.createdAt });
      continue;
    }
    const key = pairKeyOf(r.senderId, r.recipientId);
    let pair = pairs.get(key);
    if (!pair) {
      // Named after the learner in an admin↔learner pair; otherwise after the first message's recipient.
      const named = isAdmin(r.senderId) !== isAdmin(r.recipientId) ? (isAdmin(r.senderId) ? r.recipientId : r.senderId) : r.recipientId;
      const thread: ThreadRec = {
        id: newId(), kind: 'conversation', noticeType: null, subject: `Messages with ${name(named)}`.slice(0, 150), planId: null, link: null,
        createdBy: r.senderId, createdAt: r.createdAt, lastMessageAt: r.createdAt, pairKey: key,
      };
      pair = { thread, read: new Map([[r.senderId, 0], [r.recipientId, 0]]) };
      pairs.set(key, pair);
      threads.push(thread);
    }
    pair.thread.lastMessageAt = r.createdAt;
    messages.push({ id: newId(), threadId: pair.thread.id, senderId: r.senderId, body: r.content, createdAt: r.createdAt });
    // A person has read the pair up to the latest readAt of messages to them; one unread message means unread.
    const prev = pair.read.get(r.recipientId);
    pair.read.set(r.recipientId, r.readAt === null || prev === null ? null : Math.max(prev ?? 0, r.readAt));
  }
  for (const { thread, read } of pairs.values()) {
    for (const [userId, at] of read) participants.push({ threadId: thread.id, userId, lastReadAt: at === 0 ? thread.lastMessageAt : at });
  }
  return { threads, participants, messages };
};
