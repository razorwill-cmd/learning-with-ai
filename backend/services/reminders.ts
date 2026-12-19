// Daily reminders as browser notifications (Web Push). Each browser that turns them on stores a
// subscription with the hour the person chose. Once that hour arrives in their time zone, they get
// one reminder, only on days they have not learned anything yet.
import crypto from 'node:crypto';
import webpush from 'web-push';
import { pool } from './database';
import { getSecret, setSecret } from './settings';
import { getStreak, localDay } from './activity';
import { assertSafeUrl } from './materials';

const endpointHash = (endpoint: string) => crypto.createHash('sha256').update(endpoint).digest('hex');

let publicKey = '';
let sending = false;
// The server's push keys are made once and kept (the private one encrypted with the other secrets).
export const startReminders = async () => {
  let keys = await getSecret('vapid_keys').then(v => (v ? JSON.parse(v) : null)).catch(() => null);
  if (!keys?.publicKey) { keys = webpush.generateVAPIDKeys(); await setSecret('vapid_keys', JSON.stringify(keys)); }
  let host = 'localhost';
  try { host = new URL(process.env.APP_URL || 'http://localhost').hostname || 'localhost'; } catch { /* fallback */ }
  webpush.setVapidDetails(`mailto:reminders@${host}`, keys.publicKey, keys.privateKey);
  publicKey = keys.publicKey;
  setInterval(() => { sendDue().catch(e => console.error('[reminders]', e.message)); }, 5 * 60_000).unref();
};
export const reminderKey = () => publicKey;

const valid = (s: any) => typeof s?.endpoint === 'string' && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1000 && typeof s?.keys?.p256dh === 'string' && typeof s?.keys?.auth === 'string';

export const subscribe = async (userId: string, body: any) => {
  const sub = body?.subscription, hour = Number(body?.hour), tz = Number(body?.tz);
  if (!valid(sub) || !Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isFinite(tz) || tz < -900 || tz > 900) throw Object.assign(new Error('Invalid reminder settings.'), { status: 400 });
  await assertSafeUrl(sub.endpoint);
  const hash = endpointHash(sub.endpoint);
  await pool.query(`INSERT INTO push_subscriptions (endpoint, endpointHash, userId, keysJson, hour, tz, lastDay) VALUES (?, ?, ?, ?, ?, ?, NULL)
    ON DUPLICATE KEY UPDATE endpoint = VALUES(endpoint), keysJson = VALUES(keysJson), tz = VALUES(tz), lastDay = IF(hour = VALUES(hour), lastDay, NULL), hour = VALUES(hour)`,
    [sub.endpoint, hash, userId, JSON.stringify(sub.keys), hour, Math.round(tz)]);
};
export const unsubscribe = async (userId: string, endpoint: unknown) => {
  const ep = String(endpoint || '');
  if (!ep) return;
  await pool.query('DELETE FROM push_subscriptions WHERE userId = ? AND endpointHash = ?', [userId, endpointHash(ep)]);
};
export const reminderSettings = async (userId: string, endpoint: unknown) => {
  const ep = String(endpoint || '');
  if (!ep) return { on: false };
  const [rows]: any[] = await pool.query('SELECT hour FROM push_subscriptions WHERE userId = ? AND endpointHash = ?', [userId, endpointHash(ep)]);
  return rows[0] ? { on: true, hour: rows[0].hour } : { on: false };
};

const message = (streak: number) => streak > 0
  ? { title: `Keep your ${streak}-day streak going`, body: 'One lesson or a quick review keeps it alive. A few minutes is enough.' }
  : { title: 'Time to learn', body: 'Pick up where you left off: one lesson or a quick review.' };

export const sendTest = async (userId: string, endpoint: unknown) => {
  const ep = String(endpoint || '');
  const [rows]: any[] = ep ? await pool.query('SELECT endpoint, keysJson FROM push_subscriptions WHERE userId = ? AND endpointHash = ?', [userId, endpointHash(ep)]) : [[]];
  if (!rows[0]) throw Object.assign(new Error('Turn reminders on first.'), { status: 400 });
  await assertSafeUrl(rows[0].endpoint);
  let keys: any;
  try { keys = JSON.parse(rows[0].keysJson); } catch { throw Object.assign(new Error('Stored reminder subscription is invalid.'), { status: 400 }); }
  await webpush.sendNotification({ endpoint: rows[0].endpoint, keys }, JSON.stringify({ title: 'Reminders are on', body: 'This is how your daily reminder will look.', url: '/' }), { timeout: 10_000 });
};

const sendDue = async () => {
  if (sending) return;
  sending = true;
  try {
    const [subs]: any[] = await pool.query('SELECT endpoint, endpointHash, userId, keysJson, hour, tz, lastDay FROM push_subscriptions');
    for (const s of subs) {
      const now = Date.now(), day = localDay(s.tz, now), hour = new Date(now - s.tz * 60_000).getUTCHours();
      if (hour < s.hour || s.lastDay === day) continue;
      const [claim]: any = await pool.query('UPDATE push_subscriptions SET lastDay = ? WHERE userId = ? AND endpointHash = ? AND (lastDay IS NULL OR lastDay <> ?)', [day, s.userId, s.endpointHash, day]);
      if (!claim.affectedRows) continue;
      const streak = await getStreak(s.userId, s.tz);
      if (streak.today) continue; // already learned today
      try {
        await assertSafeUrl(s.endpoint);
        let keys: any;
        try { keys = JSON.parse(s.keysJson); } catch { continue; }
        await webpush.sendNotification({ endpoint: s.endpoint, keys }, JSON.stringify({ ...message(streak.current), url: '/' }), { timeout: 10_000 });
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) await pool.query('DELETE FROM push_subscriptions WHERE userId = ? AND endpointHash = ?', [s.userId, s.endpointHash]); // the browser turned them off
        else console.error('[reminders] could not send:', e?.statusCode ?? e?.message);
      }
    }
  } finally {
    sending = false;
  }
};
