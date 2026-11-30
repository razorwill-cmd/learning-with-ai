// Transcripts: an official record of the courses a member chose, with their scores. Issuing stores a
// frozen snapshot under a random code; anyone with the link sees that snapshot, never anything else
// (no email or ids). The member can withdraw it; issuing again makes a new one.
import crypto from 'node:crypto';
import { pool } from './database';
import { getPlansForUser } from './planService';
import { getStreak } from './activity';
import { LearningPlan, Module } from '../types';

const bad = (message: string, status = 400) => Object.assign(new Error(message), { status });
const code = () => crypto.randomBytes(9).toString('base64url'); // 12 characters, not guessable

export interface TranscriptCourse {
  title: string; status: 'completed' | 'in_progress'; percent: number; quizAverage: number | null; certificate: string | null;
  projects: { count: number; latest: number | null };
  modules: { n: number; title: string; started: boolean; bestScore: number | null; attempts: number; passed: boolean; passedAt: number | null; lessonsDone: number; lessonsTotal: number }[];
}
export interface TranscriptData {
  name: string; issuedAt: number; learningSince: number | null;
  summary: { courses: number; completed: number; lessonsFinished: number; modulesPassed: number; modulesTotal: number; quizAverage: number | null; projects: number };
  habits: { reviewAnswered: number; reviewCorrectPct: number | null; studyDays: number; bestStreak: number };
  courses: TranscriptCourse[];
}

// --- Progress math: mirrors frontend/src/lib/progress.ts so the numbers match the app's screens. ---
const moduleProgress = (m: Module): number => {
  if (m.quizPassed) return 1;
  const ls = m.lessons || [];
  return ls.length ? (ls.filter(l => l.completed).length / ls.length) * 0.9 : 0;
};
const planPercent = (plan: LearningPlan): number =>
  plan.modules.length ? Math.round((plan.modules.reduce((a, m) => a + moduleProgress(m), 0) / plan.modules.length) * 100) : 0;
const quizAverage = (plans: LearningPlan[]): number | null => {
  const s = plans.flatMap(p => p.modules).filter(m => m.quizPassed && typeof m.quizScore === 'number').map(m => m.quizScore as number);
  return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : null;
};

const moduleIdsOf = (plans: LearningPlan[]) => plans.flatMap(p => p.modules.map(m => m.id));

// Quiz attempts on record (a stored row with attempts = 0 was never actually taken).
const quizRows = async (userId: string, moduleIds: string[]) => {
  if (!moduleIds.length) return new Map<string, { attempts: number; passedAt: number | null }>();
  const [rows]: any[] = await pool.query('SELECT moduleId, attempts, passedAt FROM quiz_progress WHERE userId = ? AND moduleId IN (?)', [userId, moduleIds]);
  return new Map<string, { attempts: number; passedAt: number | null }>(rows.map((r: any) => [r.moduleId, { attempts: Number(r.attempts) || 0, passedAt: r.passedAt == null ? null : Number(r.passedAt) }]));
};

const hasProgress = (p: LearningPlan, quiz: Map<string, { attempts: number }>) =>
  p.modules.some(m => m.quizPassed || (quiz.get(m.id)?.attempts || 0) > 0 || m.lessons.some(l => l.completed));

// Courses the member can put on a transcript: their own or joined, with some progress.
export const eligibleCourses = async (userId: string): Promise<{ id: string; title: string; percent: number }[]> => {
  const plans = await getPlansForUser(userId);
  const quiz = await quizRows(userId, moduleIdsOf(plans));
  return plans.filter(p => hasProgress(p, quiz)).map(p => ({ id: p.id, title: p.title, percent: planPercent(p) }));
};

export const buildSnapshot = async (userId: string, planIds: string[]): Promise<TranscriptData> => {
  if (!planIds.length) throw bad('Choose at least one course.');
  const mine = await getPlansForUser(userId);
  const byId = new Map(mine.map(p => [p.id, p]));
  if (planIds.some(id => !byId.has(id))) throw bad('You can only include your own courses.', 403);
  const plans = [...new Set(planIds)].map(id => byId.get(id)!);
  const ids = moduleIdsOf(plans);
  const quiz = await quizRows(userId, ids);

  const [subs]: any[] = ids.length ? await pool.query('SELECT moduleId, MAX(createdAt) AS latest FROM project_submissions WHERE userId = ? AND moduleId IN (?) GROUP BY moduleId', [userId, ids]) : [[]];
  const projectAt = new Map<string, number>(subs.map((s: any) => [s.moduleId, Number(s.latest)]));
  const [certRows]: any[] = await pool.query('SELECT planId, code FROM certificates WHERE userId = ? AND planId IN (?)', [userId, plans.map(p => p.id)]);
  const certOf = new Map<string, string>(certRows.map((c: any) => [c.planId, c.code]));

  const courses: TranscriptCourse[] = plans.map(p => {
    const latest = p.modules.map(m => projectAt.get(m.id)).filter((x): x is number => typeof x === 'number');
    const completed = p.modules.length > 0 && p.modules.every(m => m.quizPassed);
    return {
      title: p.title, status: completed ? 'completed' : 'in_progress', percent: planPercent(p), quizAverage: quizAverage([p]),
      certificate: certOf.get(p.id) || null,
      projects: { count: latest.length, latest: latest.length ? Math.max(...latest) : null },
      modules: p.modules.map((m, i) => {
        const q = quiz.get(m.id);
        const attempts = q?.attempts || 0;
        return {
          // Locked modules (earlier quiz not passed, as isUnlocked in progress.ts) show as not started.
          n: i + 1, title: m.title, started: Boolean(m.quizPassed) || ((i === 0 || Boolean(p.modules[i - 1].quizPassed)) && (m.lessons.length > 0 || attempts > 0)),
          bestScore: attempts > 0 || m.quizPassed ? (m.quizScore ?? null) : null, attempts, passed: Boolean(m.quizPassed),
          passedAt: m.quizPassed ? q?.passedAt ?? null : null,
          lessonsDone: m.lessons.filter(l => l.completed).length, lessonsTotal: m.lessons.length,
        };
      }),
    };
  });

  const [[user]]: any[] = await pool.query('SELECT name FROM users WHERE id = ?', [userId]);
  const [[rev]]: any[] = await pool.query('SELECT COUNT(*) AS n, SUM(correct) AS ok FROM review_log WHERE userId = ?', [userId]);
  // Learning since: the earliest study day. Stored as a calendar day and shown at noon UTC, so it reads as
  // the same date in every time zone (midnight would show the day before west of UTC).
  const [[first]]: any[] = await pool.query(`SELECT (SELECT DATE_FORMAT(MIN(day), '%Y-%m-%d') FROM activity_days WHERE userId = ?) AS day,
      (SELECT MIN(completedAt) FROM lesson_progress WHERE userId = ?) AS lesson`, [userId, userId]);
  const days = [first?.day, first?.lesson != null ? new Date(Number(first.lesson)).toISOString().slice(0, 10) : null].filter((d): d is string => Boolean(d)).sort();
  const streak = await getStreak(userId, 0);
  const reviewAnswered = Number(rev?.n) || 0;

  return {
    name: String(user?.name || 'Learner').slice(0, 120), issuedAt: Date.now(), learningSince: days.length ? Date.parse(days[0] + 'T12:00:00Z') : null,
    summary: {
      courses: courses.length, completed: courses.filter(c => c.status === 'completed').length,
      lessonsFinished: plans.reduce((n, p) => n + p.modules.reduce((k, m) => k + m.lessons.filter(l => l.completed).length, 0), 0),
      modulesPassed: plans.reduce((n, p) => n + p.modules.filter(m => m.quizPassed).length, 0),
      modulesTotal: plans.reduce((n, p) => n + p.modules.length, 0),
      quizAverage: quizAverage(plans), projects: courses.reduce((n, c) => n + c.projects.count, 0),
    },
    habits: { reviewAnswered, reviewCorrectPct: reviewAnswered ? Math.round(((Number(rev.ok) || 0) / reviewAnswered) * 100) : null, studyDays: streak.total, bestStreak: streak.best },
    courses,
  };
};

export const issueTranscript = async (userId: string, planIds: string[]): Promise<{ code: string; issuedAt: number }> => {
  const data = await buildSnapshot(userId, planIds);
  const t = { code: code(), issuedAt: data.issuedAt };
  await pool.query('INSERT INTO transcripts SET ?', [{ ...t, userId, data: JSON.stringify(data) }]);
  return t;
};

export const listTranscripts = async (userId: string): Promise<{ code: string; issuedAt: number; courses: number }[]> => {
  const [rows]: any[] = await pool.query('SELECT code, issuedAt, JSON_LENGTH(data, \'$.courses\') AS courses FROM transcripts WHERE userId = ? ORDER BY issuedAt DESC, code', [userId]);
  return rows.map((r: any) => ({ code: r.code, issuedAt: Number(r.issuedAt), courses: Number(r.courses) || 0 }));
};

export const withdrawTranscript = async (userId: string, value: string): Promise<boolean> => {
  const [res]: any = await pool.query('DELETE FROM transcripts WHERE code = ? AND userId = ?', [value, userId]);
  return res.affectedRows > 0;
};

// Public: the snapshot as issued, plus whether each certificate on it still exists.
export const lookupTranscript = async (value: string): Promise<{ code: string; issuedAt: number; data: TranscriptData; certificatesLive: Record<string, boolean> } | null> => {
  if (!/^[\w-]{8,32}$/.test(value)) return null;
  const [rows]: any[] = await pool.query('SELECT code, issuedAt, data FROM transcripts WHERE code = ?', [value]);
  if (!rows[0]) return null;
  const data: TranscriptData = typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data;
  const wanted = data.courses.map(c => c.certificate).filter((c): c is string => Boolean(c));
  const [live]: any[] = wanted.length ? await pool.query('SELECT code FROM certificates WHERE code IN (?)', [wanted]) : [[]];
  const have = new Set(live.map((c: any) => c.code));
  return { code: rows[0].code, issuedAt: Number(rows[0].issuedAt), data, certificatesLive: Object.fromEntries(wanted.map(c => [c, have.has(c)])) };
};
