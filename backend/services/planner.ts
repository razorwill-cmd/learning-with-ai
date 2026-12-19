import { pool } from './database';
import * as plans from './planService';
import { localDay } from './activity';
import { reviewSchedule } from './reviewService';
import { itemsLeft, moreTime, PlanEntry, QUIZ_MINUTES, reviewMinutes, simulate } from './studyPlan';

const DAY_MS = 86_400_000;
export const DEFAULT_WEEK = [30, 30, 30, 30, 30, 30, 30]; // until the learner sets their own
const LESSON_MINUTES: Record<number, number> = { 10: 20, 20: 40, 40: 60 }; // as on the course page
const REVIEW_DAYS = 28;

const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
const bad = (message: string) => Object.assign(new Error(message), { status: 400 });

export interface StudyPlan {
  today: string;
  week: number[]; // minutes, Monday first
  weekSaved: boolean;
  spent: number; // minutes of work finished today
  reviewedToday: number;
  reviewsReady: number; // of today's, those that can be answered now
  done: { kind: 'lesson' | 'quiz'; planId: string; planTitle: string; title: string; minutes: number }[];
  days: { day: string; minutes: number; reviews: number; entries: PlanEntry[] }[]; // today, then every day with something on it
  courses: {
    id: string; title: string; target: string; // '' without one
    lessonsLeft: number; quizzesLeft: number; minutesLeft: number;
    estimated: boolean; // part of it isn't written yet
    finish: string | null; // null: over three years away, or no study time
    late: number; // days past the target
    moreTime: number[] | null; // the week that would meet it
  }[];
  available: { id: string; title: string }[]; // unfinished courses not in the plan
}

export const getStudyPlan = async (userId: string, tz: number): Promise<StudyPlan> => {
  const now = Date.now();
  const today = localDay(tz, now), zero = dayNumber(today), start = zero * DAY_MS + tz * 60_000;
  const iso = (n: number) => new Date((zero + n) * DAY_MS).toISOString().slice(0, 10);
  const [mine, cards, [scheduleRows], [timeRows], [lessonRows], [quizRows], [flashRows], [[log]]]: any[] = await Promise.all([
    plans.getPlansForUser(userId, true),
    reviewSchedule(userId),
    pool.query('SELECT planId, targetDate FROM study_schedules WHERE userId = ? ORDER BY updatedAt, planId', [userId]),
    pool.query('SELECT minutes FROM study_time WHERE userId = ?', [userId]),
    pool.query('SELECT lessonId FROM lesson_progress WHERE userId = ? AND completedAt >= ? ORDER BY completedAt', [userId, start]),
    pool.query('SELECT moduleId FROM quiz_progress WHERE userId = ? AND passed AND passedAt >= ? ORDER BY passedAt', [userId, start]),
    pool.query('SELECT dueAt FROM flashcards WHERE userId = ?', [userId]),
    pool.query('SELECT COUNT(*) AS n FROM review_log WHERE userId = ? AND reviewedAt >= ?', [userId, start]),
  ]);
  const saved = timeRows[0]?.minutes;
  let week: number[] = DEFAULT_WEEK;
  if (saved) {
    try {
      const parsed = typeof saved === 'string' ? JSON.parse(saved) : saved;
      if (Array.isArray(parsed) && parsed.length === 7 && parsed.every(m => Number.isInteger(m) && m >= 0 && m <= 240)) week = parsed;
    } catch { /* fall back to default week */ }
  }
  const targets = new Map<string, string>(scheduleRows.map((r: any) => [r.planId, r.targetDate || '']));
  const lessonMinutes = (p: any) => LESSON_MINUTES[p.preferences?.minutes] ?? 40;
  const left = (p: any) => itemsLeft(
    p.modules.map((m: any) => ({ id: m.id, title: m.title, passed: Boolean(m.quizPassed), hasQuiz: Boolean(m.quiz?.length || m.quizCount), lessons: m.lessons.map((l: any) => ({ id: l.id, title: l.title, completed: Boolean(l.completed) })) })),
    lessonMinutes(p), p.preferences?.depth === 'overview' ? 4 : 7);
  const planned = [...targets.keys()].map(id => mine.find((p: any) => p.id === id)).filter(Boolean);

  const lessonsToday = new Set(lessonRows.map((r: any) => r.lessonId)), quizzesToday = new Set(quizRows.map((r: any) => r.moduleId));
  const done: StudyPlan['done'] = planned.flatMap((p: any) => p.modules.flatMap((m: any) => [
    ...m.lessons.filter((l: any) => lessonsToday.has(l.id)).map((l: any) => ({ kind: 'lesson', planId: p.id, planTitle: p.title, title: l.title, minutes: lessonMinutes(p) })),
    ...(quizzesToday.has(m.id) ? [{ kind: 'quiz', planId: p.id, planTitle: p.title, title: m.title, minutes: QUIZ_MINUTES }] : []),
  ]));
  const reviewedToday = Number(log.n);
  const spent = done.reduce((n, x) => n + x.minutes, 0) + reviewMinutes(reviewedToday);

  const reviews = Array<number>(REVIEW_DAYS).fill(0);
  let ready = 0;
  for (const at of [...cards.map((c: any) => c.dueAt), ...flashRows.map((f: any) => Number(f.dueAt))]) {
    const d = Math.max(0, dayNumber(localDay(tz, at)) - zero);
    if (d < REVIEW_DAYS) reviews[d]++;
    if (at <= now) ready++;
  }

  const input = {
    week, weekday: (new Date(zero * DAY_MS).getUTCDay() + 6) % 7, spentToday: spent, reviewedToday, reviews,
    courses: planned.map((p: any) => ({ id: p.id, title: p.title, target: targets.get(p.id) ? dayNumber(targets.get(p.id)!) - zero : null, items: left(p) })),
  };
  const { days, courses } = simulate(input);
  return {
    today, week, weekSaved: Boolean(saved), spent, reviewedToday, reviewsReady: ready, done,
    days: (days.length ? days : [{ day: 0, minutes: 0, reviews: 0, entries: [] }]).map(d => ({ ...d, day: iso(d.day) })),
    courses: input.courses.map((c: any, i: number) => {
      const finish = courses[i].finish;
      const late = c.target !== null && c.items.length ? (finish === null ? 1 : Math.max(0, finish - c.target)) : 0;
      return {
        id: c.id, title: c.title, target: targets.get(c.id)!,
        lessonsLeft: c.items.filter((x: any) => x.kind === 'lesson').length,
        quizzesLeft: c.items.filter((x: any) => x.kind === 'quiz').length,
        minutesLeft: c.items.reduce((n: number, x: any) => n + x.minutes, 0),
        estimated: c.items.some((x: any) => x.estimated),
        finish: finish === null ? null : iso(finish),
        late,
        moreTime: late ? moreTime(input, c.id) : null,
      };
    }),
    available: mine.filter((p: any) => !targets.has(p.id) && left(p).length).map((p: any) => ({ id: p.id, title: p.title })),
  };
};

export const saveStudyTime = async (userId: string, week: unknown) => {
  if (!Array.isArray(week) || week.length !== 7 || !week.every(m => Number.isInteger(m) && m >= 0 && m <= 240)) throw bad('Choose between 0 and 240 minutes for each day.');
  await pool.query('INSERT INTO study_time (userId, minutes, updatedAt) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE minutes = VALUES(minutes), updatedAt = VALUES(updatedAt)', [userId, JSON.stringify(week), Date.now()]);
};

const isValidIsoDate = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s;
};

// An empty date plans the course without a target. updatedAt stays when it changes: it is the order courses were added in.
export const saveStudyCourse = async (userId: string, planId: string, targetDate: unknown) => {
  if (typeof targetDate !== 'string' || (targetDate && !isValidIsoDate(targetDate))) throw bad('Choose a valid target date.');
  await pool.query('INSERT INTO study_schedules (userId, planId, targetDate, updatedAt) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE targetDate = VALUES(targetDate)', [userId, planId, targetDate, Date.now()]);
};
export const dropStudyCourse = async (userId: string, planId: string) => {
  await pool.query('DELETE FROM study_schedules WHERE userId = ? AND planId = ?', [userId, planId]);
};
