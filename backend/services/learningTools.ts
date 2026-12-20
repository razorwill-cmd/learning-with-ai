import { pool } from './database';

export interface Curriculum {
  title: string;
  modules: { title: string; description: string }[];
}

const invalid = (message: string): never => { throw Object.assign(new Error(message), { status: 400 }); };
const field = (value: unknown, max: number, name: string, required = false) => {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) {
    return invalid(`Check ${name} (up to ${max} characters).`);
  }
  return value.trim();
};

// Only an outline can be supplied to a generation job. Never inherit lessons, grades,
// ownership, tutor instructions or identifiers from the browser.
export function curriculum(data: any): Curriculum {
  const title = field(data?.title, 300, 'the course title', true);
  if (!Array.isArray(data.modules) || !data.modules.length || data.modules.length > 40) {
    return invalid('Include between 1 and 40 modules.');
  }
  return { title, modules: data.modules.map((m: any, index: number) => ({
    title: field(m?.title, 300, 'module ' + (index + 1), true),
    description: field(m?.description ?? '', 2000, 'the module description'),
  })) };
}

export function memoryFields(input: any) {
  if (typeof input?.enabled !== 'boolean' || typeof input?.useProgress !== 'boolean') return invalid('Choose your memory settings.');
  return {
    enabled: input.enabled, useProgress: input.useProgress,
    goal: field(input.goal, 300, 'the learning goal'),
    preferences: field(input.preferences, 500, 'teaching preferences'),
    notes: field(input.notes, 1500, 'memory notes'),
  };
}

export async function readMemory(userId: string) {
  const [[row]]: any[] = await pool.query('SELECT enabled, useProgress, goal, preferences, notes FROM tutor_memory WHERE userId=?', [userId]);
  return { enabled: !!row?.enabled, useProgress: !!row?.useProgress, goal: row?.goal || '',
    preferences: row?.preferences || '', notes: row?.notes || '' };
}

export async function saveMemory(userId: string, input: unknown) {
  const fields = memoryFields(input);
  await pool.query('INSERT INTO tutor_memory SET ? ON DUPLICATE KEY UPDATE ?', [{ userId, ...fields }, fields]);
  return fields;
}

export async function forgetMemory(userId: string) {
  await pool.query('DELETE FROM tutor_memory WHERE userId=?', [userId]);
}

export async function tutorMemory(userId: string, authorizedPlan?: string) {
  const { enabled, useProgress, ...profile } = await readMemory(userId);
  if (!enabled) return '';
  let progress: { title: string; passed: boolean; weak: number }[] = [];
  if (authorizedPlan && useProgress) {
    const [rows]: any[] = await pool.query(
      `SELECT m.title, q.passed, COUNT(c.position) AS weak
       FROM plan_modules m
       LEFT JOIN quiz_progress q ON q.moduleId=m.id AND q.userId=?
       LEFT JOIN review_cards c ON c.moduleId=m.id AND c.userId=? AND c.lapses>0 AND c.stage<2
       WHERE m.planId=? GROUP BY m.id, m.title, q.passed, m.position
       HAVING weak > 0 OR q.passed=1 ORDER BY weak DESC, m.position DESC LIMIT 6`,
      [userId, userId, authorizedPlan],
    );
    progress = rows.map((r: any) => ({ title: r.title, passed: !!r.passed, weak: Number(r.weak) }));
  }
  return JSON.stringify({ ...profile, progress });
}
