import { v4 as uuid } from 'uuid';
import { AiError, GENERATE, assertBudget, runAs, toAiError } from './aiService';
import { pool } from './mysqlService';
import * as plans from './planService';
import { cleanPreferences } from './preferences';

// Long AI work. The server does all of it and saves the result, so it does not matter if the browser is closed.
export type JobKind = 'plan' | 'lessons' | 'content' | 'exercises' | 'quiz';
export interface Job { id: string; kind: JobKind; status: 'running' | 'done' | 'failed'; step: number; title: string; error: string | null; planId: string | null; targetId: string | null }

const MAX_RUNNING = 3;
const running = new Map<string, Promise<void>>();
let isStopping = false;

const COLUMNS = 'id, kind, status, step, title, error, planId, targetId';
const fail = (status: number, message: string) => new AiError(status, message);
const set = (id: string, values: Record<string, unknown>) => pool.query('UPDATE ai_jobs SET ? WHERE id = ?', [{ ...values, updatedAt: Date.now() }, id]);

// Work left behind by a crash cannot be picked up again.
export const recoverJobs = async () => {
  await pool.query("UPDATE ai_jobs SET status = 'failed', activeKey = NULL, error = 'The app stopped before this finished. Please try again.', updatedAt = ? WHERE status = 'running'", [Date.now()]);
  await pool.query('DELETE FROM ai_jobs WHERE updatedAt < ?', [Date.now() - 7 * 86400000]);
};

// On shutdown, let jobs finish.
export const drainJobs = async () => {
  isStopping = true;
  if (running.size) console.log(`Waiting for ${running.size} AI job(s).`);
  await Promise.allSettled([...running.values()]);
};

const canUse = async (planId: string, userId: string): Promise<boolean> => {
  const meta = await plans.getPlanMeta(planId);
  return Boolean(meta && (meta.ownerId === userId || meta.collaborators.includes(userId)));
};

export const startJob = async (userId: string, body: any): Promise<Job> => {
  if (isStopping) throw fail(503, 'The app is restarting. Please try again in a moment.');
  const kind = body?.kind as JobKind;
  const planId = typeof body?.planId === 'string' ? body.planId : '';
  const targetId = typeof body?.targetId === 'string' ? body.targetId : '';
  let title = '';
  if (kind === 'plan') {
    title = typeof body.topic === 'string' ? body.topic.trim().slice(0, 300) : '';
    if (!title) throw fail(400, 'Please enter a topic.');
  } else if (['lessons', 'content', 'exercises', 'quiz'].includes(kind)) {
    if (!(await canUse(planId, userId))) throw fail(404, 'Plan not found.');
    const found = kind === 'lessons' || kind === 'quiz' ? await plans.getModule(targetId, planId) : await plans.getLesson(targetId, planId);
    if (!found) throw fail(404, 'That part of the course was not found.');
    title = found.title;
  } else throw fail(400, 'Unknown kind of work.');

  const id = `job-${uuid()}`;
  // The same lesson, quiz or exercise set can only be written once at a time, by anyone on the course.
  const activeKey = kind === 'plan' ? id : `${kind}:${targetId}`;
  const [[busy]]: any[] = await pool.query("SELECT COUNT(*) AS n, SUM(activeKey = ?) AS same FROM ai_jobs WHERE status = 'running' AND (userId = ? OR activeKey = ?)", [activeKey, userId, activeKey]);
  if (!Number(busy.same)) {
    if (Number(busy.n) >= MAX_RUNNING) throw fail(429, 'A few things are already being written. Please wait for one to finish.');
    await assertBudget(userId);
    try {
      await pool.query('INSERT INTO ai_jobs SET ?', [{ id, userId, kind, activeKey, status: 'running', step: 0, title: title.slice(0, 300), planId: planId || null, targetId: targetId || null, createdAt: Date.now(), updatedAt: Date.now() }]);
      const work = runAs(userId, () => execute(id, userId, kind, planId, targetId, title, cleanPreferences(body.preferences))).finally(() => running.delete(id));
      running.set(id, work);
      return { id, kind, status: 'running', step: 0, title, error: null, planId: planId || null, targetId: targetId || null };
    } catch (error: any) {
      if (error?.code !== 'ER_DUP_ENTRY') throw error; // someone started it a moment ago: join theirs
    }
  }
  const [rows]: any[] = await pool.query(`SELECT ${COLUMNS} FROM ai_jobs WHERE activeKey = ?`, [activeKey]);
  if (!rows.length) throw fail(409, 'That just finished. Please refresh the page.');
  return rows[0];
};

const execute = async (id: string, userId: string, kind: JobKind, planId: string, targetId: string, topic: string, preferences: ReturnType<typeof cleanPreferences>): Promise<void> => {
  try {
    if (kind === 'plan') {
      const outline = await GENERATE.plan({ topic, preferences });
      await set(id, { step: 1 });
      const plan = await plans.createPlan(userId, { ...outline, topic, preferences });
      await set(id, { step: 2, planId: plan.id }); // saved from here on, whatever happens next
      const first = plan.modules[0];
      if (first) {
        const lessons = await GENERATE.lessons({ title: first.title, description: first.description, preferences });
        await set(id, { step: 3 });
        await plans.addLessons(first.id, lessons);
      }
    } else {
      const meta = await plans.getTutorContext(planId);
      const prefs = meta?.preferences;
      if (kind === 'lessons') {
        const m = await plans.getModule(targetId, planId);
        if (m && !m.lessons.length) {
          const lessons = await GENERATE.lessons({ title: m.title, description: m.description, preferences: prefs });
          await set(id, { step: 1 });
          await plans.addLessons(targetId, lessons);
        }
      } else if (kind === 'quiz') {
        const m = await plans.getModule(targetId, planId);
        if (m && !m.hasQuiz) {
          const quiz = await GENERATE.quiz({ title: m.title, lessons: m.lessons, preferences: prefs });
          await set(id, { step: 1 });
          await plans.saveQuiz(targetId, quiz);
        }
      } else {
        const l = await plans.getLesson(targetId, planId);
        if (l && kind === 'content' && !l.hasContent) {
          const parts = await GENERATE.content({ planTitle: meta?.title, title: l.title, description: l.description, concepts: l.concepts, preferences: prefs });
          await set(id, { step: 1 });
          await plans.saveContent(targetId, parts);
        }
        if (l && kind === 'exercises' && !l.hasExercises) {
          const exercises = await GENERATE.exercises({ title: l.title, description: l.description, concepts: l.concepts, preferences: prefs });
          await set(id, { step: 1 });
          await plans.saveExercises(targetId, exercises);
        }
      }
    }
    await set(id, { status: 'done', activeKey: null });
  } catch (error) {
    const e = toAiError(error);
    console.error(`[job] ${kind} failed: ${e.message}`);
    await set(id, { status: 'failed', activeKey: null, error: e.message }).catch(err => console.error('[job] could not record the failure:', err.message));
  }
};

// Running work on your courses, plus your own failures you have not seen yet.
export const listJobs = async (userId: string): Promise<Job[]> => {
  const [rows]: any[] = await pool.query(`SELECT ${COLUMNS.split(', ').map(c => `j.${c}`).join(', ')} FROM ai_jobs j LEFT JOIN learning_plans p ON p.id = j.planId
    WHERE (j.status = 'running' AND (j.userId = ? OR p.ownerId = ? OR JSON_CONTAINS(p.collaborators, CAST(? AS JSON))))
       OR (j.status = 'failed' AND j.userId = ? AND j.dismissed = FALSE AND j.updatedAt > ?) ORDER BY j.createdAt`,
    [userId, userId, JSON.stringify(userId), userId, Date.now() - 86400000]);
  return rows;
};
export const getJob = async (id: string, userId: string): Promise<Job | null> => {
  const [rows]: any[] = await pool.query(`SELECT ${COLUMNS}, userId FROM ai_jobs WHERE id = ?`, [id]);
  if (!rows.length) return null;
  const { userId: owner, ...job } = rows[0];
  return owner === userId || (job.planId && (await canUse(job.planId, userId))) ? job : null;
};
export const dismissJob = async (id: string, userId: string) => { await pool.query("UPDATE ai_jobs SET dismissed = TRUE WHERE id = ? AND userId = ? AND status = 'failed'", [id, userId]); };
