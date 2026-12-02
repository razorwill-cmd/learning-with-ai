import { pool } from './database';
import { AiError, DailyTopic, makeDailyTopic, sharedTopic } from './aiService';

// Topic of the day: one per person per day (their own day), kept in the database, so a restart or other cached
// answers never change it partway through the day. Requests at the same moment share one call. When the call fails,
// the shared topic is kept for an hour, so it isn't tried again on every visit.
export type TopicToday = DailyTopic & { day: string };
const HOUR = 3_600_000, FOR_THE_DAY = 8_640_000_000_000_000;
const making = new Map<string, Promise<TopicToday>>();
// When even the shared topic fails (no key yet, an outage), the person's next visits wait 5 minutes instead of
// trying both calls again. In memory only: a restart may try again.
const resting = new Map<string, number>();

// `any`: also a topic whose time as a fallback is over (for someone past their AI limit: better than nothing).
export const storedTopic = async (userId: string, day: string, any = false): Promise<TopicToday | null> => {
  const [rows]: any[] = await pool.query(`SELECT data FROM daily_topics WHERE userId = ? AND day = ?${any ? '' : ' AND keepUntil > ?'}`, any ? [userId, day] : [userId, day, Date.now()]);
  if (!rows.length) return null;
  const data = typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data;
  return { ...data, day };
};

export const newTopic = (userId: string, day: string, courses: string[]): Promise<TopicToday> => {
  const key = `${userId}:${day}`;
  const running = making.get(key);
  if (running) return running;
  const made = (async () => {
    // Made by a request that finished a moment ago (after this one looked)?
    const already = await storedTopic(userId, day);
    if (already) return already;
    if ((resting.get(key) || 0) > Date.now()) throw new AiError(503, 'Today’s topic isn’t available right now. Try again in a few minutes.');
    let topic: DailyTopic, keepUntil = FOR_THE_DAY;
    try { topic = await makeDailyTopic(courses, day); }
    catch (e: any) {
      try { topic = await sharedTopic(); }
      catch (e2: any) {
        if (resting.size > 1000) for (const [k, until] of resting) if (until < Date.now()) resting.delete(k);
        resting.set(key, Date.now() + 5 * 60_000);
        console.error('[topic of the day]', e2?.message || e2);
        throw e2;
      }
      console.error('[topic of the day]', e?.message || e);
      keepUntil = Date.now() + HOUR;
    }
    // Never replaces a topic that is still current. (MySQL applies these left to right: each IF sees the old keepUntil.)
    const now = Date.now();
    await pool.query(`INSERT INTO daily_topics (userId, day, data, keepUntil, createdAt) VALUES (?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE data = IF(keepUntil > ?, data, VALUES(data)), createdAt = IF(keepUntil > ?, createdAt, VALUES(createdAt)), keepUntil = IF(keepUntil > ?, keepUntil, VALUES(keepUntil))`,
      [userId, day, JSON.stringify(topic), keepUntil, now, now, now, now]);
    pool.query('DELETE FROM daily_topics WHERE day < DATE_SUB(?, INTERVAL 2 DAY)', [day]).catch(e => console.error('[topic of the day] tidying', e?.message || e));
    return (await storedTopic(userId, day, true)) || { ...topic, day };
  })().finally(() => making.delete(key));
  making.set(key, made);
  return made;
};
