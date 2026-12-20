import { pool } from './database';
import { pushUserEvent } from './userEvents';
import { FAQ_POST_ID, REQUEST_MODULE_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import type { ForumComment, ForumPost } from '../types';
import type { AppNotification } from './notifications';

const pinned = [FAQ_POST_ID, REQUEST_MODULE_POST_ID, SHARE_PLAN_POST_ID];
const day = 86400000;
type Kind = 'forum_reply' | 'forum_mention' | 'forum_follow' | 'forum_request';

// Home only needs three titles and counts. Keep post bodies and individual votes out of the response.
export async function trendingDiscussions(now = Date.now()) {
  const [rows]: any[] = await pool.query(
    `SELECT p.id, p.title, p.commentCount
     FROM forum_posts p LEFT JOIN (
       SELECT postId, MAX(createdAt) latest, COUNT(*) recent
       FROM forum_comments WHERE createdAt >= ? GROUP BY postId
     ) a ON a.postId = p.id
     WHERE p.id NOT IN (?) AND p.userId <> 'system'
       AND (a.latest IS NOT NULL OR (p.createdAt >= ? AND p.upvotes > p.downvotes))
     ORDER BY (2 * COALESCE(a.recent, 0) + GREATEST(0, p.upvotes - p.downvotes)) /
       (1 + GREATEST(0, ? - COALESCE(a.latest, p.createdAt)) / 86400000) DESC, p.id LIMIT 3`,
    [now - 7 * day, pinned, now - 7 * day, now]);
  return rows;
}

export async function getHub(userId: string) {
  const [marks]: any[] = await pool.query('SELECT postId, saved, following FROM forum_marks WHERE userId=?', [userId]);
  const [activity]: any[] = await pool.query(
    `SELECT postId, MAX(createdAt) AS latest, SUM(createdAt >= ?) AS recent, MAX(userId=?) AS participated
     FROM forum_comments GROUP BY postId`, [Date.now() - 7 * day, userId]);
  return {
    marks: marks.map((m: any) => ({ postId: m.postId, saved: !!m.saved, following: !!m.following })),
    activity: activity.map((a: any) => ({ postId: a.postId, latest: Number(a.latest), recent: Number(a.recent), participated: !!a.participated })),
  };
}

export async function setMark(userId: string, postId: string, key: 'saved' | 'following', value: boolean) {
  if (pinned.includes(postId)) return false;
  const column = key === 'saved' ? 'saved' : 'following';
  // Update only the chosen flag, even when two tabs change different flags.
  const [result]: any[] = await pool.query(
    `INSERT INTO forum_marks (userId, postId, ${column})
      SELECT ?, id, ? FROM forum_posts WHERE id=? AND userId <> 'system'
      ON DUPLICATE KEY UPDATE ${column}=?`, [userId, value, postId, value]);
  return result.affectedRows > 0;
}

export function mentions(markdown: string): string[] {
  const text = markdown.replace(/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)/g, ' ')
    .replace(/`[^`\n]*`|^[ \t]*>.*$/gm, ' ');
  const names = new Set<string>();
  for (const match of text.matchAll(/(?:^|[\s([,{])@([a-z0-9._-]+)(?![a-z0-9._-])/gi)) {
    const handle = match[1].replace(/\.+$/, '').toLowerCase();
    if (handle.length >= 2 && handle.length <= 32) names.add(handle);
    if (names.size === 12) break;
  }
  return [...names];
}

// Keep only references. A deleted discussion or comment takes its alerts with it.
async function deliver(postId: string, commentId: string | null, actor: string, recipients: Map<string, Kind>, status = false) {
  recipients.delete(actor);
  if (!recipients.size) return;
  const now = Date.now();
  const source = status ? 'status:' + commentId : commentId || postId;
  const rows = [...recipients].map(([id, kind]) => [id, source, postId, commentId, kind, now]);
  await pool.query(
    `INSERT INTO forum_alerts (userId, sourceId, postId, commentId, kind, createdAt)
     VALUES ? ON DUPLICATE KEY UPDATE createdAt=?`, [rows, now]);
  pushUserEvent([...recipients.keys()], 'forum-alert', {});
}

export async function published(post: ForumPost, comment?: ForumComment) {
  const author = comment || post;
  pushUserEvent('all', 'forum-change', { postId: post.id }, author.userId);
  const recipients = new Map<string, Kind>();
  if (comment && !pinned.includes(post.id)) {
    const [rows]: any[] = await pool.query('SELECT userId FROM forum_marks WHERE postId=? AND following=1', [post.id]);
    for (const r of rows) recipients.set(r.userId, 'forum_follow');
    if (post.userId) {
      const [[owner]]: any[] = await pool.query('SELECT id FROM users WHERE id=?', [post.userId]);
      if (owner) recipients.set(owner.id, 'forum_reply');
    }
  }
  if (comment?.requestInfo?.parentId) {
    const [[parent]]: any[] = await pool.query(
      'SELECT userId FROM forum_comments WHERE id=? AND postId=?', [comment.requestInfo.parentId, post.id]);
    if (parent) recipients.set(parent.userId, 'forum_reply');
  }
  const handles = mentions(comment ? comment.content : post.title + '\n' + post.content);
  if (handles.length) {
    const [users]: any[] = await pool.query('SELECT id FROM users WHERE username IN (?)', [handles]);
    for (const user of users) recipients.set(user.id, 'forum_mention');
  }
  await deliver(post.id, comment?.id || null, author.userId, recipients);
}

export async function requestUpdated(id: string, actor: string) {
  pushUserEvent('all', 'forum-change', { postId: REQUEST_MODULE_POST_ID }, actor);
  const [[row]]: any[] = await pool.query('SELECT id, userId FROM forum_comments WHERE id=? AND postId=?', [id, REQUEST_MODULE_POST_ID]);
  if (row) await deliver(REQUEST_MODULE_POST_ID, row.id, actor, new Map([[row.userId, 'forum_request']]), true);
}

export async function communityAlerts(userId: string, since: number): Promise<AppNotification[]> {
  const [rows]: any[] = await pool.query(
    `SELECT a.kind, a.postId, a.commentId, a.sourceId, a.createdAt, p.title,
        COALESCE(NULLIF(u.username,''), c.userName, p.userName) AS author,
        LEFT(COALESCE(c.content,p.content),140) AS excerpt, c.requestInfo, c.sharedPlanTitle,
        parent.requestInfo AS parentInfo, LEFT(parent.content,80) AS parentTitle
     FROM forum_alerts a JOIN forum_posts p ON p.id=a.postId
     LEFT JOIN forum_comments c ON c.id=a.commentId
     LEFT JOIN users u ON u.id=COALESCE(c.userId,p.userId)
     LEFT JOIN forum_comments parent ON parent.id=JSON_UNQUOTE(JSON_EXTRACT(c.requestInfo,'$.parentId')) AND parent.postId=p.id
     WHERE a.userId=? AND a.createdAt>=? ORDER BY a.createdAt DESC LIMIT 20`, [userId, since]);
  return rows.map((r: any) => {
    const info = r.requestInfo || {};
    const status = r.kind === 'forum_request';
    const target = info.parentId || r.commentId;
    const subject = r.parentInfo?.title || r.parentTitle || info.title || r.sharedPlanTitle ||
      (status && r.excerpt) || r.title.replace(/^\[[^\]]+\]\s*/, '');
    const action = r.kind === 'forum_mention' ? 'mentioned you in' : 'replied to';
    return {
      id: status ? r.sourceId + ':' + r.createdAt : 'reply:' + r.sourceId,
      kind: r.kind,
      title: status ? 'Request update · ' + subject.slice(0, 72) : r.author + ' ' + action + ' “' + subject.slice(0, 72) + '”',
      body: status ? [String(info.status || 'open').replace(/-/g, ' '), info.response].filter(Boolean).join(' · ').slice(0, 150) : r.excerpt,
      to: '/forum/' + r.postId + (target ? '#' + target : ''),
      createdAt: Number(r.createdAt),
    };
  });
}
