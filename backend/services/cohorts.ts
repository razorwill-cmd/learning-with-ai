import { v4 as uuid } from 'uuid';
import { pool } from './database';
import { pushUserEvent } from './userEvents';
import * as inbox from './inbox';
import { createPlan } from './planService';
import { UserAvatar } from '../types';

export interface CohortMemberProgress {
  userId: string;
  name: string;
  email: string;
  lessonsDone: number;
  lessonsTotal: number;
  percent: number | null;
  lastActivityAt: number | null;
  needsRetry: boolean;
  scormStatus: string | null;
  nextModule: { title: string; position: number; done: number; total: number; hasQuiz: boolean } | null;
  quizzesPassed: number;
  modulesTotal: number;
  avgScore: number | null;
  grade: string | null;
  status: 'completed' | 'in_progress' | 'overdue' | 'not_started';
}

const scoreToGrade = (score: number | null): string | null => {
  if (score === null || !Number.isFinite(score)) return null;
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
};

export interface CohortSummary {
  id: string;
  name: string;
  kind: 'plan' | 'scorm';
  planId: string | null;
  scormPackageId: string | null;
  planTitle: string;
  dueAt: number | null;
  createdAt: number;
  members: CohortMemberProgress[];
}

const shortDate = (at: number) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

// Inbox notices for people just added to a cohort. A failed notice never fails the cohort change.
const noticeAdded = async (cohortId: string, userIds: string[]) => {
  if (!userIds.length) return;
  try {
    const [[c]]: any[] = await pool.query(
      `SELECT c.name, c.planId, c.dueAt, p.title AS planTitle, s.title AS packageTitle FROM cohorts c
       LEFT JOIN learning_plans p ON p.id = c.planId LEFT JOIN scorm_packages s ON s.id = c.scormPackageId WHERE c.id = ?`,
      [cohortId],
    );
    if (!c) return;
    const course = c.planTitle || c.packageTitle || null;
    const body = `You've been added to "${c.name}"${course ? ` for "${course}"` : ''}${c.dueAt ? ` (due ${shortDate(Number(c.dueAt))})` : ''}.`;
    for (const uid of userIds) {
      await inbox.postNotice(uid, { noticeType: 'cohort', subject: `Added to cohort: ${c.name}`, body, planId: c.planId ?? null, link: c.planId ? `/plans/${c.planId}` : null });
    }
  } catch (e) {
    console.error('Cohort notice failed:', e);
  }
};

// Keep account-wide activity separate from completion of assigned courses.
// Pre-aggregate each table so that reviews never multiply lesson counts.
export async function learnerActivity() {
  const today = new Date().toISOString().slice(0, 10);
  const start = Date.parse(today) - 29 * 86400000;
  const [rows]: any[] = await pool.query(
    `SELECT u.id, u.name, u.email, u.isAdmin, d.activeDays, l.lessons, r.answers, r.correct
     FROM users u
     LEFT JOIN (SELECT userId, COUNT(*) AS activeDays FROM activity_days WHERE day BETWEEN ? AND ? GROUP BY userId) d ON d.userId=u.id
     LEFT JOIN (SELECT userId, COUNT(*) AS lessons FROM lesson_progress WHERE completedAt>=? GROUP BY userId) l ON l.userId=u.id
     LEFT JOIN (SELECT userId, COUNT(*) AS answers, SUM(correct) AS correct FROM review_log WHERE reviewedAt>=? GROUP BY userId) r ON r.userId=u.id`,
    [new Date(start).toISOString().slice(0, 10), today, start, start],
  );
  return rows.map((row: any) => ({
    id: String(row.id), name: String(row.name), email: String(row.email), isAdmin: Boolean(row.isAdmin),
    activeDays: Number(row.activeDays || 0), lessons: Number(row.lessons || 0),
    answers: Number(row.answers || 0), correct: Number(row.correct || 0),
  }));
}

// Collect the roster and per-module facts in two queries, even for large classes.
// Each course shares its progress across cohorts, but each assignment has its own deadline.
export const listCohorts = async (onlyId?: string): Promise<CohortSummary[]> => {
  const args = onlyId ? [onlyId] : [];
  const where = onlyId ? 'AND c.id = ?' : '';
  const [rows]: any[] = await pool.query(
    `SELECT c.id, c.name, c.planId, c.scormPackageId, c.dueAt, c.createdAt,
            COALESCE(lp.title, sp.title) AS planTitle, u.id AS userId, u.name AS learner, u.email,
            sc.status AS scormStatus, sc.scoreRaw, sc.updatedAt,
            IF(JSON_VALID(sc.cmiData), JSON_UNQUOTE(JSON_EXTRACT(sc.cmiData, '$."cmi.progress_measure"')), NULL) AS measure
     FROM cohorts c
     LEFT JOIN learning_plans lp ON lp.id = c.planId
     LEFT JOIN scorm_packages sp ON sp.id = c.scormPackageId
     LEFT JOIN cohort_members cm ON cm.cohortId = c.id
     LEFT JOIN users u ON u.id = cm.userId
     LEFT JOIN scorm_progress sc ON sc.packageId = c.scormPackageId AND sc.userId = cm.userId
     WHERE (lp.id IS NOT NULL OR sp.id IS NOT NULL) ${where}
     ORDER BY c.createdAt DESC, c.id, u.name, u.id`, args,
  );
  if (!rows.length) return [];
  const [modules]: any[] = await pool.query(
    `SELECT a.planId, a.userId, m.title, m.position, (m.quiz IS NOT NULL) AS hasQuiz, q.passed, q.attempts, q.bestScore,
            COUNT(l.id) AS total, COUNT(p.completedAt) AS done,
            GREATEST(COALESCE(MAX(p.completedAt), 0), COALESCE(q.updatedAt, 0)) AS latest
     FROM (SELECT DISTINCT c.planId, cm.userId FROM cohorts c JOIN cohort_members cm ON cm.cohortId=c.id
           WHERE c.planId IS NOT NULL ${where}) a
     JOIN plan_modules m ON m.planId = a.planId
     LEFT JOIN plan_lessons l ON l.moduleId = m.id
     LEFT JOIN lesson_progress p ON p.lessonId = l.id AND p.userId = a.userId
     LEFT JOIN quiz_progress q ON q.moduleId = m.id AND q.userId = a.userId
     GROUP BY a.planId, a.userId, m.id, m.title, m.position, q.passed, q.attempts, q.bestScore, q.updatedAt
     ORDER BY m.position`, args,
  );
  type ModuleRow = { title: string; position: number; hasQuiz: number; passed: number; attempts: number; bestScore: number; total: number; done: number; latest: number };
  const byCourse = new Map<string, ModuleRow[]>();
  for (const row of modules) {
    const key = JSON.stringify([row.planId, row.userId]);
    const list = byCourse.get(key) || [];
    list.push(row);
    byCourse.set(key, list);
  }

  const now = Date.now();
  const groups = new Map<string, CohortSummary>();
  for (const row of rows) {
    const dueAt = row.dueAt ? Number(row.dueAt) : null;
    const scorm = Boolean(row.scormPackageId);
    if (!groups.has(row.id)) groups.set(row.id, {
      id: row.id, name: row.name, kind: scorm ? 'scorm' : 'plan', planId: row.planId,
      scormPackageId: row.scormPackageId, planTitle: row.planTitle, dueAt, createdAt: Number(row.createdAt), members: [],
    });
    if (!row.userId) continue;
    const items = byCourse.get(JSON.stringify([row.planId, row.userId])) || [];
    const scormStatus = scorm ? String(row.scormStatus || 'not attempted').toLowerCase() : null;
    const passed = items.filter(m => m.passed).length;
    const completed = scorm ? scormStatus === 'passed' || scormStatus === 'completed' : items.length > 0 && passed === items.length;
    const attempts = items.filter(m => m.attempts > 0);
    const avgScore = scorm ? (row.scoreRaw == null ? null : Number(row.scoreRaw))
      : attempts.length ? Math.round(attempts.reduce((n, m) => n + Number(m.bestScore), 0) / attempts.length) : null;
    const lessonsDone = scorm ? Number(completed) : items.reduce((n, m) => n + Number(m.done), 0);
    const lessonsTotal = scorm ? 1 : items.reduce((n, m) => n + Number(m.total), 0);
    const next = items.find(m => !m.passed);
    const measure = row.measure?.trim() ? Number(row.measure) : NaN;
    const measured = measure >= 0 && measure <= 1;
    const started = scorm ? scormStatus !== 'not attempted' || (measured && measure > 0) || avgScore !== null
      : lessonsDone > 0 || passed > 0 || attempts.length > 0;
    // Match planPercent in the learner view. A module reserves its last 10% for its quiz.
    const earned = items.reduce((n, m) => n + (m.passed ? 1 : m.total ? 0.9 * m.done / m.total : 0), 0);
    const percent = completed ? 100 : !started ? 0
      : scorm ? (measured ? Math.round(measure * 100) : null)
      : Math.min(99, Math.round(earned * 100 / items.length));
    const lastActivityAt = scorm ? Number(row.updatedAt) || null : Math.max(0, ...items.map(m => Number(m.latest))) || null;
    groups.get(row.id)!.members.push({
      userId: row.userId, name: row.learner, email: row.email, lessonsDone, lessonsTotal, percent, lastActivityAt,
      quizzesPassed: scorm ? Number(scormStatus === 'passed') : passed, modulesTotal: scorm ? 1 : items.length,
      avgScore, grade: scoreToGrade(avgScore), scormStatus,
      needsRetry: scorm ? scormStatus === 'failed' : attempts.some(m => !m.passed),
      nextModule: next ? { title: next.title, position: Number(next.position) + 1, done: Number(next.done), total: Number(next.total), hasQuiz: Boolean(next.hasQuiz) } : null,
      status: completed ? 'completed' : dueAt && now > dueAt ? 'overdue' : started ? 'in_progress' : 'not_started',
    });
  }
  return [...groups.values()];
};

export const createCohort = async (
  createdBy: string,
  input: { name?: unknown; planId?: unknown; scormPackageId?: unknown; dueAt?: unknown; memberIds?: unknown },
): Promise<{ id: string }> => {
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 200) : '';
  const planId = typeof input.planId === 'string' ? input.planId.trim() : '';
  const scormPackageId = typeof input.scormPackageId === 'string' ? input.scormPackageId.trim() : '';
  if (!name) throw Object.assign(new Error('Cohort name is required.'), { status: 400 });
  if (!planId && !scormPackageId) throw Object.assign(new Error('Select a course or SCORM package to assign.'), { status: 400 });

  const dueAt = input.dueAt ? Number(input.dueAt) : null;
  const cleanDue = dueAt && Number.isFinite(dueAt) && dueAt > 0 ? Math.round(dueAt) : null;
  const memberIds = Array.isArray(input.memberIds)
    ? [...new Set(input.memberIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0))].slice(0, 200)
    : [];

  const id = `coh-${uuid()}`;
  const now = Date.now();

  if (scormPackageId) {
    const [[pkg]]: any[] = await pool.query('SELECT id, title FROM scorm_packages WHERE id = ? LIMIT 1', [scormPackageId]);
    if (!pkg) throw Object.assign(new Error('Selected SCORM package was not found.'), { status: 404 });

    await pool.query('INSERT INTO cohorts SET ?', [
      { id, name, planId: null, scormPackageId, dueAt: cleanDue, createdBy, createdAt: now },
    ]);
    for (const uid of memberIds) {
      await pool.query('INSERT IGNORE INTO cohort_members SET ?', [{ cohortId: id, userId: uid, addedAt: now }]).catch(() => undefined);
    }
    await noticeAdded(id, memberIds.filter(uid => uid !== createdBy));
    if (memberIds.length > 0) {
      pushUserEvent(
        memberIds,
        'cohort',
        {
          cohortId: id,
          scormPackageId,
          toast: `📦 Added to SCORM cohort "${name}" — "${pkg.title}" is ready in SCORM Courses.`,
        },
        createdBy,
      );
    }
    return { id };
  }

  const conn = await pool.getConnection();
  let planTitle: string;
  const insertedMembers: string[] = [];
  try {
    await conn.beginTransaction();
    const [planCheck]: any[] = await conn.query(
      'SELECT id, title, ownerId, collaborators FROM learning_plans WHERE id = ? LIMIT 1 FOR UPDATE',
      [planId],
    );
    if (!planCheck.length) throw Object.assign(new Error('Selected course was not found.'), { status: 404 });
    const planRow = planCheck[0];
    planTitle = String(planRow.title);

    await conn.query('INSERT INTO cohorts SET ?', [{ id, name, planId, scormPackageId: null, dueAt: cleanDue, createdBy, createdAt: now }]);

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

    const validUsers = memberIds.length
      ? new Set<string>(
          ((await conn.query('SELECT id FROM users WHERE id IN (?)', [memberIds]))[0] as any[]).map((r: any) => String(r.id)),
        )
      : new Set<string>();

    for (const uid of memberIds) {
      if (!validUsers.has(uid)) continue;
      await conn.query('INSERT IGNORE INTO cohort_members SET ?', [{ cohortId: id, userId: uid, addedAt: now }]);
      insertedMembers.push(uid);
      if (uid !== String(planRow.ownerId) && !collaborators.includes(uid)) {
        collaborators.push(uid);
        collabChanged = true;
      }
    }

    if (collabChanged) {
      await conn.query(
        'UPDATE learning_plans SET collaborators = ?, isCollaborative = TRUE WHERE id = ?',
        [JSON.stringify(collaborators), planId],
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  await noticeAdded(id, insertedMembers.filter(uid => uid !== createdBy));

  if (insertedMembers.length > 0) {
    pushUserEvent(
      insertedMembers,
      'cohort',
      {
        cohortId: id,
        planId,
        toast: `📚 Added to cohort "${name}" — "${planTitle}" is now in your courses.`,
      },
      createdBy,
    );
  }

  return { id };
};

export const updateCohort = async (
  id: string,
  input: { name?: unknown; dueAt?: unknown },
): Promise<void> => {
  const [[existing]]: any[] = await pool.query('SELECT id, name, planId, dueAt FROM cohorts WHERE id = ? LIMIT 1', [id]);
  if (!existing) throw Object.assign(new Error('Cohort not found.'), { status: 404 });

  const nextName =
    typeof input.name === 'string' && input.name.trim().length > 0
      ? input.name.trim().slice(0, 200)
      : String(existing.name);
  let nextDue: number | null = existing.dueAt ? Number(existing.dueAt) : null;
  if (input.dueAt !== undefined) {
    if (input.dueAt === null || input.dueAt === '') {
      nextDue = null;
    } else {
      const n = Number(input.dueAt);
      nextDue = Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    }
  }

  await pool.query('UPDATE cohorts SET name = ?, dueAt = ? WHERE id = ?', [nextName, nextDue, id]);
  const [rows]: any[] = await pool.query('SELECT userId FROM cohort_members WHERE cohortId = ?', [id]);
  const memberIds = rows.map((r: any) => String(r.userId));
  if (memberIds.length) {
    pushUserEvent(memberIds, 'cohort', { cohortId: id, planId: existing.planId });
  }
};

export const addCohortMembers = async (
  id: string,
  memberIdsRaw: unknown,
  actorId: string,
): Promise<{ added: number }> => {
  const [[c]]: any[] = await pool.query(
    `SELECT c.id, c.name, c.planId, c.scormPackageId,
            COALESCE(lp.title, sp.title) AS planTitle, lp.ownerId, lp.collaborators
     FROM cohorts c
     LEFT JOIN learning_plans lp ON lp.id = c.planId
     LEFT JOIN scorm_packages sp ON sp.id = c.scormPackageId
     WHERE c.id = ? LIMIT 1`,
    [id],
  );
  if (!c) throw Object.assign(new Error('Cohort not found.'), { status: 404 });

  const memberIds = Array.isArray(memberIdsRaw)
    ? [...new Set(memberIdsRaw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0))].slice(0, 200)
    : [];
  if (!memberIds.length) return { added: 0 };

  const isScorm = Boolean(c.scormPackageId);
  const now = Date.now();
  let added = 0;
  const newlyAdded: string[] = [];

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    let collaborators: string[] = [];
    let ownerId = String(c.ownerId || '');
    if (!isScorm && c.planId) {
      const [[lp]]: any[] = await conn.query('SELECT ownerId, collaborators FROM learning_plans WHERE id = ? LIMIT 1 FOR UPDATE', [c.planId]);
      if (lp) {
        ownerId = String(lp.ownerId);
        try {
          const parsed = typeof lp.collaborators === 'string' ? JSON.parse(lp.collaborators) : lp.collaborators;
          if (Array.isArray(parsed)) collaborators = parsed.map((x: unknown) => String(x));
        } catch { /* ignore */ }
      }
    }
    const validUsers = new Set<string>(
      ((await conn.query('SELECT id FROM users WHERE id IN (?)', [memberIds]))[0] as any[]).map((r: any) => String(r.id)),
    );
    let collabChanged = false;

    for (const uid of memberIds) {
      if (!validUsers.has(uid)) continue;
      const [res]: any = await conn.query(
        'INSERT IGNORE INTO cohort_members (cohortId, userId, addedAt) VALUES (?, ?, ?)',
        [id, uid, now],
      );
      if (res.affectedRows > 0) {
        added += 1;
        newlyAdded.push(uid);
      }
      if (!isScorm && c.planId && uid !== ownerId && !collaborators.includes(uid)) {
        collaborators.push(uid);
        collabChanged = true;
      }
    }

    if (collabChanged && c.planId) {
      await conn.query('UPDATE learning_plans SET collaborators = ?, isCollaborative = TRUE WHERE id = ?', [
        JSON.stringify(collaborators),
        c.planId,
      ]);
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  await noticeAdded(id, newlyAdded);

  if (newlyAdded.length) {
    pushUserEvent(
      newlyAdded,
      'cohort',
      {
        cohortId: id,
        planId: c.planId || undefined,
        scormPackageId: c.scormPackageId || undefined,
        toast: isScorm
          ? `📦 Added to SCORM cohort "${c.name}" — "${c.planTitle}" is ready in SCORM Courses.`
          : `📚 Added to cohort "${c.name}" — "${c.planTitle}" is now in your courses.`,
      },
      actorId,
    );
  }
  return { added };
};

const revokePlanCollaboratorsIfUnused = async (conn: any, planId: string, candidateUserIds: string[]) => {
  if (!planId || !candidateUserIds.length) return;
  const [[lp]]: any[] = await conn.query('SELECT ownerId, collaborators FROM learning_plans WHERE id = ? LIMIT 1 FOR UPDATE', [planId]);
  if (!lp) return;
  let collaborators: string[] = [];
  try {
    const parsed = typeof lp.collaborators === 'string' ? JSON.parse(lp.collaborators) : lp.collaborators;
    if (Array.isArray(parsed)) collaborators = parsed.map((x: unknown) => String(x));
  } catch { /* ignore */ }
  if (!collaborators.length) return;

  // Keep anyone still enrolled in another cohort for this plan or holding an accepted direct invitation.
  const [stillInCohort]: any[] = await conn.query(
    `SELECT DISTINCT cm.userId FROM cohort_members cm
     JOIN cohorts c ON c.id = cm.cohortId
     WHERE c.planId = ? AND cm.userId IN (?)`,
    [planId, candidateUserIds],
  );
  const keep = new Set<string>(stillInCohort.map((r: any) => String(r.userId)));
  const [acceptedInv]: any[] = await conn.query(
    `SELECT DISTINCT u.id AS userId FROM invitations i
     JOIN users u ON LOWER(u.email) = LOWER(i.inviteeEmail)
     WHERE i.planId = ? AND i.status = 'accepted' AND u.id IN (?)`,
    [planId, candidateUserIds],
  );
  for (const r of acceptedInv) keep.add(String(r.userId));

  const toRemove = new Set(candidateUserIds.filter(uid => uid !== String(lp.ownerId) && !keep.has(uid)));
  if (!toRemove.size) return;
  const next = collaborators.filter(uid => !toRemove.has(uid));
  if (next.length !== collaborators.length) {
    await conn.query(
      'UPDATE learning_plans SET collaborators = ?, isCollaborative = ? WHERE id = ?',
      [JSON.stringify(next), next.length > 0, planId],
    );
  }
};

export const removeCohortMember = async (id: string, userId: string): Promise<void> => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[c]]: any[] = await conn.query('SELECT planId FROM cohorts WHERE id = ? LIMIT 1', [id]);
    await conn.query('DELETE FROM cohort_members WHERE cohortId = ? AND userId = ?', [id, userId]);
    if (c?.planId) await revokePlanCollaboratorsIfUnused(conn, String(c.planId), [userId]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  pushUserEvent([userId], 'cohort', { cohortId: id });
};

export const nudgeCohortMembers = async (
  id: string,
  actor: { id: string; name: string; avatar: UserAvatar },
  input: { userId?: unknown; message?: unknown },
): Promise<{ sent: number }> => {
  const all = await listCohorts(id);
  const cohort = all.find(c => c.id === id);
  if (!cohort) throw Object.assign(new Error('Cohort not found.'), { status: 404 });

  const singleUid = typeof input.userId === 'string' && input.userId.trim() ? input.userId.trim() : null;
  const targets = singleUid
    ? cohort.members.filter(m => m.userId === singleUid)
    : cohort.members.filter(m => m.status !== 'completed');

  if (!targets.length) return { sent: 0 };

  const customMsg = typeof input.message === 'string' ? input.message.trim().slice(0, 800) : '';
  const dueStr = cohort.dueAt
    ? new Date(cohort.dueAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : null;
  const text =
    customMsg ||
    `Friendly reminder for cohort "${cohort.name}": please continue working on "${cohort.planTitle}"${dueStr ? ` (due ${dueStr})` : ''}.`;

  // A cohort notice in each member's Inbox, from the admin who sent it.
  let sent = 0;
  for (const m of targets) {
    if (m.userId === actor.id) continue;
    try {
      await inbox.postNotice(m.userId, {
        noticeType: 'cohort', subject: `Cohort reminder: ${cohort.planTitle || cohort.name}`, body: text,
        planId: cohort.planId ?? null, link: cohort.planId ? `/plans/${cohort.planId}` : null, senderId: actor.id,
      });
      sent++;
    } catch (e) {
      console.error('Cohort reminder failed:', e);
    }
  }

  return { sent };
};

export const createCustomLessonCohort = async (
  createdBy: string,
  input: {
    cohortName?: unknown;
    lessonTitle?: unknown;
    lessonSummary?: unknown;
    lessonBody?: unknown;
    dueAt?: unknown;
    memberIds?: unknown;
    quizQuestions?: unknown;
  },
): Promise<{ id: string; planId: string }> => {
  const cohortName = typeof input.cohortName === 'string' ? input.cohortName.trim().slice(0, 200) : '';
  const lessonTitle = typeof input.lessonTitle === 'string' ? input.lessonTitle.trim().slice(0, 240) : '';
  const lessonSummary = typeof input.lessonSummary === 'string' ? input.lessonSummary.trim().slice(0, 1000) : '';
  const lessonBody = typeof input.lessonBody === 'string' ? input.lessonBody.trim().slice(0, 40000) : '';

  if (!cohortName) throw Object.assign(new Error('Cohort name is required.'), { status: 400 });
  if (!lessonTitle) throw Object.assign(new Error('Lesson title is required.'), { status: 400 });
  if (!lessonBody) throw Object.assign(new Error('Lesson content is required.'), { status: 400 });

  const memberIds = Array.isArray(input.memberIds)
    ? [...new Set(input.memberIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0))].slice(0, 200)
    : [];
  if (!memberIds.length) throw Object.assign(new Error('Select at least one learner to assign.'), { status: 400 });

  // Clean optional multiple-choice quiz questions
  const quiz = Array.isArray(input.quizQuestions)
    ? input.quizQuestions
        .slice(0, 20)
        .map((q: any) => {
          const question = typeof q?.question === 'string' ? q.question.trim().slice(0, 500) : '';
          const options = Array.isArray(q?.options)
            ? q.options.map((o: unknown) => (typeof o === 'string' ? o.trim().slice(0, 300) : '')).filter(Boolean).slice(0, 6)
            : [];
          if (!question || options.length < 2) return null;
          const idx = Math.max(0, Math.min(options.length - 1, Number(q?.correctOptionIndex ?? q?.correctAnswer) || 0));
          const explanation = typeof q?.explanation === 'string' ? q.explanation.trim().slice(0, 600) : '';
          return { question, options, correctOptionIndex: idx, ...(explanation ? { explanation } : {}) };
        })
        .filter(Boolean)
    : [];

  const createdPlan = await createPlan(createdBy, {
    title: lessonTitle,
    topic: lessonTitle,
    useSources: false,
    autoWrite: false,
    modules: [
      {
        title: lessonTitle,
        description: lessonSummary || `Custom lesson assigned to ${cohortName}.`,
        quiz,
        lessons: [
          {
            title: lessonTitle,
            description: lessonSummary || `Read through this lesson and complete any check questions.`,
            contentParts: [
              {
                type: 'explanation',
                header: lessonTitle,
                content: lessonBody,
              },
            ],
          },
        ],
      },
    ],
  });

  const { id } = await createCohort(createdBy, {
    name: cohortName,
    planId: createdPlan.id,
    dueAt: input.dueAt,
    memberIds,
  });

  return { id, planId: createdPlan.id };
};

export const createQuizCohort = async (
  createdBy: string,
  input: {
    cohortName?: unknown;
    quizTitle?: unknown;
    quizSummary?: unknown;
    dueAt?: unknown;
    memberIds?: unknown;
    questions?: unknown;
  },
): Promise<{ id: string; planId: string }> => {
  const cohortName = typeof input.cohortName === 'string' ? input.cohortName.trim().slice(0, 200) : '';
  const quizTitle = typeof input.quizTitle === 'string' ? input.quizTitle.trim().slice(0, 240) : '';
  const quizSummary = typeof input.quizSummary === 'string' ? input.quizSummary.trim().slice(0, 1000) : '';
  if (!cohortName) throw Object.assign(new Error('Cohort name is required.'), { status: 400 });
  if (!quizTitle) throw Object.assign(new Error('Quiz title is required.'), { status: 400 });

  const memberIds = Array.isArray(input.memberIds)
    ? [...new Set(input.memberIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0))].slice(0, 200)
    : [];
  if (!memberIds.length) throw Object.assign(new Error('Select at least one learner to assign.'), { status: 400 });

  const quiz = Array.isArray(input.questions)
    ? input.questions
        .slice(0, 30)
        .map((q: any) => {
          const question = typeof q?.question === 'string' ? q.question.trim().slice(0, 600) : '';
          const options = Array.isArray(q?.options)
            ? q.options.map((o: unknown) => (typeof o === 'string' ? o.trim().slice(0, 300) : '')).filter(Boolean).slice(0, 6)
            : [];
          if (!question || options.length < 2) return null;
          const rawIdx = q?.correctOptionIndex ?? q?.correctAnswer ?? 0;
          const idx = Math.max(0, Math.min(options.length - 1, Number(rawIdx) || 0));
          const explanation = typeof q?.explanation === 'string' ? q.explanation.trim().slice(0, 800) : '';
          return { question, options, correctOptionIndex: idx, explanation };
        })
        .filter(Boolean)
    : [];
  if (!quiz.length) throw Object.assign(new Error('At least one valid quiz question is required.'), { status: 400 });

  const createdPlan = await createPlan(createdBy, {
    title: quizTitle,
    topic: quizTitle,
    useSources: false,
    autoWrite: false,
    modules: [
      {
        title: quizTitle,
        description: quizSummary || `${quiz.length}-question cohort assessment quiz.`,
        quiz,
        lessons: [],
      },
    ],
  });

  const { id } = await createCohort(createdBy, {
    name: cohortName,
    planId: createdPlan.id,
    dueAt: input.dueAt,
    memberIds,
  });

  return { id, planId: createdPlan.id };
};

export const getCohortAnswerKey = async (
  cohortId: string,
): Promise<{
  cohortId: string;
  cohortName: string;
  planTitle: string;
  modules: {
    moduleTitle: string;
    questions: { question: string; options: string[]; correctOptionIndex: number; explanation: string }[];
  }[];
}> => {
  const [[c]]: any[] = await pool.query(
    `SELECT c.id, c.name, c.planId, lp.title AS planTitle
     FROM cohorts c JOIN learning_plans lp ON lp.id = c.planId
     WHERE c.id = ? LIMIT 1`,
    [cohortId],
  );
  if (!c) throw Object.assign(new Error('Cohort not found.'), { status: 404 });

  const [mods]: any[] = await pool.query(
    'SELECT title, quiz FROM plan_modules WHERE planId = ? ORDER BY position ASC',
    [c.planId],
  );
  const modules = mods
    .map((m: any) => {
      let parsed: any[] = [];
      if (m.quiz) {
        try {
          const raw = typeof m.quiz === 'string' ? JSON.parse(m.quiz) : m.quiz;
          if (Array.isArray(raw)) parsed = raw;
        } catch { /* ignore */ }
      }
      const questions = parsed
        .filter(q => q && typeof q.question === 'string' && Array.isArray(q.options))
        .map(q => ({
          question: String(q.question),
          options: q.options.map((o: unknown) => String(o)),
          correctOptionIndex: Number(q.correctOptionIndex ?? q.correctAnswer ?? 0),
          explanation: String(q.explanation || ''),
        }));
      return { moduleTitle: String(m.title), questions };
    })
    .filter((m: any) => m.questions.length > 0);

  return { cohortId: String(c.id), cohortName: String(c.name), planTitle: String(c.planTitle), modules };
};

export const deleteCohort = async (id: string) => {
  const conn = await pool.getConnection();
  let memberIds: string[];
  try {
    await conn.beginTransaction();
    const [[c]]: any[] = await conn.query('SELECT planId FROM cohorts WHERE id = ? LIMIT 1', [id]);
    const [members]: any[] = await conn.query('SELECT userId FROM cohort_members WHERE cohortId = ?', [id]);
    memberIds = members.map((m: any) => String(m.userId));
    await conn.query('DELETE FROM cohorts WHERE id = ?', [id]);
    if (c?.planId && memberIds.length) {
      await revokePlanCollaboratorsIfUnused(conn, String(c.planId), memberIds);
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  if (memberIds.length) pushUserEvent(memberIds, 'cohort', { cohortId: id });
};
