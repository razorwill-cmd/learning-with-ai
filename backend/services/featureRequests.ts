import { REQUEST_MODULE_POST_ID } from '../constants';
import { parseBody, v } from '../lib/validate';
import type { RequestInfo } from '../types';
import { pool } from './database';

const submission = v.object({
  title: v.string({ min: 1, max: 120 }),
  kind: v.oneOf(['module', 'feature', 'improvement']),
});
const update = v.object({
  status: v.oneOf(['open', 'planned', 'in-progress', 'released', 'not-planned']),
  response: v.string({ max: 2000 }),
});

// Only top-level comments on the pinned board may receive replies or an admin decision.
// A NULL requestInfo is a suggestion posted before the board was introduced.
const root = "id = ? AND postId = ? AND JSON_EXTRACT(requestInfo, '$.parentId') IS NULL";

export async function parseSubmission(body: { requestInfo?: RequestInfo }): Promise<RequestInfo | undefined> {
  const info = body.requestInfo;
  if (info === undefined) return undefined;
  if (info?.parentId !== undefined) {
    const id = v.string({ min: 1, max: 255 })(info.parentId);
    const [[parent]]: any[] = await pool.query(`SELECT id FROM forum_comments WHERE ${root}`, [id, REQUEST_MODULE_POST_ID]);
    if (!parent) throw Object.assign(new Error('Request not found.'), { status: 404 });
    return { parentId: parent.id };
  }
  // Never accept a status or an official response from the public comment form.
  return { ...parseBody(submission, info), status: 'open' };
}

export async function updateStatus(id: string, body: unknown): Promise<boolean> {
  const { status, response } = parseBody(update, body);
  const [result]: any[] = await pool.query(
    `UPDATE forum_comments SET requestInfo = JSON_SET(COALESCE(requestInfo, JSON_OBJECT()),
       '$.status', ?, '$.response', ?, '$.updatedAt', CAST(? AS UNSIGNED)) WHERE ${root}`,
    [status, response, Date.now(), id, REQUEST_MODULE_POST_ID],
  );
  return result.affectedRows > 0;
}
