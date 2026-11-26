// Daily reminders as browser notifications (Web Push). Each browser that turns them on stores a
// subscription with the hour the person chose. Once that hour arrives in their time zone, they get
// one reminder, only on days they have not learned anything yet.
import webpush from 'web-push';
import { pool } from './database';
import { getSecret, setSecret } from './settings';
import { getStreak, localDay } from './activity';

let publicKey = '';
// The server's push keys are made once and kept (the private one encrypted with the other secrets).
export const startReminders = async () => {
  let keys = await getSecret('vapid_keys').then(v => (v ? JSON.parse(v) : null)).catch(() => null);
  if (!keys?.publicKey) { keys = webpush.generateVAPIDKeys(); await setSecret('vapid_keys', JSON.stringify(keys)); }
  webpush.setVapidDetails(`mailto:reminders@${new URL(process.env.APP_URL || 'http://localhost').hostname}`, keys.publicKey, keys.privateKey);
  publicKey = keys.publicKey;
  setInterval(() => { sendDue().catch(e => console.error('[reminders]', e.message)); }, 5 * 60_000).unref();
};
export const reminderKey = () => publicKey;

const valid = (s: any) => typeof s?.endpoint === 'string' && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1000 && typeof s?.keys?.p256dh === 'string' && typeof s?.keys?.auth === 'string';

export const subscribe = async (userId: string, body: any) => {
  const sub = body?.subscription, hour = Number(body?.hour), tz = Number(body?.tz);
  if (!valid(sub) || !Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isFinite(tz)) throw Object.assign(new Error('Invalid reminder settings.'), { status: 400 });
  await pool.query(`INSERT INTO push_subscriptions (endpoint, userId, keysJson, hour, tz, lastDay) VALUES (?, ?, ?, ?, ?, NULL)
    ON DUPLICATE KEY UPDATE userId = VALUES(userId), keysJson = VALUES(keysJson), hour = VALUES(hour), tz = VALUES(tz)`,
    [sub.endpoint, userId, JSON.stringify(sub.keys), hour, Math.round(tz)]);
};
export const unsubscribe = async (userId: string, endpoint: unknown) => {
  await pool.query('DELETE FROM push_subscriptions WHERE userId = ? AND endpoint = ?', [userId, String(endpoint || '')]);
};
export const reminderSettings = async (userId: string, endpoint: unknown) => {
  const [rows]: any[] = await pool.query('SELECT hour FROM push_subscriptions WHERE userId = ? AND endpoint = ?', [userId, String(endpoint || '')]);
  return rows[0] ? { on: true, hour: rows[0].hour } : { on: false };
};

const message = (streak: number) => streak > 0
  ? { title: `Keep your ${streak}-day streak going`, body: 'One lesson or a quick review keeps it alive. A few minutes is enough.' }
  : { title: 'Time to learn', body: 'Pick up where you left off: one lesson or a quick review.' };

export const sendTest = async (userId: string, endpoint: unknown) => {
  const [rows]: any[] = await pool.query('SELECT endpoint, keysJson FROM push_subscriptions WHERE userId = ? AND endpoint = ?', [userId, String(endpoint || '')]);
  if (!rows[0]) throw Object.assign(new Error('Turn reminders on first.'), { status: 400 });
  await webpush.sendNotification({ endpoint: rows[0].endpoint, keys: JSON.parse(rows[0].keysJson) }, JSON.stringify({ title: 'Reminders are on', body: 'This is how your daily reminder will look.', url: '/' }));
};

const sendDue = async () => {
  const [subs]: any[] = await pool.query('SELECT endpoint, userId, keysJson, hour, tz, lastDay FROM push_subscriptions');
  for (const s of subs) {
    const now = Date.now(), day = localDay(s.tz, now), hour = new Date(now - s.tz * 60_000).getUTCHours();
    if (hour < s.hour || s.lastDay === day) continue;
    await pool.query('UPDATE push_subscriptions SET lastDay = ? WHERE endpoint = ?', [day, s.endpoint]);
    const streak = await getStreak(s.userId, s.tz);
    if (streak.today) continue; // already learned today
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: JSON.parse(s.keysJson) }, JSON.stringify({ ...message(streak.current), url: '/' }));
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await pool.query('DELETE FROM push_subscriptions WHERE endpoint = ?', [s.endpoint]); // the browser turned them off
      else console.error('[reminders] could not send:', e?.statusCode ?? e?.message);
    }
  }
};
