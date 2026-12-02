import { v4 as uuid } from 'uuid';
import { pool } from './database';

// The help desk: a report is a conversation between the person who sent it and the admins, with a status. Each side
// has an unread flag, for the badges.
export const KINDS = ['broken', 'confusing', 'idea'] as const;
export const STATUSES = ['new', 'in-progress', 'done'] as const;
type Kind = typeof KINDS[number];
type Status = typeof STATUSES[number];

const bad = (message: string) => Object.assign(new Error(message), { status: 400 });
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const body = (v: unknown) => { const t = text(v, 4000); if (!t) throw bad('Write what happened.'); return t; };

const ticket = (r: any) => ({
  id: r.id, kind: r.kind as Kind, title: r.title, page: r.page, agent: r.agent, status: r.status as Status,
  unread: Boolean(r.unread), createdAt: Number(r.createdAt), updatedAt: Number(r.updatedAt),
  ...(r.userName !== undefined ? { userName: r.userName || 'A deleted account' } : {}),
});
const messages = async (ticketId: string) => {
  const [rows]: any[] = await pool.query(`SELECT m.id, m.fromAdmin, m.body, m.createdAt, u.name AS authorName FROM help_messages m
    LEFT JOIN users u ON u.id = m.authorId WHERE m.ticketId = ? ORDER BY m.id`, [ticketId]);
  return rows.map((m: any) => ({ id: Number(m.id), fromAdmin: Boolean(m.fromAdmin), body: m.body, createdAt: Number(m.createdAt), authorName: m.authorName || '' }));
};
const add = (ticketId: string, authorId: string, fromAdmin: boolean, t: string) =>
  pool.query('INSERT INTO help_messages SET ?', [{ ticketId, authorId, fromAdmin, body: t, createdAt: Date.now() }]);

// At most 60 messages a day from one person, across their reports (first messages included).
const roomForMore = async (userId: string) => {
  const [[{ n }]]: any = await pool.query('SELECT COUNT(*) AS n FROM help_messages WHERE authorId = ? AND fromAdmin = FALSE AND createdAt > ?', [userId, Date.now() - 86400000]);
  if (Number(n) >= 60) throw bad('That’s a lot of messages today. We’ll read what you sent; you can write again tomorrow.');
};

// --- The person who reports ---
export const createReport = async (userId: string, input: any) => {
  const kind = KINDS.includes(input?.kind) ? input.kind as Kind : 'broken';
  const first = body(input?.text);
  await roomForMore(userId);
  const [[{ n }]]: any = await pool.query("SELECT COUNT(*) AS n FROM help_tickets WHERE userId = ? AND createdAt > ?", [userId, Date.now() - 86400000]);
  if (Number(n) >= 20) throw bad('That’s a lot of reports today. Add to an earlier one, or try again tomorrow.');
  const now = Date.now(), id = `help-${uuid()}`;
  await pool.query('INSERT INTO help_tickets SET ?', [{
    id, userId, kind, title: first.replace(/\s+/g, ' ').slice(0, 120), page: text(input?.page, 500), agent: text(input?.agent, 300),
    status: 'new', userUnread: false, adminUnread: true, createdAt: now, updatedAt: now,
  }]);
  await add(id, userId, false, first);
  return { id };
};
export const myReports = async (userId: string) => {
  const [rows]: any[] = await pool.query('SELECT *, userUnread AS unread FROM help_tickets WHERE userId = ? ORDER BY updatedAt DESC LIMIT 200', [userId]);
  return rows.map(ticket);
};
// One of the person's own reports (null for anyone else's), marked read.
export const myReport = async (userId: string, id: string) => {
  const [rows]: any[] = await pool.query('SELECT *, userUnread AS unread FROM help_tickets WHERE id = ? AND userId = ?', [id, userId]);
  if (!rows.length) return null;
  if (rows[0].userUnread) await pool.query('UPDATE help_tickets SET userUnread = FALSE WHERE id = ?', [id]);
  return { ...ticket(rows[0]), unread: false, messages: await messages(id) };
};
export const addToMyReport = async (userId: string, id: string, input: any) => {
  const t = body(input?.text);
  const [mine]: any[] = await pool.query('SELECT id FROM help_tickets WHERE id = ? AND userId = ?', [id, userId]);
  if (!mine.length) return null; // not found, whatever the daily cap
  await roomForMore(userId);
  const [r]: any = await pool.query("UPDATE help_tickets SET adminUnread = TRUE, status = IF(status = 'done', 'new', status), updatedAt = ? WHERE id = ? AND userId = ?", [Date.now(), id, userId]);
  if (!r.affectedRows) return null;
  await add(id, userId, false, t);
  return myReport(userId, id);
};
export const myUnread = async (userId: string) => {
  const [[{ n }]]: any = await pool.query('SELECT COUNT(*) AS n FROM help_tickets WHERE userId = ? AND userUnread', [userId]);
  return Number(n);
};

// --- The admins ---
export const allReports = async () => {
  const [rows]: any[] = await pool.query(`SELECT t.*, t.adminUnread AS unread, u.name AS userName FROM help_tickets t
    LEFT JOIN users u ON u.id = t.userId ORDER BY t.updatedAt DESC LIMIT 500`);
  return rows.map(ticket);
};
export const anyReport = async (id: string) => {
  const [rows]: any[] = await pool.query('SELECT t.*, t.adminUnread AS unread, u.name AS userName FROM help_tickets t LEFT JOIN users u ON u.id = t.userId WHERE t.id = ?', [id]);
  if (!rows.length) return null;
  if (rows[0].adminUnread) await pool.query('UPDATE help_tickets SET adminUnread = FALSE WHERE id = ?', [id]);
  return { ...ticket(rows[0]), unread: false, messages: await messages(id) };
};
export const replyToReport = async (adminId: string, id: string, input: any) => {
  const t = body(input?.text);
  const [r]: any = await pool.query("UPDATE help_tickets SET userUnread = TRUE, status = IF(status = 'new', 'in-progress', status), updatedAt = ? WHERE id = ?", [Date.now(), id]);
  if (!r.affectedRows) return null;
  await add(id, adminId, true, t);
  return anyReport(id);
};
export const setReportStatus = async (id: string, status: unknown) => {
  if (!STATUSES.includes(status as Status)) throw bad('Choose New, In progress or Done.');
  // (MySQL applies these left to right: the unread flag must see the old status.)
  const [r]: any = await pool.query('UPDATE help_tickets SET userUnread = IF(status <> ?, TRUE, userUnread), status = ?, updatedAt = ? WHERE id = ?', [status, status, Date.now(), id]);
  return r.affectedRows ? anyReport(id) : null;
};
