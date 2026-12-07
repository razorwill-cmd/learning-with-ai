import { pool } from './database';
import * as inbox from './inbox';

export interface GradebookWeights {
  quizWeight: number;   // 0..100
  lessonWeight: number; // 0..100 (quizWeight + lessonWeight = 100)
  passThreshold: number; // default 70
}

export interface GradebookEntry {
  planId: string;
  planTitle: string;
  userId: string;
  userName: string;
  userEmail: string;
  cohortName: string | null;
  lessonsDone: number;
  lessonsTotal: number;
  lessonPercent: number;
  quizzesPassed: number;
  modulesTotal: number;
  avgQuizScore: number | null;
  autoScore: number;
  overrideScore: number | null;
  finalScore: number;
  letterGrade: string;
  status: 'passed' | 'in_progress' | 'failing' | 'not_started';
  feedback: string;
  updatedAt: number | null;
}

export interface GradebookSummary {
  weights: GradebookWeights;
  entries: GradebookEntry[];
  stats: {
    totalRecords: number;
    passedCount: number;
    avgFinalScore: number;
    overrideCount: number;
  };
}

export const scoreToLetter = (score: number): string => {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
};

export const getGradebookWeights = async (): Promise<GradebookWeights> => {
  const [rows]: any[] = await pool
    .query("SELECT k, v FROM settings WHERE k IN ('gb_quiz_weight', 'gb_lesson_weight', 'gb_pass_threshold')")
    .catch(() => [[]]);
  const map = new Map<string, string>(rows.map((r: any) => [String(r.k), String(r.v)]));
  const quizWeight = Math.min(100, Math.max(0, Number(map.get('gb_quiz_weight') ?? 60)));
  const lessonWeight = 100 - quizWeight;
  const passThreshold = Math.min(100, Math.max(50, Number(map.get('gb_pass_threshold') ?? 70)));
  return { quizWeight, lessonWeight, passThreshold };
};

export const saveGradebookWeights = async (input: {
  quizWeight?: unknown;
  passThreshold?: unknown;
}): Promise<GradebookWeights> => {
  const quizWeight = Math.min(100, Math.max(0, Math.round(Number(input.quizWeight ?? 60))));
  const lessonWeight = 100 - quizWeight;
  const passThreshold = Math.min(100, Math.max(50, Math.round(Number(input.passThreshold ?? 70))));
  const upsert = 'INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)';
  await pool.query(upsert, ['gb_quiz_weight', String(quizWeight)]);
  await pool.query(upsert, ['gb_lesson_weight', String(lessonWeight)]);
  await pool.query(upsert, ['gb_pass_threshold', String(passThreshold)]);
  return { quizWeight, lessonWeight, passThreshold };
};

export const setGradeOverride = async (
  planId: string,
  userId: string,
  input: { overrideScore?: unknown; feedback?: unknown },
  actorId: string,
): Promise<void> => {
  let overrideScore: number | null = null;
  if (input.overrideScore !== null && input.overrideScore !== undefined && input.overrideScore !== '') {
    const n = Math.round(Number(input.overrideScore));
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      throw Object.assign(new Error('Override score must be between 0 and 100.'), { status: 400 });
    }
    overrideScore = n;
  }
  const feedback = typeof input.feedback === 'string' ? input.feedback.trim().slice(0, 1000) : '';
  const [[prev]]: any[] = await pool.query('SELECT overrideScore, feedback FROM gradebook_overrides WHERE planId = ? AND userId = ?', [planId, userId]);
  if (overrideScore === null && !feedback) {
    await pool.query('DELETE FROM gradebook_overrides WHERE planId = ? AND userId = ?', [planId, userId]);
    return;
  }
  await pool.query(
    `INSERT INTO gradebook_overrides (planId, userId, overrideScore, feedback, updatedBy, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE overrideScore = VALUES(overrideScore), feedback = VALUES(feedback), updatedBy = VALUES(updatedBy), updatedAt = VALUES(updatedAt)`,
    [planId, userId, overrideScore, feedback || null, actorId, Date.now()],
  );
  const prevScore = prev?.overrideScore === null || prev?.overrideScore === undefined ? null : Number(prev.overrideScore);
  if (prev && prevScore === overrideScore && (prev.feedback || '') === feedback) return; // nothing changed
  // Tell the learner in their Inbox: one notice per course, each change added to it.
  try {
    const [[plan]]: any[] = await pool.query('SELECT title FROM learning_plans WHERE id = ?', [planId]);
    const title = String(plan?.title || 'your course');
    const lines = [
      ...(overrideScore !== null ? [`Score: ${overrideScore}% (${scoreToLetter(overrideScore)})`] : []),
      ...(feedback ? [`Feedback: ${feedback}`] : []),
    ];
    await inbox.postNotice(userId, {
      noticeType: 'grade', subject: `Grade updated: ${title}`, body: lines.join('\n'), planId, link: `/plans/${planId}`, threadKey: `grade:${planId}`,
    });
  } catch (e) {
    console.error('Grade notice failed:', e);
  }
};

export const getGradebook = async (filter?: { planId?: string }): Promise<GradebookSummary> => {
  const weights = await getGradebookWeights();

  const [plans]: any[] = filter?.planId
    ? await pool.query('SELECT id, title, ownerId, collaborators FROM learning_plans WHERE id = ?', [filter.planId])
    : await pool.query('SELECT id, title, ownerId, collaborators FROM learning_plans ORDER BY title ASC');

  if (!plans.length) {
    return { weights, entries: [], stats: { totalRecords: 0, passedCount: 0, avgFinalScore: 0, overrideCount: 0 } };
  }

  const [users]: any[] = await pool.query('SELECT id, name, username, email FROM users');
  const userMap = new Map<string, { name: string; email: string }>(
    users.map((u: any) => [String(u.id), { name: String(u.username || u.name || 'Learner'), email: String(u.email || '') }]),
  );

  const planIds = plans.map((p: any) => String(p.id));
  const [modRows]: any[] = await pool.query('SELECT id, planId FROM plan_modules WHERE planId IN (?)', [planIds]);
  const modsByPlan = new Map<string, string[]>();
  for (const m of modRows) {
    const pid = String(m.planId);
    modsByPlan.set(pid, [...(modsByPlan.get(pid) || []), String(m.id)]);
  }

  const allModIds = modRows.map((m: any) => String(m.id));
  const [lesRows]: any[] = allModIds.length
    ? await pool.query('SELECT id, moduleId FROM plan_lessons WHERE moduleId IN (?)', [allModIds])
    : [[]];
  const modToPlan = new Map<string, string>(modRows.map((m: any) => [String(m.id), String(m.planId)]));
  const lessonsByPlan = new Map<string, string[]>();
  for (const l of lesRows) {
    const pid = modToPlan.get(String(l.moduleId));
    if (pid) lessonsByPlan.set(pid, [...(lessonsByPlan.get(pid) || []), String(l.id)]);
  }

  const [lpRows]: any[] = allModIds.length
    ? await pool.query(
        `SELECT lp.userId, m.planId, COUNT(*) AS n
         FROM lesson_progress lp
         JOIN plan_lessons l ON l.id = lp.lessonId
         JOIN plan_modules m ON m.id = l.moduleId
         WHERE m.planId IN (?)
         GROUP BY lp.userId, m.planId`,
        [planIds],
      )
    : [[]];
  const lpMap = new Map<string, number>(lpRows.map((r: any) => [`${r.planId}:${r.userId}`, Number(r.n) || 0]));

  const [qpRows]: any[] = allModIds.length
    ? await pool.query(
        `SELECT qp.userId, m.planId,
                SUM(CASE WHEN qp.passed = 1 THEN 1 ELSE 0 END) AS passedCount,
                ROUND(AVG(CASE WHEN qp.bestScore > 0 THEN qp.bestScore ELSE NULL END)) AS avgScore
         FROM quiz_progress qp
         JOIN plan_modules m ON m.id = qp.moduleId
         WHERE m.planId IN (?)
         GROUP BY qp.userId, m.planId`,
        [planIds],
      )
    : [[]];
  const qpMap = new Map<string, { passed: number; avg: number | null }>(
    qpRows.map((r: any) => [
      `${r.planId}:${r.userId}`,
      { passed: Number(r.passedCount) || 0, avg: r.avgScore !== null && r.avgScore !== undefined ? Number(r.avgScore) : null },
    ]),
  );

  const [ovRows]: any[] = await pool
    .query('SELECT planId, userId, overrideScore, feedback, updatedAt FROM gradebook_overrides WHERE planId IN (?)', [planIds])
    .catch(() => [[]]);
  const ovMap = new Map<string, { score: number | null; feedback: string; updatedAt: number }>(
    ovRows.map((r: any) => [
      `${r.planId}:${r.userId}`,
      {
        score: r.overrideScore !== null && r.overrideScore !== undefined ? Number(r.overrideScore) : null,
        feedback: r.feedback ? String(r.feedback) : '',
        updatedAt: Number(r.updatedAt) || Date.now(),
      },
    ]),
  );

  const [cohRows]: any[] = await pool
    .query(
      `SELECT c.planId, cm.userId, c.name
       FROM cohorts c JOIN cohort_members cm ON cm.cohortId = c.id
       WHERE c.planId IN (?)`,
      [planIds],
    )
    .catch(() => [[]]);
  const cohMap = new Map<string, string>(cohRows.map((r: any) => [`${r.planId}:${r.userId}`, String(r.name)]));

  const entries: GradebookEntry[] = [];
  for (const p of plans) {
    const pid = String(p.id);
    const enrolled = new Set<string>([String(p.ownerId)]);
    if (p.collaborators) {
      try {
        const parsed = typeof p.collaborators === 'string' ? JSON.parse(p.collaborators) : p.collaborators;
        if (Array.isArray(parsed)) parsed.forEach((uid: unknown) => enrolled.add(String(uid)));
      } catch { /* ignore */ }
    }
    for (const r of cohRows) {
      if (String(r.planId) === pid) enrolled.add(String(r.userId));
    }

    const lessonsTotal = (lessonsByPlan.get(pid) || []).length;
    const modulesTotal = (modsByPlan.get(pid) || []).length;

    for (const uid of enrolled) {
      const u = userMap.get(uid);
      if (!u) continue;
      const key = `${pid}:${uid}`;
      const lessonsDone = lpMap.get(key) || 0;
      const lessonPercent = lessonsTotal > 0 ? Math.round((lessonsDone / lessonsTotal) * 100) : 0;
      const qp = qpMap.get(key) || { passed: 0, avg: null };
      const ov = ovMap.get(key);

      // Compute weighted score (if quiz-only course with 0 lessons, quiz carries 100%)
      let autoScore = 0;
      if (lessonsTotal === 0 && modulesTotal > 0) {
        autoScore = qp.avg ?? 0;
      } else if (modulesTotal === 0) {
        autoScore = lessonPercent;
      } else {
        const qScore = qp.avg ?? 0;
        autoScore = Math.round((qScore * weights.quizWeight + lessonPercent * weights.lessonWeight) / 100);
      }

      const finalScore = ov && ov.score !== null ? ov.score : autoScore;
      const hasActivity = lessonsDone > 0 || qp.passed > 0 || qp.avg !== null || (ov && ov.score !== null);

      let status: GradebookEntry['status'] = 'not_started';
      if (ov && ov.score !== null) {
        status = finalScore >= weights.passThreshold ? 'passed' : 'failing';
      } else if (!hasActivity) {
        status = 'not_started';
      } else if (
        (modulesTotal > 0 ? qp.passed >= modulesTotal : lessonsDone >= lessonsTotal) &&
        finalScore >= weights.passThreshold
      ) {
        status = 'passed';
      } else if (qp.avg !== null && qp.avg < weights.passThreshold && (lessonsTotal === 0 || lessonsDone >= lessonsTotal)) {
        status = 'failing';
      } else {
        status = 'in_progress';
      }

      entries.push({
        planId: pid,
        planTitle: String(p.title),
        userId: uid,
        userName: u.name,
        userEmail: u.email,
        cohortName: cohMap.get(key) || null,
        lessonsDone,
        lessonsTotal,
        lessonPercent,
        quizzesPassed: qp.passed,
        modulesTotal,
        avgQuizScore: qp.avg,
        autoScore,
        overrideScore: ov ? ov.score : null,
        finalScore,
        letterGrade: hasActivity ? scoreToLetter(finalScore) : '—',
        status,
        feedback: ov?.feedback || '',
        updatedAt: ov?.updatedAt || null,
      });
    }
  }

  entries.sort((a, b) => a.planTitle.localeCompare(b.planTitle) || a.userName.localeCompare(b.userName));
  const active = entries.filter(e => e.status !== 'not_started');
  const stats = {
    totalRecords: entries.length,
    passedCount: entries.filter(e => e.status === 'passed').length,
    avgFinalScore: active.length ? Math.round(active.reduce((s, e) => s + e.finalScore, 0) / active.length) : 0,
    overrideCount: entries.filter(e => e.overrideScore !== null).length,
  };

  return { weights, entries, stats };
};
