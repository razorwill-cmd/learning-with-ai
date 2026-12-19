import { pool } from './database';
import { unreadCount } from './inbox';
import { localDay } from './activity';

export type NotificationKind = 'dm' | 'invitation' | 'forum_reply' | 'review' | 'weak_spots' | 'planner';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  to: string;
  createdAt: number;
  urgent?: boolean;
}

export const getNotificationsForUser = async (userId: string, tz = 0): Promise<AppNotification[]> => {
  const now = Date.now();
  const fourteenDaysAgo = now - 14 * 86_400_000;
  const items: AppNotification[] = [];

  // 1. Unread Inbox conversations and notices
  try {
    const count = await unreadCount(userId);
    if (count > 0) {
      const [[latest]]: any[] = await pool.query(
        `SELECT MAX(m.createdAt) AS at FROM inbox_messages m JOIN inbox_participants p ON p.threadId = m.threadId
         WHERE p.userId = ? AND (m.senderId IS NULL OR m.senderId <> ?) AND (p.lastReadAt IS NULL OR m.createdAt > p.lastReadAt)`,
        [userId, userId],
      );
      items.push({
        id: `inbox:${latest?.at || now}`,
        kind: 'dm',
        title: `${count} unread in your Inbox`,
        body: 'Messages and notices from your teachers and courses.',
        to: '/inbox',
        createdAt: Number(latest?.at) || now,
        urgent: true,
      });
    }
  } catch { /* inbox tables may not exist on older DBs */ }

  // 1b. Live or upcoming conference meetings (within next 48 hours; respects private invites)
  try {
    const horizon = now + 48 * 3_600_000;
    const [meetRows]: any[] = await pool.query(
      `SELECT m.id, m.title, m.description, m.scheduledAt, m.status, m.createdByName
       FROM live_meetings m
       WHERE (m.status = 'live' OR (m.status = 'scheduled' AND m.scheduledAt >= ? AND m.scheduledAt <= ?))
         AND (m.isPrivate = 0 OR m.createdBy = ? OR EXISTS (SELECT 1 FROM live_meeting_invites i WHERE i.meetingId = m.id AND i.userId = ?))
       ORDER BY FIELD(m.status, 'live', 'scheduled'), m.scheduledAt ASC
       LIMIT 5`,
      [now - 3_600_000, horizon, userId, userId],
    );
    for (const m of meetRows) {
      const isLive = m.status === 'live';
      const when = new Date(Number(m.scheduledAt)).toLocaleString('en-US', {
        weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
      });
      items.push({
        id: `meet:${m.id}:${m.status}`,
        kind: 'dm',
        title: isLive ? `Live Meet now: ${m.title}` : `Upcoming Meet: ${m.title}`,
        body: isLive
          ? `Hosted by ${m.createdByName}. Join the conference room now.`
          : `${when} · Hosted by ${m.createdByName}${m.description ? ` — ${String(m.description).slice(0, 70)}` : ''}`,
        to: '/live-chat',
        createdAt: isLive ? now : Number(m.scheduledAt) || now,
        urgent: isLive,
      });
    }
  } catch { /* live_meetings table may not exist yet */ }

  // 2. Pending course collaboration invitations
  try {
    const [invRows]: any[] = await pool.query(
      `SELECT i.id, p.title AS planTitle, COALESCE(NULLIF(inv.username, ''), inv.name, 'a learner') AS inviterName, i.createdAt
       FROM invitations i
       JOIN users me ON LOWER(me.email) = LOWER(i.inviteeEmail) AND me.id = ?
       JOIN learning_plans p ON p.id = i.planId
       LEFT JOIN users inv ON inv.id = i.inviterId
       WHERE i.status = 'pending'
       ORDER BY i.createdAt DESC
       LIMIT 10`,
      [userId],
    );
    for (const r of invRows) {
      items.push({
        id: `inv:${r.id}`,
        kind: 'invitation',
        title: `Course invitation from ${r.inviterName || 'a learner'}`,
        body: `Invited you to collaborate on "${r.planTitle || 'a course'}"`,
        to: '/invitations',
        createdAt: Number(r.createdAt) || now,
        urgent: true,
      });
    }
  } catch { /* ignore */ }

  // 2b. Recent cohort course assignments (last 14 days)
  try {
    const [cohRows]: any[] = await pool.query(
      `SELECT c.id, c.name, c.planId, c.dueAt, cm.addedAt, lp.title AS planTitle
       FROM cohort_members cm
       JOIN cohorts c ON c.id = cm.cohortId
       JOIN learning_plans lp ON lp.id = c.planId
       WHERE cm.userId = ? AND cm.addedAt >= ?
       ORDER BY cm.addedAt DESC
       LIMIT 8`,
      [userId, fourteenDaysAgo],
    );
    for (const r of cohRows) {
      const dueStr = r.dueAt
        ? ` · Due ${new Date(Number(r.dueAt)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
        : '';
      items.push({
        id: `cohort:${r.id}:${r.addedAt}`,
        kind: 'invitation',
        title: `Cohort assigned: ${r.name}`,
        body: `Course "${r.planTitle}" is ready on your Dashboard${dueStr}.`,
        to: `/plans/${r.planId}`,
        createdAt: Number(r.addedAt) || now,
        urgent: true,
      });
    }
  } catch { /* ignore */ }

  // 3. Recent forum replies on posts authored by this user
  try {
    const [replyRows]: any[] = await pool.query(
      `SELECT c.id, c.postId, c.content, c.createdAt,
              COALESCE(NULLIF(u.username, ''), c.userName, 'Someone') AS authorName,
              p.title AS postTitle
       FROM forum_comments c
       JOIN forum_posts p ON p.id = c.postId
       LEFT JOIN users u ON u.id = c.userId
       WHERE p.userId = ? AND c.userId != ? AND c.createdAt >= ?
       ORDER BY c.createdAt DESC
       LIMIT 8`,
      [userId, userId, fourteenDaysAgo],
    );
    for (const r of replyRows) {
      const cleanPostTitle = String(r.postTitle || 'your discussion').replace(/^\[[^\]]+\]\s*/, '');
      items.push({
        id: `reply:${r.id}`,
        kind: 'forum_reply',
        title: `${r.authorName} replied to "${cleanPostTitle.slice(0, 50)}"`,
        body: String(r.content || '').slice(0, 110),
        to: `/forum/${r.postId}`,
        createdAt: Number(r.createdAt) || now,
      });
    }
  } catch { /* ignore */ }

  // 4. Spaced repetition review cards & flashcards due now (scoped to accessible courses)
  const userJson = JSON.stringify(userId);
  try {
    const [[dueRow]]: any[] = await pool.query(
      `SELECT COUNT(*) AS cnt, MAX(c.dueAt) AS latestDue
       FROM review_cards c
       JOIN plan_modules m ON m.id = c.moduleId
       JOIN learning_plans p ON p.id = m.planId
       WHERE c.userId = ? AND c.dueAt <= ?
         AND (p.ownerId = ? OR JSON_CONTAINS(p.collaborators, CAST(? AS JSON)))`,
      [userId, now, userId, userJson],
    );
    const [[fcRow]]: any[] = await pool.query(
      'SELECT COUNT(*) AS cnt, MAX(dueAt) AS latestDue FROM flashcards WHERE userId = ? AND dueAt <= ?',
      [userId, now],
    ).catch(() => [[{ cnt: 0, latestDue: null }]]);
    const due = (Number(dueRow?.cnt) || 0) + (Number(fcRow?.cnt) || 0);
    if (due > 0) {
      const dayBucket = localDay(tz, now);
      const latestDue = Math.max(Number(dueRow?.latestDue) || 0, Number(fcRow?.latestDue) || 0) || now;
      items.push({
        id: `review:${dayBucket}:${due}`,
        kind: 'review',
        title: `${due} ${due === 1 ? 'item' : 'items'} ready for Today’s Review`,
        body: 'Quick spaced-repetition session to lock in what you learned.',
        to: '/review',
        createdAt: latestDue,
      });
    }
  } catch { /* ignore */ }

  // 5. Weak spots needing adaptive remediation (scoped to accessible courses)
  try {
    const [[weakRow]]: any[] = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM review_cards c
       JOIN plan_modules m ON m.id = c.moduleId
       JOIN learning_plans p ON p.id = m.planId
       WHERE c.userId = ? AND c.lapses > 0 AND c.stage < 2
         AND (p.ownerId = ? OR JSON_CONTAINS(p.collaborators, CAST(? AS JSON)))`,
      [userId, userId, userJson],
    );
    const weak = Number(weakRow?.cnt || 0);
    if (weak > 0) {
      const dayBucket = localDay(tz, now);
      items.push({
        id: `weak:${dayBucket}:${weak}`,
        kind: 'weak_spots',
        title: `${weak} weak ${weak === 1 ? 'spot' : 'spots'} waiting`,
        body: 'Try an Adaptive AI mini-lesson to clear missed quiz questions.',
        to: '/weak-spots',
        createdAt: now - 1000,
      });
    }
  } catch { /* ignore */ }

  // 6. Study Planner targets within 7 days, for accessible courses not finished yet
  try {
    const [schedRows]: any[] = await pool.query(
      `SELECT s.planId, s.targetDate, s.updatedAt, p.title
       FROM study_schedules s
       JOIN learning_plans p ON p.id = s.planId
       WHERE s.userId = ? AND s.targetDate <> ''
         AND (p.ownerId = ? OR JSON_CONTAINS(p.collaborators, CAST(? AS JSON)))
         AND EXISTS (SELECT 1 FROM plan_modules m LEFT JOIN quiz_progress q ON q.moduleId = m.id AND q.userId = s.userId
                     WHERE m.planId = s.planId AND COALESCE(q.passed, FALSE) = FALSE)
       ORDER BY s.targetDate ASC
       LIMIT 5`,
      [userId, userId, userJson],
    );
    const todayStr = localDay(tz, now);
    const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
    for (const r of schedRows) {
      const targetMs = Date.parse(`${r.targetDate}T00:00:00Z`);
      if (!Number.isFinite(targetMs)) continue;
      const daysLeft = Math.round((targetMs - todayMs) / 86_400_000);
      if (daysLeft <= 7) {
        items.push({
          id: `planner:${r.planId}:${todayStr}`,
          kind: 'planner',
          title: daysLeft <= 0 ? `Target date reached: ${r.title}` : `${daysLeft}d left for "${r.title}"`,
          body: `Scheduled target date is ${r.targetDate}. See today’s plan in Study Planner.`,
          to: '/planner',
          createdAt: Number(r.updatedAt) || now,
        });
      }
    }
  } catch { /* ignore */ }

  items.sort((a, b) => {
    if (Boolean(b.urgent) !== Boolean(a.urgent)) return b.urgent ? 1 : -1;
    return b.createdAt - a.createdAt;
  });

  return items.slice(0, 25);
};
