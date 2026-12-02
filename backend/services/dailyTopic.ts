import { pool } from './database';
import { DailyTopic, makeDailyTopic, sharedTopic } from './aiService';

// Topic of the day: one per person per day (their own day), kept in the database, so a restart or other cached
// answers never change it partway through the day. Requests at the same moment share one call. When the call fails,
// the shared topic is kept for an hour, so it isn't tried again on every visit.
export type TopicToday = DailyTopic & { day: string };
const HOUR = 3_600_000, FOR_THE_DAY = 8_640_000_000_000_000;
const making = new Map<string, Promise<TopicToday>>();

export const storedTopic = async (userId: string, day: string): Promise<TopicToday | null> => {
  const [rows]: any[] = await pool.query('SELECT data FROM daily_topics WHERE userId = ? AND day = ? AND keepUntil > ?', [userId, day, Date.now()]);
  if (!rows.length) return null;
  const data = typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data;
  return { ...data, day };
};

export const newTopic = (userId: string, day: string, courses: string[]): Promise<TopicToday> => {
  const key = `${userId}:${day}`;
  const running = making.get(key);
  if (running) return running;
  const made = (async () => {
    let topic: DailyTopic, keepUntil = FOR_THE_DAY;
    try { topic = await makeDailyTopic(courses, day); }
    catch (e: any) { console.error('[topic of the day]', e?.message || e); topic = await sharedTopic(); keepUntil = Date.now() + HOUR; }
    await pool.query(`INSERT INTO daily_topics (userId, day, data, keepUntil, createdAt) VALUES (?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE data = VALUES(data), keepUntil = VALUES(keepUntil), createdAt = VALUES(createdAt)`, [userId, day, JSON.stringify(topic), keepUntil, Date.now()]);
    await pool.query('DELETE FROM daily_topics WHERE day < DATE_SUB(?, INTERVAL 2 DAY)', [day]);
    return { ...topic, day };
  })().finally(() => making.delete(key));
  making.set(key, made);
  return made;
};
