import { PoolConnection } from 'mysql2/promise';
import { v4 as uuid } from 'uuid';
import { ExportData, LearningPlan, Lesson, Module, QuizQuestion, Source } from '../types';
import { pool } from './database';
import { getUserById, updateUser } from './mysqlService';
import { parse } from './planMeta';
import { addCards, dropLessonCards } from './reviewService';
import { highlightsByLesson, importHighlights } from './highlights';
import { cleanPreferences } from './preferences';
import { SAMPLE_COURSE, SAMPLE_TOPIC } from './sampleCourse';

// Courses are shared by everyone on a plan. Progress (lessons finished, quizzes passed) belongs to one person.
export const PASS_MARK = 0.7;

const str = (v: unknown, max: number, fallback = ''): string => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback);
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const bad = (message: string) => Object.assign(new Error(message), { status: 400 });

const transaction = async <T>(work: (c: PoolConnection) => Promise<T>): Promise<T> => {
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const result = await work(c);
    await c.commit();
    return result;
  } catch (error) {
    await c.rollback();
    throw error;
  } finally {
    c.release();
  }
};

const cleanSources = (v: unknown): Source[] => list(v).filter(x => {
  try { return typeof x?.url === 'string' && x.url.length < 2000 && /^https?:$/.test(new URL(x.url).protocol); } catch { return false; }
}).slice(0, 12).map(x => ({ url: x.url, title: str(x.title, 200, x.url) }));

export { getPlanMeta } from './planMeta';

// --- Reading ---
const assemble = async (planRows: any[], userId: string, summary = false): Promise<LearningPlan[]> => {
  if (!planRows.length) return [];
  const planIds = planRows.map(p => p.id);
  const [modules]: any[] = await pool.query(
    summary
      ? 'SELECT id, planId, title, description, position, COALESCE(JSON_LENGTH(quiz), 0) AS quizCount FROM plan_modules WHERE planId IN (?) ORDER BY position'
      : 'SELECT * FROM plan_modules WHERE planId IN (?) ORDER BY position',
    [planIds]
  );
  const moduleIds = modules.map((m: any) => m.id);
  const [lessons]: any[] = moduleIds.length
    ? await pool.query(
        summary
          ? 'SELECT id, moduleId, title, description, concepts, (contentParts IS NOT NULL AND JSON_LENGTH(contentParts) > 0) AS hasContent, (previousContent IS NOT NULL) AS hasPrevious FROM plan_lessons WHERE moduleId IN (?) ORDER BY position'
          : 'SELECT * FROM plan_lessons WHERE moduleId IN (?) ORDER BY position',
        [moduleIds]
      )
    : [[]];
  const [done]: any[] = moduleIds.length ? await pool.query('SELECT lp.lessonId FROM lesson_progress lp JOIN plan_lessons l ON l.id = lp.lessonId WHERE lp.userId = ? AND l.moduleId IN (?)', [userId, moduleIds]) : [[]];
  const [quizzes]: any[] = moduleIds.length ? await pool.query('SELECT * FROM quiz_progress WHERE userId = ? AND moduleId IN (?)', [userId, moduleIds]) : [[]];
  const finished = new Set(done.map((r: any) => r.lessonId));
  const results = new Map<string, any>(quizzes.map((r: any) => [r.moduleId, r]));

  const byModule = new Map<string, Lesson[]>();
  for (const l of lessons) {
    const lesson: Lesson = { id: l.id, title: l.title, description: l.description || '', concepts: parse(l.concepts, []), completed: finished.has(l.id) };
    if (summary) {
      lesson.hasContent = Boolean(l.hasContent);
      if (l.hasPrevious) lesson.canRestore = true;
    } else {
      const content = cleanParts(parse(l.contentParts, null)), exercises = cleanParts(parse(l.exercises, null), true);
      if (content.length) lesson.contentParts = content;
      if (exercises.length) lesson.exercises = exercises;
      const sources = cleanSources(parse(l.sources, []));
      if (sources.length) { lesson.sources = sources; lesson.checkedAt = Number(l.checkedAt) || undefined; }
      if (l.previousContent) lesson.canRestore = true;
      if (l.referencesChecked) lesson.referencesChecked = true;
    }
    let arr = byModule.get(l.moduleId);
    if (!arr) { arr = []; byModule.set(l.moduleId, arr); }
    arr.push(lesson);
  }
  const byPlan = new Map<string, Module[]>();
  for (const m of modules) {
    const r = results.get(m.id);
    const module: Module = { id: m.id, title: m.title, description: m.description || '', lessons: byModule.get(m.id) || [], quizPassed: Boolean(r?.passed) };
    if (summary) {
      const qCount = Number(m.quizCount) || 0;
      if (qCount > 0) module.quizCount = qCount;
    } else {
      const quiz = parse(m.quiz, null);
      if (quiz) module.quiz = quiz;
      const project = parse(m.project, null);
      if (project) module.project = project;
    }
    if (r) module.quizScore = r.bestScore;
    let arr = byPlan.get(m.planId);
    if (!arr) { arr = []; byPlan.set(m.planId, arr); }
    arr.push(module);
  }
  const [mats]: any[] = planRows.length ? await pool.query("SELECT planId, name, LEFT(text, 6) = '[Page ' AS hasPages FROM plan_materials WHERE planId IN (?)", [planRows.map(p => p.id)]) : [[]];
  const material = new Map<string, { material: string; hasMaterialPages: boolean }>(mats.map((m: any) => [m.planId, { material: m.name, hasMaterialPages: Boolean(m.hasPages) }]));

  // Attach cohort assignment info (name, due date, instructor, member count) when this learner belongs to a cohort for the plan
  const cohortByPlan = new Map<string, { id: string; name: string; dueAt: number | null; addedAt: number; assignedByName: string; memberCount: number }>();
  try {
    const [cohRows]: any[] = await pool.query(
      `SELECT c.id, c.name, c.planId, c.dueAt, cm.addedAt,
              COALESCE(NULLIF(u.username, ''), u.name, 'Instructor') AS assignedByName,
              (SELECT COUNT(*) FROM cohort_members cm2 WHERE cm2.cohortId = c.id) AS memberCount
       FROM cohort_members cm
       JOIN cohorts c ON c.id = cm.cohortId
       LEFT JOIN users u ON u.id = c.createdBy
       WHERE cm.userId = ? AND c.planId IN (?)
       ORDER BY c.dueAt IS NULL ASC, c.dueAt ASC`,
      [userId, planIds],
    );
    for (const r of cohRows) {
      const pid = String(r.planId);
      if (!cohortByPlan.has(pid)) {
        cohortByPlan.set(pid, {
          id: String(r.id),
          name: String(r.name),
          dueAt: r.dueAt ? Number(r.dueAt) : null,
          addedAt: Number(r.addedAt) || Date.now(),
          assignedByName: String(r.assignedByName || 'Instructor'),
          memberCount: Number(r.memberCount) || 1,
        });
      }
    }
  } catch { /* cohorts table may not exist on older DBs */ }

  return planRows.map(p => ({
    ...material.get(p.id),
    ...(cohortByPlan.has(p.id) ? { cohort: cohortByPlan.get(p.id) } : {}),
    ...(summary ? { summary: true } : {}),
    id: p.id, ownerId: p.ownerId, topic: p.topic, title: p.title, chatPersona: p.chatPersona,
    ...(cleanPreferences(parse(p.preferences, null)) ? { preferences: cleanPreferences(parse(p.preferences, null))! } : {}),
    useSources: Boolean(p.useSources), autoWrite: Boolean(p.autoWrite), modules: byPlan.get(p.id) || [], isCollaborative: Boolean(p.isCollaborative), collaborators: parse(p.collaborators, []),
  }));
};

const COLUMNS = 'id, ownerId, topic, title, chatPersona, preferences, useSources, autoWrite, collaborators, isCollaborative';
export const getPlan = async (planId: string, userId: string): Promise<LearningPlan | null> => {
  const [rows]: any[] = await pool.query(`SELECT ${COLUMNS} FROM learning_plans WHERE id = ?`, [planId]);
  return (await assemble(rows, userId))[0] || null;
};
export const getPlansForUser = async (userId: string, summary = false): Promise<LearningPlan[]> => {
  const [rows]: any[] = await pool.query(`SELECT ${COLUMNS} FROM learning_plans WHERE ownerId = ? OR JSON_CONTAINS(collaborators, CAST(? AS JSON))`, [userId, JSON.stringify(userId)]);
  return assemble(rows, userId, summary);
};
export const getAllPlans = async () => {
  const [rows]: any[] = await pool.query(`SELECT ${COLUMNS} FROM learning_plans`);
  const [modCounts]: any[] = await pool.query('SELECT planId, COUNT(*) AS cnt FROM plan_modules GROUP BY planId');
  const [lesCounts]: any[] = await pool.query(
    `SELECT m.planId, COUNT(l.id) AS total,
            SUM(CASE WHEN lp.lessonId IS NOT NULL THEN 1 ELSE 0 END) AS done
       FROM plan_modules m
       JOIN plan_lessons l ON l.moduleId = m.id
       LEFT JOIN lesson_progress lp ON lp.lessonId = l.id AND lp.userId = (
         SELECT ownerId FROM learning_plans p WHERE p.id = m.planId LIMIT 1
       )
      GROUP BY m.planId`,
  );
  const modMap = new Map<string, number>(modCounts.map((r: any) => [r.planId, Number(r.cnt) || 0]));
  const lesMap = new Map<string, { total: number; done: number }>(
    lesCounts.map((r: any) => [r.planId, { total: Number(r.total) || 0, done: Number(r.done) || 0 }]),
  );
  return rows.map((p: any) => {
    const stats = lesMap.get(p.id) || { total: 0, done: 0 };
    return {
      ...p,
      modules: [],
      collaborators: parse(p.collaborators, []),
      isCollaborative: Boolean(p.isCollaborative),
      moduleCount: modMap.get(p.id) || 0,
      lessonCount: stats.total,
      completedCount: stats.done,
    };
  });
};

// What the tutor needs to know about where the learner is.
export const getTutorContext = async (planId: string, lessonId?: string) => {
  const [rows]: any[] = await pool.query('SELECT title, chatPersona, preferences, useSources FROM learning_plans WHERE id = ?', [planId]);
  if (!rows.length) return null;
  let lesson: { title: string; moduleTitle: string; text: string } | null = null;
  if (lessonId) {
    const [l]: any[] = await pool.query('SELECT l.title, l.description, l.contentParts, m.title AS moduleTitle FROM plan_lessons l JOIN plan_modules m ON m.id = l.moduleId WHERE l.id = ? AND m.planId = ?', [lessonId, planId]);
    if (l.length) {
      const parts = parse(l[0].contentParts, []).map((p: any) => [p.header && `## ${p.header}`, p.type === 'code' ? `\`\`\`${p.language || ''}\n${p.content}\n\`\`\`` : p.type === 'image' ? `[Picture: ${p.image?.caption ?? ''}]` : p.type === 'video' ? `[Video: ${p.video?.title ?? ''}] ${p.content ?? ''}` : p.type === 'diagram' ? `[Diagram: ${p.caption ?? ''}]\n${p.content}` : p.content].filter(Boolean).join('\n'));
      lesson = { title: l[0].title, moduleTitle: l[0].moduleTitle, text: [l[0].description, ...parts].join('\n\n').slice(0, 24000) };
    }
  }
  return { title: rows[0].title as string, persona: (rows[0].chatPersona || '') as string, preferences: parse(rows[0].preferences, null), useSources: Boolean(rows[0].useSources), lesson };
};

// --- Writing courses ---
// Lesson parts from a backup (or stored before this check) can be any shape. Only well-formed parts reach the app,
// so one odd part can never break a lesson page, the course book or search: anything else is dropped, and text
// fields that hold a number or the like become text.
const PART_TYPES = ['explanation', 'code', 'exercise', 'diagram', 'image', 'video'];
const asText = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : undefined);
const cleanParts = (parts: unknown, exercises = false): any[] => list(parts).flatMap((p: any) => {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return [];
  if (!exercises && !PART_TYPES.includes(p.type)) return [];
  const out: any = { ...p };
  for (const k of ['content', 'header', 'question', 'caption', 'language']) if (k in out) { const t = asText(out[k]); if (t === undefined) delete out[k]; else out[k] = t; }
  if ('options' in out && !(Array.isArray(out.options) && out.options.every((o: unknown) => typeof o === 'string'))) delete out.options;
  if ('sources' in out && !(Array.isArray(out.sources) && out.sources.every((n: unknown) => Number.isInteger(n) && (n as number) > 0))) delete out.sources;
  const media = (v: any, need: string, also: string[]) => {
    if (!v || typeof v !== 'object' || typeof v[need] !== 'string') return null;
    const m: any = { ...v };
    for (const k of also) if (k in m && typeof m[k] !== 'string') delete m[k];
    return m;
  };
  if (out.type === 'image') { out.image = media(out.image, 'src', ['caption', 'article', 'page']); if (!out.image) return []; }
  if (out.type === 'video') { out.video = media(out.video, 'id', ['title', 'channel']); if (!out.video) return []; }
  if (exercises && typeof out.question !== 'string') return [];
  return [out];
});

const insertPlan = async (c: PoolConnection, ownerId: string, plan: any, withProgress: boolean): Promise<string> => {
  const planId = `plan-${uuid()}`;
  await c.query('INSERT INTO learning_plans SET ?', [{ id: planId, ownerId, topic: str(plan?.topic, 500, 'Untitled'), title: str(plan?.title, 500, 'Untitled plan'), chatPersona: str(plan?.chatPersona, 4000), preferences: cleanPreferences(plan?.preferences) ? JSON.stringify(cleanPreferences(plan.preferences)) : null, useSources: plan?.useSources !== false, autoWrite: plan?.autoWrite !== false, modules: '[]', isCollaborative: false, collaborators: '[]' }]);
  for (const [mi, m] of list(plan?.modules).slice(0, 40).entries()) {
    const moduleId = `mod-${uuid()}`;
    const quiz = cleanQuiz(m?.quiz);
    const project = m?.project && typeof m.project === 'object' && typeof m.project.title === 'string' ? JSON.stringify(m.project) : null;
    await c.query('INSERT INTO plan_modules SET ?', [{ id: moduleId, planId, position: mi, title: str(m?.title, 300, `Module ${mi + 1}`), description: str(m?.description, 2000), quiz: quiz.length ? JSON.stringify(quiz) : null, project }]);
    if (withProgress && m?.quizPassed) {
      await c.query('INSERT INTO quiz_progress SET ?', [{ userId: ownerId, moduleId, passed: true, bestScore: Math.min(100, Math.max(0, Math.round(Number(m.quizScore) || 0))), attempts: 1, updatedAt: Date.now() }]);
      await addCards(c, ownerId, moduleId, quiz.map(() => true));
    }
    for (const [li, l] of list(m?.lessons).slice(0, 60).entries()) {
      const lessonId = await insertLesson(c, moduleId, li, l);
      if (withProgress) {
        if (l?.completed) await c.query('INSERT INTO lesson_progress SET ?', [{ userId: ownerId, lessonId, completedAt: Date.now() }]);
        await importHighlights(c, ownerId, planId, lessonId, l?.highlights);
      }
    }
  }
  return planId;
};

export const insertCourseWithProgress = async (userId: string, course: any): Promise<string> =>
  transaction(c => insertPlan(c, userId, course, true));

// The sample course ("Learn How to Learn"), copied into an account once. The user's row is locked while
// checking, so a double click or two tabs can't add it twice. Returns the new course's id, or null if the
// account already has it.
export const addSampleCourse = async (userId: string): Promise<string | null> => transaction(async c => {
  await c.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
  const [have]: any[] = await c.query('SELECT id FROM learning_plans WHERE ownerId = ? AND topic = ? LIMIT 1', [userId, SAMPLE_TOPIC]);
  return have.length ? null : insertPlan(c, userId, SAMPLE_COURSE, true);
});

const insertLesson = async (c: PoolConnection, moduleId: string, position: number, l: any): Promise<string> => {
  const id = `les-${uuid()}`;
  const content = cleanParts(l?.contentParts), exercises = cleanParts(l?.exercises, true);
  await c.query('INSERT INTO plan_lessons SET ?', [{
    id, moduleId, position, title: str(l?.title, 300, `Lesson ${position + 1}`), description: str(l?.description, 2000),
    concepts: JSON.stringify(list(l?.concepts).filter(x => typeof x === 'string').slice(0, 20)),
    contentParts: content.length ? JSON.stringify(content) : null, exercises: exercises.length ? JSON.stringify(exercises) : null,
    sources: cleanSources(l?.sources).length ? JSON.stringify(cleanSources(l.sources)) : null, checkedAt: Number.isFinite(l?.checkedAt) ? Math.round(l.checkedAt) : null,
  }]);
  return id;
};

export const createPlan = async (userId: string, outline: any): Promise<LearningPlan> => {
  const id = await transaction(c => insertPlan(c, userId, outline, false));
  return (await getPlan(id, userId))!;
};
export const deletePlan = async (planId: string) => { await pool.query('DELETE FROM learning_plans WHERE id = ?', [planId]); };
export const deleteAllPlansForUser = async (userId: string) => { await pool.query('DELETE FROM learning_plans WHERE ownerId = ?', [userId]); };

// Ids come from the address, so always check that they belong to the plan.
export const moduleInPlan = async (moduleId: string, planId: string): Promise<boolean> => {
  const [rows]: any[] = await pool.query('SELECT 1 FROM plan_modules WHERE id = ? AND planId = ?', [moduleId, planId]);
  return rows.length > 0;
};
export const lessonInPlan = async (lessonId: string, planId: string): Promise<boolean> => {
  const [rows]: any[] = await pool.query('SELECT 1 FROM plan_lessons l JOIN plan_modules m ON m.id = l.moduleId WHERE l.id = ? AND m.planId = ?', [lessonId, planId]);
  return rows.length > 0;
};
export const getModule = async (moduleId: string, planId: string) => {
  const [rows]: any[] = await pool.query('SELECT title, description, quiz IS NOT NULL AS hasQuiz FROM plan_modules WHERE id = ? AND planId = ?', [moduleId, planId]);
  if (!rows.length) return null;
  const [lessons]: any[] = await pool.query('SELECT title, description FROM plan_lessons WHERE moduleId = ? ORDER BY position', [moduleId]);
  return { title: rows[0].title as string, description: (rows[0].description || '') as string, hasQuiz: Boolean(rows[0].hasQuiz), lessons: lessons as { title: string; description: string }[] };
};
export const getLesson = async (lessonId: string, planId: string) => {
  const [rows]: any[] = await pool.query('SELECT l.title, l.description, l.concepts, l.contentParts IS NOT NULL AS hasContent, l.exercises IS NOT NULL AS hasExercises FROM plan_lessons l JOIN plan_modules m ON m.id = l.moduleId WHERE l.id = ? AND m.planId = ?', [lessonId, planId]);
  if (!rows.length) return null;
  const l = rows[0];
  return { title: l.title as string, description: (l.description || '') as string, concepts: parse(l.concepts, []) as string[], hasContent: Boolean(l.hasContent), hasExercises: Boolean(l.hasExercises) };
};

// The first version saved wins, so two people generating at once cannot overwrite each other.
export const addLessons = (moduleId: string, lessons: unknown) => transaction(async c => {
  if (!list(lessons).length) throw bad('There are no lessons to save.');
  await c.query('SELECT id FROM plan_modules WHERE id = ? FOR UPDATE', [moduleId]);
  const [existing]: any[] = await c.query('SELECT 1 FROM plan_lessons WHERE moduleId = ? LIMIT 1', [moduleId]);
  if (existing.length) return;
  for (const [i, l] of list(lessons).slice(0, 60).entries()) await insertLesson(c, moduleId, i, { title: l?.title, description: l?.description, concepts: l?.concepts });
});
export const saveContent = async (lessonId: string, parts: unknown, sources: Source[] = [], referencesChecked = false) => {
  const cleaned = cleanParts(parts);
  if (!cleaned.length) throw bad('There is no lesson content to save.');
  const clean = cleanSources(sources);
  await pool.query('UPDATE plan_lessons SET contentParts = ?, sources = ?, checkedAt = ?, referencesChecked = ? WHERE id = ? AND contentParts IS NULL', [JSON.stringify(cleaned), clean.length ? JSON.stringify(clean) : null, clean.length ? Date.now() : null, referencesChecked, lessonId]);
};
// Replaces a lesson and keeps the version it replaced.
export const replaceContent = (lessonId: string, parts: unknown, sources: Source[], referencesChecked = false) => transaction(async c => {
  const cleaned = cleanParts(parts);
  if (!cleaned.length) throw bad('There is no lesson content to save.');
  const [rows]: any[] = await c.query('SELECT contentParts, sources, checkedAt, referencesChecked FROM plan_lessons WHERE id = ? FOR UPDATE', [lessonId]);
  if (!rows.length) return;
  const clean = cleanSources(sources);
  const before = { parts: parse(rows[0].contentParts, []), sources: parse(rows[0].sources, []), checkedAt: rows[0].checkedAt, referencesChecked: rows[0].referencesChecked };
  await dropLessonCards(c, lessonId); // the questions may no longer be true
  await c.query('UPDATE plan_lessons SET contentParts = ?, sources = ?, checkedAt = ?, referencesChecked = ?, previousContent = ?, quickReview = NULL WHERE id = ?', [JSON.stringify(cleaned), clean.length ? JSON.stringify(clean) : null, clean.length ? Date.now() : null, referencesChecked, before.parts.length ? JSON.stringify(before) : null, lessonId]);
});
// Swaps the two versions, so undo can itself be undone.
export const restoreContent = (lessonId: string) => transaction(async c => {
  const [rows]: any[] = await c.query('SELECT previousContent, contentParts, sources, checkedAt, referencesChecked FROM plan_lessons WHERE id = ? FOR UPDATE', [lessonId]);
  const old = parse(rows[0]?.previousContent, null);
  if (!old) throw bad('There is no earlier version of this lesson.');
  const now = { parts: parse(rows[0].contentParts, []), sources: parse(rows[0].sources, []), checkedAt: rows[0].checkedAt, referencesChecked: rows[0].referencesChecked };
  await dropLessonCards(c, lessonId); // the questions may no longer be true
  await c.query('UPDATE plan_lessons SET contentParts = ?, sources = ?, checkedAt = ?, referencesChecked = ?, previousContent = ?, quickReview = NULL WHERE id = ?', [JSON.stringify(old.parts), old.sources?.length ? JSON.stringify(old.sources) : null, old.checkedAt || null, Boolean(old.referencesChecked), JSON.stringify(now), lessonId]);
});
export const setPlanSettings = async (planId: string, settings: { useSources?: boolean; autoWrite?: boolean }) => { await pool.query('UPDATE learning_plans SET ? WHERE id = ?', [settings, planId]); };
// What comes after a lesson, if it still has to be written: the next lesson, or the quiz after the last one.
export type Ahead = { kind: 'content' | 'quiz' | 'lessons'; targetId: string } | null;
export const aheadOfLesson = async (planId: string, lessonId: string): Promise<Ahead> => {
  const [here]: any[] = await pool.query('SELECT l.moduleId, l.position, m.quiz IS NOT NULL AS hasQuiz FROM plan_lessons l JOIN plan_modules m ON m.id = l.moduleId JOIN learning_plans p ON p.id = m.planId WHERE l.id = ? AND p.id = ? AND p.autoWrite', [lessonId, planId]);
  if (!here.length) return null;
  const [next]: any[] = await pool.query('SELECT id, contentParts IS NOT NULL AS done FROM plan_lessons WHERE moduleId = ? AND position > ? ORDER BY position LIMIT 1', [here[0].moduleId, here[0].position]);
  if (next.length) return next[0].done ? null : { kind: 'content', targetId: next[0].id };
  return here[0].hasQuiz ? null : { kind: 'quiz', targetId: here[0].moduleId };
};
// The lesson a person reaches by finishing this one, if it is ready to read.
export const readyAfter = async (planId: string, lessonId: string): Promise<string | null> => {
  const [rows]: any[] = await pool.query(`SELECT n.id, n.contentParts IS NOT NULL AS ready FROM plan_lessons l JOIN plan_modules m ON m.id = l.moduleId
    JOIN plan_lessons n ON n.moduleId = l.moduleId AND n.position > l.position WHERE l.id = ? AND m.planId = ? ORDER BY n.position LIMIT 1`, [lessonId, planId]);
  return rows[0]?.ready ? rows[0].id : null;
};
// What comes after a module's quiz: the next module's lesson list, then its first lesson.
// Only once this person has finished the module's lessons, as they would to take the quiz.
export const aheadOfQuiz = async (planId: string, moduleId: string, userId: string): Promise<Ahead> => {
  const [here]: any[] = await pool.query(`SELECT m.position, (SELECT COUNT(*) FROM plan_lessons l WHERE l.moduleId = m.id) AS total,
    (SELECT COUNT(*) FROM lesson_progress x JOIN plan_lessons l ON l.id = x.lessonId WHERE l.moduleId = m.id AND x.userId = ?) AS finished
    FROM plan_modules m JOIN learning_plans p ON p.id = m.planId WHERE m.id = ? AND p.id = ? AND p.autoWrite`, [userId, moduleId, planId]);
  if (!here.length || !here[0].total || here[0].finished < here[0].total) return null;
  const [next]: any[] = await pool.query('SELECT id FROM plan_modules WHERE planId = ? AND position > ? ORDER BY position LIMIT 1', [planId, here[0].position]);
  return next.length ? aheadInModule(planId, next[0].id) : null;
};
export const aheadInModule = async (planId: string, moduleId: string): Promise<Ahead> => {
  const [ok]: any[] = await pool.query('SELECT 1 FROM learning_plans WHERE id = ? AND autoWrite', [planId]);
  if (!ok.length) return null;
  const [first]: any[] = await pool.query('SELECT id, contentParts IS NOT NULL AS done FROM plan_lessons WHERE moduleId = ? ORDER BY position LIMIT 1', [moduleId]);
  if (!first.length) return { kind: 'lessons', targetId: moduleId };
  return first[0].done ? null : { kind: 'content', targetId: first[0].id };
};
export const saveExercises = async (lessonId: string, exercises: unknown) => {
  const cleaned = cleanParts(exercises, true);
  if (!cleaned.length) throw bad('There are no exercises to save.');
  await pool.query('UPDATE plan_lessons SET exercises = ? WHERE id = ? AND exercises IS NULL', [JSON.stringify(cleaned), lessonId]);
};

const cleanQuiz = (quiz: unknown): QuizQuestion[] => list(quiz).filter(q =>
  typeof q?.question === 'string' && list(q.options).length >= 2 && q.options.every((o: unknown) => typeof o === 'string') &&
  Number.isInteger(q.correctOptionIndex) && q.correctOptionIndex >= 0 && q.correctOptionIndex < q.options.length)
  .slice(0, 50).map(q => ({ question: q.question, options: q.options, correctOptionIndex: q.correctOptionIndex, explanation: str(q.explanation, 4000) }));
export const saveQuiz = async (moduleId: string, quiz: unknown) => {
  const questions = cleanQuiz(quiz);
  if (!questions.length) throw bad('There are no valid questions to save.');
  await pool.query('UPDATE plan_modules SET quiz = ? WHERE id = ? AND quiz IS NULL', [JSON.stringify(questions), moduleId]);
};

// --- Progress ---
export const completeLesson = async (userId: string, lessonId: string) => {
  await pool.query('INSERT IGNORE INTO lesson_progress SET ?', [{ userId, lessonId, completedAt: Date.now() }]);
};

// Graded here rather than in the browser, so a score cannot be made up. A passed quiz stays passed.
export const gradeQuiz = async (userId: string, moduleId: string, answers: unknown): Promise<{ score: number; passed: boolean; correct: number; total: number }> => {
  const [rows]: any[] = await pool.query('SELECT quiz FROM plan_modules WHERE id = ?', [moduleId]);
  const quiz: QuizQuestion[] = parse(rows[0]?.quiz, []);
  if (!quiz.length) throw bad('This module has no quiz yet.');
  if (!Array.isArray(answers) || answers.length !== quiz.length || !answers.every(a => Number.isInteger(a) && a >= -1 && a < 50)) {
    throw bad('Please answer every question.');
  }
  const results = quiz.map((q, i) => answers[i] === q.correctOptionIndex);
  const correct = results.filter(Boolean).length;
  const score = Math.round((correct / quiz.length) * 100);
  const passed = correct / quiz.length >= PASS_MARK;
  const now = Date.now();
  // passedAt is set once, when a module goes from not passed to passed (a transcript's "date passed").
  // Passes from before passedAt existed stay NULL: a later practice retake is not their pass date.
  // MySQL applies these left to right, so `passed` here is still the old value.
  await transaction(async c => {
    await c.query(`INSERT INTO quiz_progress (userId, moduleId, passed, bestScore, attempts, updatedAt, passedAt) VALUES (?, ?, ?, ?, 1, ?, ?)
      ON DUPLICATE KEY UPDATE passedAt = IF(VALUES(passed) AND NOT passed, VALUES(updatedAt), passedAt),
        passed = passed OR VALUES(passed), bestScore = GREATEST(bestScore, VALUES(bestScore)), attempts = attempts + 1, updatedAt = VALUES(updatedAt)`, [userId, moduleId, passed, score, now, passed ? now : null]);
    await addCards(c, userId, moduleId, results);
  });
  return { score, passed, correct, total: quiz.length };
};

// --- Backup files ---
export const exportUserData = async (userId: string): Promise<ExportData> => {
  const user = (await getUserById(userId))!;
  const marks = await highlightsByLesson(userId);
  // Each lesson carries its owner's highlights, so an import can put them back on the re-created lesson.
  const plans = (await getPlansForUser(userId)).filter(p => p.ownerId === userId)
    .map(p => ({ ...p, modules: p.modules.map(m => ({ ...m, lessons: m.lessons.map(l => (marks.has(l.id) ? { ...l, highlights: marks.get(l.id) } : l)) })) }));
  return { exportedAt: new Date().toISOString(), user: { name: user.name, avatar: user.avatar, defaultTheme: user.defaultTheme, accent: user.accent ?? null }, plans };
};
export const importUserData = async (userId: string, data: any) => {
  const ok = Array.isArray(data?.plans) && data.plans.every((p: any) => p && typeof p.topic === 'string' && typeof p.title === 'string' && Array.isArray(p.modules));
  if (!ok) throw bad('That file is not a valid backup.');
  // All or nothing: a problem part-way leaves the current plans as they were.
  await transaction(async c => {
    await c.query('DELETE FROM learning_plans WHERE ownerId = ?', [userId]);
    for (const plan of data.plans.slice(0, 200)) await insertPlan(c, userId, plan, true);
  });
  // A backup's look counts only if it was chosen: older backups always say 'system' (and no accent), which must
  // not wipe what the account saved since. Anything a backup lacks or doesn't choose is left as it is.
  const chosen = ['light', 'dark', 'mixed'].includes(data.user?.defaultTheme) ? data.user.defaultTheme : undefined;
  if (data.user) await updateUser(userId, { name: data.user.name, avatar: data.user.avatar, defaultTheme: chosen, accent: data.user.accent });
  return { success: true, message: 'Your backup was imported.' };
};

// Shareable single-course bundle (no private progress, highlights, or collaborators).
export const exportSingleCourse = async (planId: string, userId: string) => {
  const plan = await getPlan(planId, userId);
  if (!plan) throw bad('Course not found.');
  const course = {
    topic: plan.topic,
    title: plan.title,
    chatPersona: plan.chatPersona,
    preferences: plan.preferences ?? null,
    useSources: plan.useSources,
    autoWrite: plan.autoWrite,
    modules: plan.modules.map(m => ({
      title: m.title,
      description: m.description,
      quiz: m.quiz,
      ...(m.project ? { project: m.project } : {}),
      lessons: m.lessons.map(l => ({
        title: l.title,
        description: l.description,
        concepts: l.concepts,
        contentParts: l.contentParts,
        exercises: l.exercises,
        sources: l.sources,
        checkedAt: l.checkedAt,
      })),
    })),
  };
  return { format: 'learning-with-ai-course', version: 1, exportedAt: new Date().toISOString(), course };
};

export const importSingleCourse = async (userId: string, body: any): Promise<{ planId: string }> => {
  const c = body?.course;
  if (!c || typeof c.title !== 'string' || typeof c.topic !== 'string' || !Array.isArray(c.modules) || !c.modules.length) {
    throw bad('That file is not a valid course export.');
  }
  const planId = await transaction(conn => insertPlan(conn, userId, c, false));
  return { planId };
};
