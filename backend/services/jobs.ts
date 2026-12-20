import { curriculum, type Curriculum } from './learningTools';
import { v4 as uuid } from 'uuid';
import { weakSpots } from './reviewService';
import { checkReferences } from './citations';
import { forgetFile } from './imports';
import { attachMaterial, overview, ownMaterial, planMaterial, relevant } from './materials';
import { AiError, GENERATE, Research, assertBudget, findMedia, research, reviewLesson, runAs, toAiError } from './aiService';
import { pool } from './database';
import * as plans from './planService';
import { cleanPreferences } from './preferences';

// Long AI work. The server does all of it and saves the result, so it does not matter if the browser is closed.
export type JobKind = 'plan' | 'lessons' | 'content' | 'exercises' | 'quiz' | 'refresh';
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

export const previewCourse = async (userId: string, body: any) => {
  const topic = typeof body?.topic === 'string' ? body.topic.trim().slice(0, 300) : '';
  if (!topic) throw fail(400, 'Please enter a topic.');
  await assertBudget(userId);
  const material = await ownMaterial(body.materialId, userId).catch(e => { throw fail(e.status ?? 400, e.message); });
  const draft = await runAs(userId, () => GENERATE.plan({
    topic, preferences: cleanPreferences(body.preferences),
    material: material && { name: material.name, text: overview(material.text) },
  }));
  try { return curriculum(draft); }
  catch { throw fail(502, 'The AI returned an incomplete outline. Try again or start with your own modules.'); }
};

// `ahead` marks a lesson the server started by itself. Those never start another one.
export const startJob = async (userId: string, body: any, ahead = false): Promise<Job> => {
  if (isStopping) throw fail(503, 'The app is restarting. Please try again in a moment.');
  const kind = body?.kind as JobKind;
  const planId = typeof body?.planId === 'string' ? body.planId : '';
  const targetId = typeof body?.targetId === 'string' ? body.targetId : '';
  let title = '';
  let material: Awaited<ReturnType<typeof ownMaterial>> = null;
  let draft: Curriculum | undefined;
  if (kind === 'plan') {
    if (body.outline !== undefined) {
      try { draft = curriculum(body.outline); }
      catch (error: any) { throw fail(400, error.message); }
    }
    material = await ownMaterial(body.materialId, userId).catch(e => { throw fail(e.status ?? 400, e.message); });
    title = typeof body.topic === 'string' ? body.topic.trim().slice(0, 300) : '';
    if (!title && material) title = material.name.replace(/\.[a-z0-9]{1,5}$/i, '');
    if (!title) throw fail(400, 'Please enter a topic.');
  } else if (['lessons', 'content', 'exercises', 'quiz', 'refresh'].includes(kind)) {
    if (!(await canUse(planId, userId))) throw fail(404, 'Plan not found.');
    const found = kind === 'lessons' || kind === 'quiz' ? await plans.getModule(targetId, planId) : await plans.getLesson(targetId, planId);
    if (!found) throw fail(404, 'That part of the course was not found.');
    title = found.title;
    if (kind === 'refresh') {
      if ((await plans.getPlanMeta(planId))!.ownerId !== userId) throw fail(403, 'Only the owner can update a lesson.');
      if (!(found as { hasContent?: boolean }).hasContent) throw fail(400, 'This lesson has not been written yet.');
    }
  } else throw fail(400, 'Unknown kind of work.');

  const id = `job-${uuid()}`;
  // The same lesson, quiz, exercise set, material, or identical topic plan for the same user can only run once at a time.
  const planKey = material
    ? `material:${material.id}`
    : `plan:${userId.slice(0, 36)}:${title.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 60)}`;
  const activeKey = kind === 'plan' ? planKey : `${kind === 'refresh' ? 'content' : kind}:${targetId}`; // updating and writing a lesson exclude each other
  const limit = MAX_RUNNING + (ahead ? 1 : 0);
  await assertBudget(userId);
  const c = await pool.getConnection();
  let started = false;
  let existing: Job | null = null;
  try {
    await c.beginTransaction();
    await c.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    const [[busy]]: any[] = await c.query("SELECT COUNT(*) AS n, SUM(activeKey = ?) AS same FROM ai_jobs WHERE status = 'running' AND (userId = ? OR activeKey = ?)", [activeKey, userId, activeKey]);
    if (Number(busy.same)) {
      const [rows]: any[] = await c.query(`SELECT ${COLUMNS} FROM ai_jobs WHERE activeKey = ?`, [activeKey]);
      if (rows.length) existing = rows[0];
    } else {
      if (Number(busy.n) >= limit) throw fail(429, 'A few things are already being written. Please wait for one to finish.');
      try {
        await c.query('INSERT INTO ai_jobs SET ?', [{ id, userId, kind, activeKey, status: 'running', step: 0, title: title.slice(0, 300), planId: planId || null, targetId: targetId || null, createdAt: Date.now(), updatedAt: Date.now() }]);
        started = true;
      } catch (error: any) {
        if (error?.code !== 'ER_DUP_ENTRY') throw error; // someone started it a moment ago: join theirs
        const [rows]: any[] = await c.query(`SELECT ${COLUMNS} FROM ai_jobs WHERE activeKey = ?`, [activeKey]);
        if (rows.length) existing = rows[0];
      }
    }
    await c.commit();
  } catch (error) {
    await c.rollback();
    throw error;
  } finally {
    c.release();
  }
  if (started) {
    const work = runAs(userId, () => execute(id, userId, kind, planId, targetId, title, cleanPreferences(body.preferences), body.useSources !== false, ahead, material, draft)).finally(() => running.delete(id));
    running.set(id, work);
    return { id, kind, status: 'running', step: 0, title, error: null, planId: planId || null, targetId: targetId || null };
  }
  if (existing) return existing;
  const [rows]: any[] = await pool.query(`SELECT ${COLUMNS} FROM ai_jobs WHERE activeKey = ?`, [activeKey]);
  if (!rows.length) throw fail(409, 'That just finished. Please refresh the page.');
  return rows[0];
};

// Writes one step ahead of the learner, so there is rarely anything to wait for. Not possible right now
// (daily limit, busy, restarting)? Then it is simply written when they get there.
const writeAhead = async (userId: string, planId: string, what: plans.Ahead): Promise<Job | null> => {
  if (!what || isStopping) return null;
  try {
    return await startJob(userId, { kind: what.kind, planId, targetId: what.targetId }, true);
  } catch (error) {
    console.log(`[job] not writing ahead: ${toAiError(error).message}`);
    return null;
  }
};
// Finishing a lesson opens the next one, so write the one after that.
export const prepareAfterFinishing = async (userId: string, planId: string, lessonId: string): Promise<void> => {
  const next = await plans.readyAfter(planId, lessonId);
  if (next) await writeAhead(userId, planId, await plans.aheadOfLesson(planId, next));
};
export const prepareAhead = async (userId: string, planId: string, lessonId: string, moduleId: string): Promise<Job | null> => {
  if (!(await canUse(planId, userId))) throw fail(404, 'Plan not found.');
  return writeAhead(userId, planId, lessonId ? await plans.aheadOfLesson(planId, lessonId) : await plans.aheadOfQuiz(planId, moduleId, userId));
};

// The passages of the learner's material that match some module or lesson.
const excerpt = (m: { name: string; text: string } | null, about: string) => (m ? { name: m.name, text: relevant(m.text, about) } : undefined);

// Page references checked against the learner's own book. The lesson is kept as written if that fails.
const referencesAgainst = (own: { text: string } | null, given: { text: string } | undefined, parts: any[]): { parts: any[]; checked: boolean } => {
  if (!own || !given || !own.text.startsWith('[Page ')) return { parts, checked: false };
  try {
    const r = checkReferences(parts, own.text, given.text);
    console.log(`[job] page references: ${r.kept} kept, ${r.corrected} corrected, ${r.removed} removed`);
    return { parts: r.parts, checked: r.kept + r.corrected + r.removed > 0 };
  } catch (e: any) {
    console.error('[job] page references not checked:', e?.name || 'error');
    return { parts, checked: false };
  }
};

const execute = async (id: string, userId: string, kind: JobKind, planId: string, targetId: string, topic: string, preferences: ReturnType<typeof cleanPreferences>, useSources: boolean, ahead: boolean, material: { id: string; name: string; text: string } | null = null, draft?: Curriculum): Promise<void> => {
  let wrote = false;
  try {
    if (kind === 'plan') {
      const outline = draft ?? await GENERATE.plan({ topic, preferences, material: material && { name: material.name, text: overview(material.text) } });
      await set(id, { step: 1 });
      const plan = await plans.createPlan(userId, { ...outline, topic, preferences, useSources });
      if (material) {
        await attachMaterial(material.id, plan.id);
        await forgetFile(material.id);
      }
      await set(id, { step: 2, planId: plan.id }); // saved from here on, whatever happens next
      const first = plan.modules[0];
      if (first) {
        const lessons = await GENERATE.lessons({ title: first.title, description: first.description, preferences, material: excerpt(material, `${first.title} ${first.description}`) });
        await set(id, { step: 3 });
        await plans.addLessons(first.id, lessons);
      }
    } else {
      const meta = await plans.getTutorContext(planId);
      const prefs = meta?.preferences;
      const own = await planMaterial(planId);
      if (kind === 'lessons') {
        const m = await plans.getModule(targetId, planId);
        if (m && !m.lessons.length) {
          const lessons = await GENERATE.lessons({ title: m.title, description: m.description, preferences: prefs, material: excerpt(own, `${m.title} ${m.description}`) });
          await set(id, { step: 1 });
          await plans.addLessons(targetId, lessons);
          wrote = true;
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
        if (l && ((kind === 'content' && !l.hasContent) || kind === 'refresh')) {
          const about = { planTitle: meta?.title, title: l.title, description: l.description, concepts: l.concepts, material: excerpt(own, `${l.title} ${l.description} ${(l.concepts || []).join(' ')}`) };
          let found: Research | undefined;
          const media = findMedia(about); // pictures and videos, looked for while the research runs
          if (kind === 'refresh') found = await research(about); // the whole point, so a failure is an error
          else if (meta?.useSources) found = await research(about).catch(e => { console.error('[job] research failed:', toAiError(e).message); return undefined; });
          if (kind === 'refresh' && !found?.sources.length) throw fail(502, 'No web sources were found. The lesson was not changed.');
          await set(id, { step: 1 });
          const weak = await weakSpots(userId, planId).catch(() => []);
          const draft = await GENERATE.content({ ...about, preferences: prefs, research: found, media: await media, weak });
          await set(id, { step: 2 });
          const { parts, checked } = referencesAgainst(own, about.material, await reviewLesson({ ...about, research: found }, draft));
          await set(id, { step: 3 });
          if (kind === 'refresh') await plans.replaceContent(targetId, parts, found!.sources, checked);
          else { await plans.saveContent(targetId, parts, found?.sources, checked); wrote = true; }
        }
        if (l && kind === 'exercises' && !l.hasExercises) {
          const exercises = await GENERATE.exercises({ title: l.title, description: l.description, concepts: l.concepts, preferences: prefs });
          await set(id, { step: 1 });
          await plans.saveExercises(targetId, exercises);
        }
      }
    }
    // Trigger write-ahead BEFORE marking this job done so a polling client cannot race ahead
    // of writeAhead and restart the chain with ahead=false; catch errors so completed work still succeeds.
    try {
      if (wrote && !ahead && kind === 'content') await writeAhead(userId, planId, await plans.aheadOfLesson(planId, targetId));
      if (wrote && kind === 'lessons') await writeAhead(userId, planId, await plans.aheadInModule(planId, targetId)); // a new module needs its first lesson
    } catch (aheadErr) {
      console.log(`[job] write-ahead skipped: ${toAiError(aheadErr).message}`);
    }
    await set(id, { status: 'done', activeKey: null });
  } catch (error) {
    const e = toAiError(error);
    console.error(`[job] ${kind} failed: ${e.message}`);
    // Work nobody asked for fails quietly; it is tried again when they get there.
    await set(id, { status: 'failed', activeKey: null, error: e.message, dismissed: ahead }).catch(err => console.error('[job] could not record the failure:', err.message));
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
