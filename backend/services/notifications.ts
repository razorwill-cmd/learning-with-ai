import { pool } from './database';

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

export const getNotificationsForUser = async (userId: string): Promise<AppNotification[]> => {
  const now = Date.now();
  const fourteenDaysAgo = now - 14 * 86_400_000;
  const items: AppNotification[] = [];

  // 1. Unread private Direct Messages (grouped by sender)
  try {
    const [dmRows]: any[] = await pool.query(
      `SELECT dm.senderId,
              COALESCE(NULLIF(u.username, ''), u.name, 'A learner') AS senderName,
              COUNT(*) AS cnt,
              MAX(dm.createdAt) AS lastAt,
              SUBSTRING_INDEX(GROUP_CONCAT(dm.content ORDER BY dm.createdAt DESC SEPARATOR '\n'), '\n', 1) AS preview
       FROM direct_messages dm
       LEFT JOIN users u ON u.id = dm.senderId
       WHERE dm.recipientId = ? AND dm.readAt IS NULL
       GROUP BY dm.senderId, senderName
       ORDER BY lastAt DESC
       LIMIT 8`,
      [userId],
    );
    for (const r of dmRows) {
      const cnt = Number(r.cnt) || 1;
      const rawPreview = String(r.preview || '');
      const cohortTag = rawPreview.match(/^\[\[cohort:([^\]]+)\]\]\s*/);
      if (cohortTag) {
        const cleanBody = rawPreview.slice(cohortTag[0].length);
        items.push({
          id: `dm:${r.senderId}:${r.lastAt}`,
          kind: 'invitation',
          title: `Cohort reminder from ${r.senderName}`,
          body: cleanBody.slice(0, 120),
          to: `/plans/${cohortTag[1]}`,
          createdAt: Number(r.lastAt) || now,
          urgent: true,
        });
      } else {
        items.push({
          id: `dm:${r.senderId}:${r.lastAt}`,
          kind: 'dm',
          title: cnt === 1 ? `Private message from ${r.senderName}` : `${cnt} new messages from ${r.senderName}`,
          body: rawPreview.slice(0, 110),
          to: `#dm:${r.senderId}`,
          createdAt: Number(r.lastAt) || now,
          urgent: true,
        });
      }
    }
  } catch { /* direct_messages table may not exist on older DBs */ }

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
      `SELECT id, planTitle, inviterName, createdAt
       FROM invitations
       WHERE inviteeId = ? AND status = 'pending'
       ORDER BY createdAt DESC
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

  // 4. Spaced repetition review cards due now
  try {
    const [[dueRow]]: any[] = await pool.query(
      'SELECT COUNT(*) AS cnt, MAX(dueAt) AS latestDue FROM review_cards WHERE userId = ? AND dueAt <= ?',
      [userId, now],
    );
    const due = Number(dueRow?.cnt || 0);
    if (due > 0) {
      const dayBucket = new Date().toISOString().slice(0, 10);
      items.push({
        id: `review:${dayBucket}:${due}`,
        kind: 'review',
        title: `${due} ${due === 1 ? 'question' : 'questions'} ready for Today’s Review`,
        body: 'Quick spaced-repetition session to lock in what you learned.',
        to: '/review',
        createdAt: Number(dueRow?.latestDue) || now,
      });
    }
  } catch { /* ignore */ }

  // 5. Weak spots needing adaptive remediation
  try {
    const [[weakRow]]: any[] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM review_cards WHERE userId = ? AND lapses > 0 AND stage < 2',
      [userId],
    );
    const weak = Number(weakRow?.cnt || 0);
    if (weak > 0) {
      const dayBucket = new Date().toISOString().slice(0, 10);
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

  // 6. Active Study Planner deadlines within 7 days
  try {
    const [schedRows]: any[] = await pool.query(
      `SELECT s.planId, s.targetDate, s.updatedAt, p.title
       FROM study_schedules s
       JOIN learning_plans p ON p.id = s.planId
       WHERE s.userId = ?
       ORDER BY s.targetDate ASC
       LIMIT 5`,
      [userId],
    );
    const todayStr = new Date().toISOString().slice(0, 10);
    for (const r of schedRows) {
      const targetMs = Date.parse(`${r.targetDate}T00:00:00Z`);
      const daysLeft = Math.ceil((targetMs - now) / 86_400_000);
      if (daysLeft <= 7) {
        items.push({
          id: `planner:${r.planId}:${todayStr}`,
          kind: 'planner',
          title: daysLeft <= 0 ? `Target date reached: ${r.title}` : `${daysLeft}d left for "${r.title}"`,
          body: `Scheduled target date is ${r.targetDate}. Check your daily queue in Study Planner.`,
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
