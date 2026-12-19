import { pool } from './database';
import * as inbox from './inbox';
import { getSetting, setSetting } from './settings';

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

const parseBoundedInt = (raw: unknown, fallback: number, min: number, max: number): number => {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

export const getGradebookWeights = async (): Promise<GradebookWeights> => {
  const [qw, pt] = await Promise.all([
    getSetting('gb_quiz_weight').catch(() => null),
    getSetting('gb_pass_threshold').catch(() => null),
  ]);
  const quizWeight = parseBoundedInt(qw, 60, 0, 100);
  const lessonWeight = 100 - quizWeight;
  const passThreshold = parseBoundedInt(pt, 70, 50, 100);
  return { quizWeight, lessonWeight, passThreshold };
};

export const saveGradebookWeights = async (input: {
  quizWeight?: unknown;
  passThreshold?: unknown;
}): Promise<GradebookWeights> => {
  const rawQuiz = input.quizWeight ?? 60;
  const rawPass = input.passThreshold ?? 70;
  if (!Number.isFinite(Number(rawQuiz)) || !Number.isFinite(Number(rawPass))) {
    throw Object.assign(new Error('Quiz weight and pass threshold must be valid numbers.'), { status: 400 });
  }
  const quizWeight = parseBoundedInt(rawQuiz, 60, 0, 100);
  const lessonWeight = 100 - quizWeight;
  const passThreshold = parseBoundedInt(rawPass, 70, 50, 100);
  await Promise.all([
    setSetting('gb_quiz_weight', String(quizWeight)),
    setSetting('gb_lesson_weight', String(lessonWeight)),
    setSetting('gb_pass_threshold', String(passThreshold)),
  ]);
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
  const [modRows]: any[] = await pool.query('SELECT id, planId, quiz IS NOT NULL AS hasQuiz FROM plan_modules WHERE planId IN (?)', [planIds]);
  const modsByPlan = new Map<string, { id: string; hasQuiz: boolean }[]>();
  for (const m of modRows) {
    const pid = String(m.planId);
    modsByPlan.set(pid, [...(modsByPlan.get(pid) || []), { id: String(m.id), hasQuiz: Boolean(m.hasQuiz) }]);
  }

  const allModIds = modRows.map((m: any) => String(m.id));
  const [lesRows]: any[] = allModIds.length
    ? await pool.query('SELECT id, moduleId FROM plan_lessons WHERE moduleId IN (?)', [allModIds])
    : [[]];
  const modToPlan = new Map<string, string>(modRows.map((m: any) => [String(m.id), String(m.planId)]));
  const lessonsByPlan = new Map<string, string[]>();
  const lessonsByMod = new Map<string, number>();
  for (const l of lesRows) {
    const mid = String(l.moduleId);
    lessonsByMod.set(mid, (lessonsByMod.get(mid) || 0) + 1);
    const pid = modToPlan.get(mid);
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
                SUM(CASE WHEN qp.attempts > 0 THEN 1 ELSE 0 END) AS attemptedCount,
                ROUND(AVG(CASE WHEN qp.attempts > 0 THEN qp.bestScore ELSE NULL END)) AS avgScore
         FROM quiz_progress qp
         JOIN plan_modules m ON m.id = qp.moduleId
         WHERE m.planId IN (?)
         GROUP BY qp.userId, m.planId`,
        [planIds],
      )
    : [[]];
  const qpMap = new Map<string, { passed: number; attempted: number; avg: number | null }>(
    qpRows.map((r: any) => [
      `${r.planId}:${r.userId}`,
      {
        passed: Number(r.passedCount) || 0,
        attempted: Number(r.attemptedCount) || 0,
        avg: r.avgScore !== null && r.avgScore !== undefined ? Number(r.avgScore) : null,
      },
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
    const planMods = modsByPlan.get(pid) || [];
    const modulesTotal = planMods.length;
    const quizModulesTotal = planMods.filter(m => m.hasQuiz).length;
    const unwrittenModules = planMods.filter(m => (lessonsByMod.get(m.id) || 0) === 0 && !m.hasQuiz).length;
    const generatedLessonModules = planMods.filter(m => (lessonsByMod.get(m.id) || 0) > 0).length;

    for (const uid of enrolled) {
      const u = userMap.get(uid);
      if (!u) continue;
      const key = `${pid}:${uid}`;
      const lessonsDone = lpMap.get(key) || 0;
      const rawLessonPercent = lessonsTotal > 0 ? (lessonsDone / lessonsTotal) * 100 : 0;
      const lessonPercent =
        lessonsTotal > 0
          ? Math.round(
              unwrittenModules > 0 && modulesTotal > 0
                ? rawLessonPercent * (generatedLessonModules / modulesTotal)
                : rawLessonPercent,
            )
          : 0;
      const qp = qpMap.get(key) || { passed: 0, attempted: 0, avg: null };
      const ov = ovMap.get(key);

      // Compute weighted score (quiz-only -> quiz 100%; lesson-only -> lesson 100%; mixed -> weighted)
      let autoScore: number;
      if (lessonsTotal === 0 && quizModulesTotal > 0) {
        autoScore = qp.avg ?? 0;
      } else if (quizModulesTotal === 0) {
        autoScore = lessonPercent;
      } else if (qp.avg === null) {
        autoScore = weights.lessonWeight === 0 ? 0 : Math.round((lessonPercent * weights.lessonWeight) / 100);
      } else {
        autoScore = Math.round((qp.avg * weights.quizWeight + lessonPercent * weights.lessonWeight) / 100);
      }

      const finalScore = ov && ov.score !== null ? ov.score : autoScore;
      const hasActivity = lessonsDone > 0 || qp.passed > 0 || qp.attempted > 0 || qp.avg !== null || (ov && ov.score !== null);

      let status: GradebookEntry['status'];
      if (ov && ov.score !== null) {
        status = finalScore >= weights.passThreshold ? 'passed' : 'failing';
      } else if (!hasActivity) {
        status = 'not_started';
      } else if (
        unwrittenModules === 0 &&
        (quizModulesTotal > 0 ? qp.passed >= quizModulesTotal : lessonsTotal > 0 && lessonsDone >= lessonsTotal) &&
        finalScore >= weights.passThreshold
      ) {
        status = 'passed';
      } else if (
        unwrittenModules === 0 &&
        finalScore < weights.passThreshold &&
        (quizModulesTotal > 0 ? qp.attempted >= quizModulesTotal : true) &&
        (lessonsTotal === 0 || lessonsDone >= lessonsTotal)
      ) {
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
