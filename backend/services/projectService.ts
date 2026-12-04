// Module projects: a small hands-on task at the end of each module, and teacher-style feedback on
// what the learner hands in. The brief is written once per module and shared by everyone on the
// course; submissions and feedback belong to each learner.
import { v4 as uuid } from 'uuid';
import { pool } from './database';
import { GENERATE } from './aiService';
import { getModule, getTutorContext } from './planService';
import { planMaterial, relevant } from './materials';

const parse = (v: any, d: any) => { try { return typeof v === 'string' ? JSON.parse(v) : v ?? d; } catch { return d; } };
const bad = (message: string) => Object.assign(new Error(message), { status: 400 });

export interface Project { title: string; brief: string; steps: string[]; deliverable: string; criteria: string[] }
export interface Submission { id: string; work: string; feedback: any; createdAt: number }

const submissions = async (userId: string, moduleId: string): Promise<Submission[]> => {
  const [rows]: any[] = await pool.query('SELECT id, work, feedback, createdAt FROM project_submissions WHERE userId = ? AND moduleId = ? ORDER BY createdAt DESC LIMIT 20', [userId, moduleId]);
  return rows.map((r: any) => ({ id: r.id, work: r.work, feedback: parse(r.feedback, null), createdAt: Number(r.createdAt) }));
};

export const getProject = async (userId: string, planId: string, moduleId: string) => {
  const [rows]: any[] = await pool.query('SELECT project FROM plan_modules WHERE id = ? AND planId = ?', [moduleId, planId]);
  return { project: parse(rows[0]?.project, null) as Project | null, submissions: await submissions(userId, moduleId) };
};

const making = new Map<string, Promise<void>>();

// Writes the brief the first time anyone opens it.
export const makeProject = async (userId: string, planId: string, moduleId: string) => {
  const have = await getProject(userId, planId, moduleId);
  if (have.project) return have;
  let work = making.get(moduleId);
  if (!work) {
    work = (async () => {
      const [m, meta, own] = await Promise.all([getModule(moduleId, planId), getTutorContext(planId), planMaterial(planId)]);
      if (!m) throw bad('Module not found.');
      const about = `${m.title} ${m.description} ${m.lessons.map(l => l.title).join(' ')}`;
      const project: Project = await GENERATE.project({ planTitle: meta?.title, title: m.title, description: m.description, lessons: m.lessons, preferences: meta?.preferences, material: own ? { name: own.name, text: relevant(own.text, about, 12_000) } : undefined });
      await pool.query('UPDATE plan_modules SET project = ? WHERE id = ? AND project IS NULL', [JSON.stringify(project), moduleId]);
    })().finally(() => making.delete(moduleId));
    making.set(moduleId, work);
  }
  await work;
  return getProject(userId, planId, moduleId);
};

export const submitProject = async (userId: string, planId: string, moduleId: string, work: unknown) => {
  const text = typeof work === 'string' ? work.trim() : '';
  if (text.length < 20) throw bad('Add your work first: paste your code, answer or write-up.');
  if (text.length > 40_000) throw bad('That is too long. Please keep it under 40,000 characters.');
  const { project } = await getProject(userId, planId, moduleId);
  if (!project) throw bad('This module has no project yet.');
  const [m, meta] = await Promise.all([getModule(moduleId, planId), getTutorContext(planId)]);
  const previous = (await submissions(userId, moduleId))[0];
  const feedback = await GENERATE.feedback({ planTitle: meta?.title, moduleTitle: m?.title, project, work: text, preferences: meta?.preferences, previous: previous?.feedback });
  await pool.query('INSERT INTO project_submissions SET ?', [{ id: `sub-${uuid()}`, userId, moduleId, work: text, feedback: JSON.stringify(feedback), createdAt: Date.now() }]);
  return getProject(userId, planId, moduleId);
};

export interface ProjectLibraryItem {
  planId: string;
  planTitle: string;
  moduleId: string;
  moduleTitle: string;
  projectTitle: string;
  deliverable: string;
  submissionCount: number;
  lastSubmittedAt: number | null;
  verdict: string | null;
}

export const listUserProjects = async (userId: string): Promise<ProjectLibraryItem[]> => {
  const [rows]: any[] = await pool.query(
    `SELECT p.id AS planId, p.title AS planTitle, m.id AS moduleId, m.title AS moduleTitle, m.project,
            (SELECT COUNT(*) FROM project_submissions s WHERE s.userId = ? AND s.moduleId = m.id) AS submissionCount,
            (SELECT MAX(s.createdAt) FROM project_submissions s WHERE s.userId = ? AND s.moduleId = m.id) AS lastSubmittedAt,
            (SELECT s.feedback FROM project_submissions s WHERE s.userId = ? AND s.moduleId = m.id ORDER BY s.createdAt DESC LIMIT 1) AS latestFeedback
     FROM plan_modules m
     JOIN learning_plans p ON p.id = m.planId
     WHERE m.project IS NOT NULL
       AND (p.ownerId = ? OR EXISTS (SELECT 1 FROM plan_members pm WHERE pm.planId = p.id AND pm.userId = ?))
     ORDER BY COALESCE(lastSubmittedAt, 0) DESC, p.createdAt DESC, m.position ASC`,
    [userId, userId, userId, userId, userId],
  );
  return rows.map((r: any) => {
    const proj = parse(r.project, null);
    const fb = parse(r.latestFeedback, null);
    return {
      planId: r.planId,
      planTitle: r.planTitle,
      moduleId: r.moduleId,
      moduleTitle: r.moduleTitle,
      projectTitle: proj?.title || r.moduleTitle,
      deliverable: proj?.deliverable || '',
      submissionCount: Number(r.submissionCount || 0),
      lastSubmittedAt: r.lastSubmittedAt ? Number(r.lastSubmittedAt) : null,
      verdict: fb?.verdict || (fb?.passed === true ? 'Strong' : fb?.passed === false ? 'Needs revision' : null),
    };
  });
};
