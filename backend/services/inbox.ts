// The learner Inbox: conversations (admin ↔ learner, group sends as private copies) and notices from the app.
// Rules that need no database are in inboxRules.ts.
import { v4 as uuid } from 'uuid';
import { pool } from './database';
import { pushUserEvent } from './userEvents';
import { isDemoMode } from './demo';
import { learnerConversationsAllowed } from './settings';
import { AppUser } from '../types';
import { expandCourseRecipients, NoticeType, pairKeyOf, ThreadKind } from './inboxRules';

export type View = 'inbox' | 'unread' | 'starred' | 'sent' | 'archived';
export const VIEWS: View[] = ['inbox', 'unread', 'starred', 'sent', 'archived'];

export interface ThreadSummary {
  id: string;
  kind: ThreadKind;
  noticeType: NoticeType | null;
  subject: string;
  planId: string | null;
  planTitle: string | null;
  link: string | null;
  lastMessageAt: number;
  snippet: string;
  from: { id: string | null; name: string; avatar: unknown | null };
  /** The other person in a conversation; null for notices. */
  with: { id: string; name: string; avatar: unknown | null } | null;
  starred: boolean;
  archived: boolean;
  unread: boolean;
}

export interface InboxMessage { id: string; senderId: string | null; senderName: string; senderAvatar: unknown | null; body: string; createdAt: number; mine: boolean }

const SUBJECT_MAX = 150;
const BODY_MAX = 4000;
const DAILY_STARTS = 10;
const APP_NAME = 'Learning with AI';
const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const likeEscape = (s: string) => s.replace(/[\\%_]/g, c => '\\' + c);

const SUMMARY = `SELECT t.id, t.kind, t.noticeType, t.subject, t.planId, t.link, t.lastMessageAt,
    p.lastReadAt, p.starred, p.archived, pl.title AS planTitle,
    (SELECT MAX(m.createdAt) FROM inbox_messages m WHERE m.threadId = t.id AND (m.senderId IS NULL OR m.senderId <> ?)) AS lastOtherAt,
    (SELECT m.body FROM inbox_messages m WHERE m.threadId = t.id ORDER BY m.createdAt DESC, m.id DESC LIMIT 1) AS lastBody,
    (SELECT m.senderId FROM inbox_messages m WHERE m.threadId = t.id ORDER BY m.createdAt DESC, m.id DESC LIMIT 1) AS lastSender,
    (SELECT o.userId FROM inbox_participants o WHERE o.threadId = t.id AND o.userId <> p.userId ORDER BY o.userId LIMIT 1) AS otherId
  FROM inbox_participants p
  JOIN inbox_threads t ON t.id = p.threadId
  LEFT JOIN learning_plans pl ON pl.id = t.planId
  WHERE p.userId = ?`;

const senderInfo = async (ids: (string | null)[]) => {
  const wanted = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  const map = new Map<string, { name: string; avatar: unknown }>();
  if (wanted.length) {
    const [rows]: any[] = await pool.query("SELECT id, COALESCE(NULLIF(username, ''), name) AS name, avatar FROM users WHERE id IN (?)", [wanted]);
    for (const r of rows) map.set(String(r.id), { name: String(r.name || 'A learner'), avatar: r.avatar ?? null });
  }
  return (id: string | null) => (id === null ? { name: APP_NAME, avatar: null } : map.get(id) ?? { name: 'Deleted user', avatar: null });
};

const toSummaries = async (rows: any[]): Promise<ThreadSummary[]> => {
  const who = await senderInfo(rows.flatMap(r => [r.lastSender === null ? null : String(r.lastSender), r.otherId == null ? null : String(r.otherId)]));
  return rows.map(r => {
    const planId = r.planId === null ? null : String(r.planId);
    const link = r.link === null ? null : String(r.link);
    const sender = r.lastSender === null ? null : String(r.lastSender);
    const lastReadAt = r.lastReadAt === null ? null : Number(r.lastReadAt);
    const lastOtherAt = r.lastOtherAt === null ? null : Number(r.lastOtherAt);
    return {
      id: String(r.id),
      kind: r.kind as ThreadKind,
      noticeType: (r.noticeType ?? null) as NoticeType | null,
      subject: String(r.subject),
      planId,
      planTitle: planId ? (r.planTitle ?? null) : null,
      link: !planId && link?.startsWith('/plans/') ? null : link, // the course is gone
      lastMessageAt: Number(r.lastMessageAt),
      snippet: String(r.lastBody ?? '').replace(/\s+/g, ' ').slice(0, 140),
      from: { id: sender, ...who(sender) },
      with: r.kind === 'conversation' && r.otherId != null ? { id: String(r.otherId), ...who(String(r.otherId)) } : null,
      starred: Boolean(Number(r.starred)),
      archived: Boolean(Number(r.archived)),
      unread: lastOtherAt !== null && (lastReadAt === null || lastOtherAt > lastReadAt),
    };
  });
};

export const listThreads = async (
  userId: string,
  opts: { view: View; planId?: string; q?: string; limit?: number; offset?: number },
): Promise<ThreadSummary[]> => {
  const where: string[] = [];
  const params: unknown[] = [userId, userId];
  if (opts.view === 'inbox') where.push('p.archived = 0');
  if (opts.view === 'archived') where.push('p.archived = 1');
  if (opts.view === 'starred') where.push('p.starred = 1');
  if (opts.view === 'sent') {
    where.push("t.kind = 'conversation' AND EXISTS (SELECT 1 FROM inbox_messages s WHERE s.threadId = t.id AND s.senderId = ?)");
    params.push(userId);
  }
  if (opts.planId) { where.push('t.planId = ?'); params.push(opts.planId); }
  const q = (opts.q || '').trim().slice(0, 100);
  if (q) {
    where.push('(t.subject LIKE ? OR EXISTS (SELECT 1 FROM inbox_messages b WHERE b.threadId = t.id AND b.body LIKE ?))');
    params.push(`%${likeEscape(q)}%`, `%${likeEscape(q)}%`);
  }
  const having = opts.view === 'unread' ? ' HAVING lastOtherAt IS NOT NULL AND (lastReadAt IS NULL OR lastOtherAt > lastReadAt)' : '';
  const limit = Math.min(Math.max(Number(opts.limit) || 50, 1), 100);
  const offset = Math.max(Number(opts.offset) || 0, 0);
  const [rows]: any[] = await pool.query(
    `${SUMMARY}${where.length ? ' AND ' + where.join(' AND ') : ''}${having} ORDER BY t.lastMessageAt DESC, t.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  return toSummaries(rows);
};

const summaryOf = async (userId: string, threadId: string): Promise<ThreadSummary | null> => {
  const [rows]: any[] = await pool.query(`${SUMMARY} AND t.id = ?`, [userId, userId, threadId]);
  return rows.length ? (await toSummaries(rows))[0] : null;
};

// Opening a thread reads it.
export const getThread = async (userId: string, threadId: string): Promise<{ thread: ThreadSummary; messages: InboxMessage[] } | null> => {
  const [[part]]: any[] = await pool.query('SELECT 1 FROM inbox_participants WHERE threadId = ? AND userId = ?', [threadId, userId]);
  if (!part) return null;
  await pool.query('UPDATE inbox_participants SET lastReadAt = ? WHERE threadId = ? AND userId = ?', [Date.now(), threadId, userId]);
  const thread = await summaryOf(userId, threadId);
  if (!thread) return null;
  const [rows]: any[] = await pool.query('SELECT id, senderId, body, createdAt FROM inbox_messages WHERE threadId = ? ORDER BY createdAt ASC, id ASC LIMIT 500', [threadId]);
  const who = await senderInfo(rows.map((r: any) => (r.senderId === null ? null : String(r.senderId))));
  return {
    thread,
    messages: rows.map((r: any) => {
      const sender = r.senderId === null ? null : String(r.senderId);
      const w = who(sender);
      return { id: String(r.id), senderId: sender, senderName: w.name, senderAvatar: w.avatar, body: String(r.body), createdAt: Number(r.createdAt), mine: sender === userId };
    }),
  };
};

const addMessage = async (threadId: string, senderId: string | null, body: string, at: number) => {
  const id = `im-${uuid()}`;
  await pool.query('INSERT INTO inbox_messages SET ?', [{ id, threadId, senderId, body, createdAt: at }]);
  await pool.query('UPDATE inbox_threads SET lastMessageAt = GREATEST(lastMessageAt, ?) WHERE id = ?', [at, threadId]);
  // Back in everyone else's Inbox; the sender has read their own message.
  await pool.query('UPDATE inbox_participants SET archived = 0 WHERE threadId = ? AND (? IS NULL OR userId <> ?)', [threadId, senderId, senderId]);
  if (senderId) await pool.query('UPDATE inbox_participants SET lastReadAt = ? WHERE threadId = ? AND userId = ?', [at, threadId, senderId]);
  return id;
};

const othersIn = async (threadId: string, userId: string | null): Promise<string[]> => {
  const [rows]: any[] = await pool.query('SELECT userId FROM inbox_participants WHERE threadId = ?', [threadId]);
  return rows.map((r: any) => String(r.userId)).filter((id: string) => id !== userId);
};

const isAdminId = async (id: string) => {
  const [[u]]: any[] = await pool.query('SELECT isAdmin FROM users WHERE id = ?', [id]);
  return Boolean(u && Number(u.isAdmin) === 1);
};

// Whether this learner may start a new conversation right now (the site switch and the public demo).
export const learnerCanStart = async () => !isDemoMode() && (await learnerConversationsAllowed());

// New conversations a learner started in the last 24 hours, by Compose or the old DM route.
const checkDailyStarts = async (learnerId: string) => {
  const [[n]]: any[] = await pool.query(
    "SELECT COUNT(*) AS n FROM inbox_threads WHERE kind = 'conversation' AND createdBy = ? AND createdAt > ?",
    [learnerId, Date.now() - 86_400_000],
  );
  if (Number(n.n) >= DAILY_STARTS) throw fail(429, `You can start up to ${DAILY_STARTS} conversations a day. Try again tomorrow, or reply in one you already have.`);
};

// The old DM route: a learner may always reply in an existing pair; starting one follows the Compose rules.
export const checkLearnerDm = async (learnerId: string, adminId: string) => {
  if (await pairThread(learnerId, adminId, false)) return;
  if (isDemoMode()) throw fail(403, 'Starting conversations is off in the public demo.');
  if (!(await learnerConversationsAllowed())) throw fail(403, 'Starting conversations is turned off on this site. You can still reply to messages you receive.');
  await checkDailyStarts(learnerId);
};

const courseRecipients = async (planId: string, senderId: string): Promise<string[]> => {
  const [[plan]]: any[] = await pool.query('SELECT ownerId, collaborators FROM learning_plans WHERE id = ?', [planId]);
  if (!plan) throw fail(404, 'That course was not found.');
  let collab: unknown[] = [];
  try {
    const parsed = typeof plan.collaborators === 'string' ? JSON.parse(plan.collaborators || '[]') : plan.collaborators || [];
    if (Array.isArray(parsed)) collab = parsed;
  } catch { /* ignore */ }
  const [members]: any[] = await pool.query('SELECT DISTINCT cm.userId FROM cohort_members cm JOIN cohorts c ON c.id = cm.cohortId WHERE c.planId = ?', [planId]);
  const candidates = expandCourseRecipients({
    ownerId: String(plan.ownerId),
    collaborators: collab.map(String),
    cohortMembers: members.map((m: any) => String(m.userId)),
    senderId,
  });
  if (!candidates.length) return [];
  const [existing]: any[] = await pool.query('SELECT id FROM users WHERE id IN (?)', [candidates]);
  const valid = new Set<string>(existing.map((r: any) => String(r.id)));
  return candidates.filter(id => valid.has(id));
};

export const startConversation = async (
  sender: AppUser,
  input: { to?: { userId?: unknown; cohortId?: unknown; planId?: unknown }; planId?: unknown; subject?: unknown; body?: unknown },
): Promise<{ threadIds: string[] }> => {
  const body = clean(input.body, BODY_MAX);
  if (!body) throw fail(400, 'Write a message first.');
  const subject = clean(input.subject, SUBJECT_MAX) || '(no subject)';
  const to = input.to && typeof input.to === 'object' ? input.to : {};
  const targets = (['userId', 'cohortId', 'planId'] as const).filter(k => typeof to[k] === 'string' && (to[k] as string).trim());
  if (targets.length !== 1) throw fail(400, 'Choose one person, cohort or course to send to.');
  const target = (to[targets[0]] as string).trim();

  let recipients: string[];
  let coursePlan = typeof input.planId === 'string' && input.planId.trim() ? input.planId.trim() : null;
  if (!sender.isAdmin) {
    if (isDemoMode()) throw fail(403, 'Starting conversations is off in the public demo.');
    if (!(await learnerConversationsAllowed())) throw fail(403, 'Starting conversations is turned off on this site. You can still reply to messages you receive.');
    if (targets[0] !== 'userId' || !(await isAdminId(target))) throw fail(403, 'You can message your teachers (admins) only.');
    await checkDailyStarts(sender.id);
    recipients = [target];
  } else if (targets[0] === 'userId') {
    if (target === sender.id) throw fail(400, 'You can’t send a message to yourself.');
    const [[u]]: any[] = await pool.query('SELECT id FROM users WHERE id = ?', [target]);
    if (!u) throw fail(404, 'That person was not found.');
    recipients = [target];
  } else if (targets[0] === 'cohortId') {
    const [[c]]: any[] = await pool.query('SELECT id, planId FROM cohorts WHERE id = ?', [target]);
    if (!c) throw fail(404, 'That cohort was not found.');
    const [rows]: any[] = await pool.query('SELECT userId FROM cohort_members WHERE cohortId = ?', [target]);
    recipients = rows.map((r: any) => String(r.userId)).filter((id: string) => id !== sender.id);
    coursePlan ??= c.planId ? String(c.planId) : null;
  } else {
    recipients = await courseRecipients(target, sender.id);
    coursePlan ??= target;
  }
  if (!recipients.length) throw fail(400, 'Nobody to send to yet.');
  if (coursePlan) {
    const [[p]]: any[] = sender.isAdmin
      ? await pool.query('SELECT id FROM learning_plans WHERE id = ?', [coursePlan])
      : await pool.query(
          `SELECT lp.id FROM learning_plans lp
           WHERE lp.id = ?
             AND (lp.ownerId = ?
                  OR JSON_CONTAINS(lp.collaborators, CAST(? AS JSON))
                  OR EXISTS (SELECT 1 FROM cohorts c JOIN cohort_members cm ON cm.cohortId = c.id WHERE c.planId = lp.id AND cm.userId = ?))
           LIMIT 1`,
          [coursePlan, sender.id, JSON.stringify(sender.id), sender.id],
        );
    if (!p) coursePlan = null;
  }

  // One private conversation per recipient: nobody sees who else got it.
  const threadIds: string[] = [];
  const now = Date.now();
  for (const userId of recipients) {
    const id = `it-${uuid()}`;
    await pool.query('INSERT INTO inbox_threads SET ?', [{ id, kind: 'conversation', noticeType: null, subject, planId: coursePlan, link: null, createdBy: sender.id, createdAt: now, lastMessageAt: now, pairKey: null }]);
    await pool.query('INSERT INTO inbox_participants (threadId, userId, lastReadAt) VALUES (?, ?, ?), (?, ?, NULL)', [id, sender.id, now, id, userId]);
    await addMessage(id, sender.id, body, now);
    threadIds.push(id);
  }
  pushUserEvent(recipients, 'inbox', { from: sender.username || sender.name, toast: `✉️ ${sender.username || sender.name}: ${subject}` }, sender.id);
  return { threadIds };
};

export const reply = async (userId: string, threadId: string, rawBody: unknown, actorName?: string): Promise<{ id: string; createdAt: number }> => {
  const [[t]]: any[] = await pool.query(
    'SELECT t.kind, t.subject FROM inbox_threads t JOIN inbox_participants p ON p.threadId = t.id AND p.userId = ? WHERE t.id = ?',
    [userId, threadId],
  );
  if (!t) throw fail(404, 'That conversation was not found.');
  if (t.kind !== 'conversation') throw fail(400, 'Notices can’t be replied to.');
  const body = clean(rawBody, BODY_MAX);
  if (!body) throw fail(400, 'Write a message first.');
  const at = Date.now();
  const id = await addMessage(threadId, userId, body, at);
  const others = await othersIn(threadId, userId);
  pushUserEvent(others, 'inbox', { threadId, toast: actorName ? `✉️ ${actorName}: ${t.subject}` : undefined }, userId);
  return { id, createdAt: at };
};

export const setFlags = async (userId: string, threadId: string, flags: { starred?: unknown; archived?: unknown; unread?: unknown }): Promise<boolean> => {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (typeof flags.starred === 'boolean') { sets.push('starred = ?'); params.push(flags.starred ? 1 : 0); }
  if (typeof flags.archived === 'boolean') { sets.push('archived = ?'); params.push(flags.archived ? 1 : 0); }
  if (typeof flags.unread === 'boolean') { sets.push('lastReadAt = ?'); params.push(flags.unread ? null : Date.now()); }
  if (!sets.length) throw fail(400, 'Nothing to change.');
  const [res]: any = await pool.query(`UPDATE inbox_participants SET ${sets.join(', ')} WHERE threadId = ? AND userId = ?`, [...params, threadId, userId]);
  if (!res.affectedRows) return false;
  pushUserEvent([userId], 'inbox', { threadId });
  return true;
};

export const unreadCount = async (userId: string, kind?: ThreadKind): Promise<number> => {
  const [[row]]: any[] = await pool.query(
    `SELECT COUNT(*) AS n FROM inbox_participants p
     WHERE p.userId = ?${kind === 'conversation' ? " AND EXISTS (SELECT 1 FROM inbox_threads k WHERE k.id = p.threadId AND k.kind = 'conversation')" : ''} AND EXISTS (SELECT 1 FROM inbox_messages m WHERE m.threadId = p.threadId
       AND (m.senderId IS NULL OR m.senderId <> ?) AND (p.lastReadAt IS NULL OR m.createdAt > p.lastReadAt))`,
    [userId, userId],
  );
  return Number(row.n) || 0;
};

// A notice from the app. With threadKey, later notices with the same key are added to the same thread.
export const postNotice = async (
  userId: string,
  n: { noticeType: NoticeType; subject: string; body: string; planId?: string | null; link?: string | null; senderId?: string | null; threadKey?: string },
): Promise<string> => {
  const now = Date.now();
  const subject = n.subject.slice(0, SUBJECT_MAX);
  const body = n.body.slice(0, BODY_MAX);
  const key = n.threadKey ? `notice:${userId}:${n.threadKey}` : null;
  let threadId: string | null = null;
  if (key) {
    const [[t]]: any[] = await pool.query('SELECT id FROM inbox_threads WHERE pairKey = ?', [key]);
    if (t) {
      threadId = String(t.id);
      await pool.query('UPDATE inbox_threads SET subject = ? WHERE id = ?', [subject, threadId]);
    }
  }
  if (!threadId) {
    const candidateId = `it-${uuid()}`;
    try {
      await pool.query('INSERT INTO inbox_threads SET ?', [{ id: candidateId, kind: 'notice', noticeType: n.noticeType, subject, planId: n.planId ?? null, link: n.link ?? null, createdBy: n.senderId ?? null, createdAt: now, lastMessageAt: now, pairKey: key }]);
      threadId = candidateId;
    } catch (e: any) {
      if (e?.code !== 'ER_DUP_ENTRY' || !key) throw e;
      const [[t]]: any[] = await pool.query('SELECT id FROM inbox_threads WHERE pairKey = ?', [key]);
      if (!t) throw e;
      threadId = String(t.id);
      await pool.query('UPDATE inbox_threads SET subject = ? WHERE id = ?', [subject, threadId]);
    }
    await pool.query('INSERT IGNORE INTO inbox_participants (threadId, userId, lastReadAt) VALUES (?, ?, NULL)', [threadId, userId]);
  }
  await addMessage(threadId, n.senderId ?? null, body, now);
  pushUserEvent([userId], 'inbox', { threadId, toast: `🔔 ${subject}` });
  return threadId;
};

// The "Messages with <name>" conversation between two people (what the old direct-message endpoints use).
export const pairThread = async (a: string, b: string, create = true): Promise<string | null> => {
  const key = pairKeyOf(a, b);
  const [[found]]: any[] = await pool.query('SELECT id FROM inbox_threads WHERE pairKey = ?', [key]);
  if (found) return String(found.id);
  if (!create) return null;
  const [users]: any[] = await pool.query("SELECT id, COALESCE(NULLIF(username, ''), name) AS name, isAdmin FROM users WHERE id IN (?, ?)", [a, b]);
  const byId = new Map<string, any>(users.map((u: any) => [String(u.id), u]));
  const aAdmin = Number(byId.get(a)?.isAdmin) === 1, bAdmin = Number(byId.get(b)?.isAdmin) === 1;
  const named = aAdmin !== bAdmin ? (aAdmin ? b : a) : b;
  const id = `it-${uuid()}`;
  const now = Date.now();
  let threadId = id;
  try {
    await pool.query('INSERT INTO inbox_threads SET ?', [{ id, kind: 'conversation', noticeType: null, subject: `Messages with ${byId.get(named)?.name || 'a learner'}`.slice(0, SUBJECT_MAX), planId: null, link: null, createdBy: a, createdAt: now, lastMessageAt: now, pairKey: key }]);
  } catch (e: any) {
    if (e?.code !== 'ER_DUP_ENTRY') throw e;
    const [[dup]]: any[] = await pool.query('SELECT id FROM inbox_threads WHERE pairKey = ?', [key]);
    if (!dup) throw e;
    threadId = String(dup.id);
  }
  await pool.query('INSERT IGNORE INTO inbox_participants (threadId, userId, lastReadAt) VALUES (?, ?, ?), (?, ?, NULL)', [threadId, a, now, threadId, b]);
  return threadId;
};

// Old direct-message endpoints, kept working on top of pair threads (Live Chat's private rooms use them).
export const addPairMessage = async (senderId: string, recipientId: string, body: string) => {
  const threadId = (await pairThread(senderId, recipientId))!;
  const at = Date.now();
  const id = await addMessage(threadId, senderId, body.slice(0, BODY_MAX), at);
  return { id, threadId, createdAt: at };
};

export const pairMessages = async (viewerId: string, peerId: string, since = 0) => {
  const threadId = await pairThread(viewerId, peerId, false);
  if (!threadId) return [];
  const now = Date.now();
  await pool.query('UPDATE inbox_participants SET lastReadAt = ? WHERE threadId = ? AND userId = ?', [now, threadId, viewerId]);
  const [[peer]]: any[] = await pool.query('SELECT lastReadAt FROM inbox_participants WHERE threadId = ? AND userId = ?', [threadId, peerId]);
  const peerRead = peer?.lastReadAt === null || peer?.lastReadAt === undefined ? null : Number(peer.lastReadAt);
  const [rows]: any[] = since > 0
    ? await pool.query(`SELECT m.id, m.senderId, m.body, m.createdAt, COALESCE(NULLIF(u.username, ''), u.name) AS senderName, u.avatar AS senderAvatar
        FROM inbox_messages m LEFT JOIN users u ON u.id = m.senderId WHERE m.threadId = ? AND m.createdAt > ? ORDER BY m.createdAt ASC LIMIT 200`, [threadId, since])
    : await pool.query(`SELECT * FROM (SELECT m.id, m.senderId, m.body, m.createdAt, COALESCE(NULLIF(u.username, ''), u.name) AS senderName, u.avatar AS senderAvatar
        FROM inbox_messages m LEFT JOIN users u ON u.id = m.senderId WHERE m.threadId = ? ORDER BY m.createdAt DESC LIMIT 100) AS sub ORDER BY createdAt ASC`, [threadId]);
  return rows.map((r: any) => {
    const mine = String(r.senderId) === viewerId;
    const at = Number(r.createdAt);
    return {
      id: String(r.id), senderId: String(r.senderId), recipientId: mine ? peerId : viewerId,
      senderName: r.senderName || 'Learner', senderAvatar: r.senderAvatar || 'avatar01', content: String(r.body), createdAt: at,
      readAt: mine ? (peerRead !== null && peerRead >= at ? peerRead : null) : now,
    };
  });
};

export const deleteOwnMessage = async (messageId: string, userId: string): Promise<boolean> => {
  const [res]: any = await pool.query('DELETE FROM inbox_messages WHERE id = ? AND senderId = ?', [messageId, userId]);
  return res.affectedRows > 0;
};

// Per peer: unread count and latest message, from pair threads.
export const pairStats = async (viewerId: string) => {
  const [rows]: any[] = await pool.query(
    `SELECT t.pairKey, p.lastReadAt,
       (SELECT COUNT(*) FROM inbox_messages m WHERE m.threadId = t.id AND m.senderId <> ? AND (p.lastReadAt IS NULL OR m.createdAt > p.lastReadAt)) AS unread,
       (SELECT m.createdAt FROM inbox_messages m WHERE m.threadId = t.id ORDER BY m.createdAt DESC LIMIT 1) AS lastAt,
       (SELECT m.body FROM inbox_messages m WHERE m.threadId = t.id ORDER BY m.createdAt DESC LIMIT 1) AS lastBody
     FROM inbox_participants p JOIN inbox_threads t ON t.id = p.threadId
     WHERE p.userId = ? AND t.pairKey IS NOT NULL AND t.pairKey NOT LIKE 'notice:%'`,
    [viewerId, viewerId],
  );
  const stats = new Map<string, { unread: number; lastAt: number | null; lastPreview: string | null }>();
  for (const r of rows) {
    const peer = String(r.pairKey).split('|').find(id => id !== viewerId);
    if (!peer) continue;
    stats.set(peer, { unread: Number(r.unread) || 0, lastAt: r.lastAt === null ? null : Number(r.lastAt), lastPreview: r.lastBody === null ? null : String(r.lastBody).slice(0, 90) });
  }
  return stats;
};

// Who this person can write to.
export const recipientsFor = async (user: AppUser) => {
  if (user.isAdmin) {
    const [learners]: any[] = await pool.query("SELECT id, COALESCE(NULLIF(username, ''), name) AS name FROM users WHERE id <> ? ORDER BY name LIMIT 1000", [user.id]);
    const [cohorts]: any[] = await pool.query('SELECT id, name FROM cohorts ORDER BY name LIMIT 500');
    const [courses]: any[] = await pool.query('SELECT id, title FROM learning_plans ORDER BY title LIMIT 500');
    return {
      learners: learners.map((u: any) => ({ id: String(u.id), name: String(u.name || 'A learner') })),
      cohorts: cohorts.map((c: any) => ({ id: String(c.id), name: String(c.name) })),
      courses: courses.map((c: any) => ({ id: String(c.id), title: String(c.title) })),
      canStart: true,
    };
  }
  const [admins]: any[] = await pool.query("SELECT id, COALESCE(NULLIF(username, ''), name) AS name, avatar FROM users WHERE isAdmin = 1 AND id <> ? ORDER BY name", [user.id]);
  const canStart = await learnerCanStart();
  return { admins: canStart ? admins.map((a: any) => ({ id: String(a.id), name: String(a.name || 'Admin'), avatar: a.avatar ?? null })) : [], canStart };
};
