import { v4 as uuid } from 'uuid';
import { pool } from './database';
import { pushUserEvent } from './userEvents';

export interface CohortMemberProgress {
  userId: string;
  name: string;
  email: string;
  lessonsDone: number;
  lessonsTotal: number;
  percent: number;
  quizzesPassed: number;
  modulesTotal: number;
  avgScore: number | null;
  status: 'completed' | 'in_progress' | 'overdue' | 'not_started';
}

export interface CohortSummary {
  id: string;
  name: string;
  planId: string;
  planTitle: string;
  dueAt: number | null;
  createdAt: number;
  members: CohortMemberProgress[];
}

export const listCohorts = async (): Promise<CohortSummary[]> => {
  const [rows]: any[] = await pool.query(
    `SELECT c.id, c.name, c.planId, c.dueAt, c.createdAt, lp.title AS planTitle
     FROM cohorts c
     JOIN learning_plans lp ON lp.id = c.planId
     ORDER BY c.createdAt DESC`,
  );
  if (!rows.length) return [];

  const now = Date.now();
  const out: CohortSummary[] = [];

  for (const c of rows) {
    const [modRows]: any[] = await pool.query('SELECT id FROM plan_modules WHERE planId = ?', [c.planId]);
    const modIds: string[] = modRows.map((m: any) => m.id);
    const [lesRows]: any[] = modIds.length
      ? await pool.query('SELECT id FROM plan_lessons WHERE moduleId IN (?)', [modIds])
      : [[]];
    const lesIds: string[] = lesRows.map((l: any) => l.id);

    const [members]: any[] = await pool.query(
      `SELECT u.id AS userId, u.name, u.email
       FROM cohort_members cm
       JOIN users u ON u.id = cm.userId
       WHERE cm.cohortId = ?
       ORDER BY u.name ASC`,
      [c.id],
    );

    const progress: CohortMemberProgress[] = [];
    for (const m of members) {
      let lessonsDone = 0;
      if (lesIds.length) {
        const [[lp]]: any[] = await pool.query(
          'SELECT COUNT(*) AS n FROM lesson_progress WHERE userId = ? AND lessonId IN (?)',
          [m.userId, lesIds],
        );
        lessonsDone = Number(lp?.n) || 0;
      }
      let quizzesPassed = 0;
      let avgScore: number | null = null;
      if (modIds.length) {
        const [[qp]]: any[] = await pool.query(
          `SELECT SUM(CASE WHEN passed = 1 THEN 1 ELSE 0 END) AS passedCount,
                  ROUND(AVG(CASE WHEN bestScore > 0 THEN bestScore ELSE NULL END)) AS avgScore
           FROM quiz_progress WHERE userId = ? AND moduleId IN (?)`,
          [m.userId, modIds],
        );
        quizzesPassed = Number(qp?.passedCount) || 0;
        avgScore = qp?.avgScore !== null && qp?.avgScore !== undefined ? Number(qp.avgScore) : null;
      }

      const lessonsTotal = lesIds.length;
      const modulesTotal = modIds.length;
      const percent = lessonsTotal ? Math.round((lessonsDone / lessonsTotal) * 100) : 0;
      const completed = modulesTotal > 0 ? quizzesPassed >= modulesTotal : lessonsTotal > 0 && lessonsDone >= lessonsTotal;
      const dueAt = c.dueAt ? Number(c.dueAt) : null;
      let status: CohortMemberProgress['status'] = 'not_started';
      if (completed) status = 'completed';
      else if (dueAt && now > dueAt) status = 'overdue';
      else if (lessonsDone > 0 || quizzesPassed > 0) status = 'in_progress';

      progress.push({
        userId: m.userId,
        name: m.name,
        email: m.email,
        lessonsDone,
        lessonsTotal,
        percent,
        quizzesPassed,
        modulesTotal,
        avgScore,
        status,
      });
    }

    out.push({
      id: c.id,
      name: c.name,
      planId: c.planId,
      planTitle: c.planTitle,
      dueAt: c.dueAt ? Number(c.dueAt) : null,
      createdAt: Number(c.createdAt),
      members: progress,
    });
  }
  return out;
};

export const createCohort = async (
  createdBy: string,
  input: { name?: unknown; planId?: unknown; dueAt?: unknown; memberIds?: unknown },
): Promise<{ id: string }> => {
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 200) : '';
  const planId = typeof input.planId === 'string' ? input.planId.trim() : '';
  if (!name) throw Object.assign(new Error('Cohort name is required.'), { status: 400 });
  if (!planId) throw Object.assign(new Error('Select a course to assign.'), { status: 400 });

  const [planCheck]: any[] = await pool.query('SELECT id, title, ownerId, collaborators FROM learning_plans WHERE id = ? LIMIT 1', [planId]);
  if (!planCheck.length) throw Object.assign(new Error('Selected course was not found.'), { status: 404 });
  const planRow = planCheck[0];

  const dueAt = input.dueAt ? Number(input.dueAt) : null;
  const cleanDue = dueAt && Number.isFinite(dueAt) && dueAt > 0 ? Math.round(dueAt) : null;
  const memberIds = Array.isArray(input.memberIds)
    ? [...new Set(input.memberIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0))].slice(0, 200)
    : [];

  const id = `coh-${uuid()}`;
  const now = Date.now();
  await pool.query('INSERT INTO cohorts SET ?', [{ id, name, planId, dueAt: cleanDue, createdBy, createdAt: now }]);

  // Parse existing collaborators JSON array on learning_plans so cohort members immediately receive the course
  let collaborators: string[] = [];
  if (planRow.collaborators) {
    try {
      const parsed = typeof planRow.collaborators === 'string' ? JSON.parse(planRow.collaborators) : planRow.collaborators;
      if (Array.isArray(parsed)) collaborators = parsed.map((x: unknown) => String(x));
    } catch {
      /* ignore malformed JSON */
    }
  }
  let collabChanged = false;

  for (const uid of memberIds) {
    await pool.query('INSERT IGNORE INTO cohort_members SET ?', [{ cohortId: id, userId: uid, addedAt: now }]).catch(() => undefined);
    if (uid !== String(planRow.ownerId) && !collaborators.includes(uid)) {
      collaborators.push(uid);
      collabChanged = true;
    }
  }

  if (collabChanged) {
    await pool.query(
      'UPDATE learning_plans SET collaborators = ?, isCollaborative = TRUE WHERE id = ?',
      [JSON.stringify(collaborators), planId],
    );
  }

  if (memberIds.length > 0) {
    pushUserEvent(
      memberIds,
      'cohort',
      {
        cohortId: id,
        planId,
        toast: `📚 Added to cohort "${name}" — "${planRow.title}" is now in your courses.`,
      },
      createdBy,
    );
  }

  return { id };
};

export const deleteCohort = async (id: string) => {
  await pool.query('DELETE FROM cohorts WHERE id = ?', [id]);
};
