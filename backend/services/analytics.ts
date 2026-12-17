import { isAbout } from './quickQuestions';
import { pool } from './database';
import * as plans from './planService';
import { getKnowledgeGraph } from './knowledgeGraph';

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

export interface AnalyticsVelocityWeek {
  weekLabel: string;
  lessons: number;
  quizzes: number;
}

export interface AtRiskConcept {
  id: string;
  label: string;
  planId: string;
  planTitle: string;
  moduleId: string;
  moduleTitle: string;
  lessonId: string;
  urgency: 'weak' | 'overdue' | 'fading_soon';
  daysUntilFade: number;
  reason: string;
}

export interface CourseAnalyticsRow {
  id: string;
  title: string;
  percent: number;
  lessonsDone: number;
  lessonsTotal: number;
  modulesPassed: number;
  modulesTotal: number;
  quizAvg: number | null;
  strong: number;
  fading: number;
  weak: number;
}

export interface LearningAnalytics {
  overview: {
    retentionRate: number | null;
    lessonsCompleted: number;
    totalLessons: number;
    modulesPassed: number;
    totalModules: number;
    quizAverage: number | null;
    weakCount: number;
    dueReviewCount: number;
    activeDays30d: number;
  };
  velocity: AnalyticsVelocityWeek[];
  atRisk: AtRiskConcept[];
  courseBreakdown: CourseAnalyticsRow[];
  quizHistory: { moduleTitle: string; planTitle: string; score: number; passed: boolean; updatedAt: number }[];
}

export const getLearningAnalytics = async (userId: string): Promise<LearningAnalytics> => {
  const [userPlans, graph] = await Promise.all([
    plans.getPlansForUser(userId),
    getKnowledgeGraph(userId),
  ]);

  const now = Date.now();
  const eightWeeksAgo = now - 8 * WEEK_MS;

  const [[lpRows], [qpRows], [rcRows], [actRows]]: any[] = await Promise.all([
    pool.query('SELECT lessonId, completedAt FROM lesson_progress WHERE userId = ?', [userId]),
    pool.query('SELECT moduleId, bestScore, passed, updatedAt FROM quiz_progress WHERE userId = ? ORDER BY updatedAt DESC', [userId]),
    pool.query('SELECT moduleId, position, stage, dueAt, lapses FROM review_cards WHERE userId = ?', [userId]),
    pool.query('SELECT day FROM activity_days WHERE userId = ? AND day >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)', [userId]),
  ]);

  // 8-week velocity buckets
  const velocity: AnalyticsVelocityWeek[] = Array.from({ length: 8 }, (_, idx) => {
    const start = eightWeeksAgo + idx * WEEK_MS;
    const d = new Date(start);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return { weekLabel: label, lessons: 0, quizzes: 0 };
  });

  for (const r of lpRows) {
    const ts = Number(r.completedAt);
    if (ts >= eightWeeksAgo && ts <= now) {
      const bi = Math.min(7, Math.max(0, Math.floor((ts - eightWeeksAgo) / WEEK_MS)));
      velocity[bi].lessons++;
    }
  }
  for (const r of qpRows) {
    const ts = Number(r.updatedAt);
    if (ts >= eightWeeksAgo && ts <= now) {
      const bi = Math.min(7, Math.max(0, Math.floor((ts - eightWeeksAgo) / WEEK_MS)));
      velocity[bi].quizzes++;
    }
  }

  // Lesson-level completion timestamps for individual decay estimation
  const lessonCompletedAt = new Map<string, number>();
  for (const r of lpRows) lessonCompletedAt.set(r.lessonId, Number(r.completedAt));

  // Review cards due now / due within 7 days
  let dueReviewCount = 0;
  // By lesson: the cards about it, summed.
  const modCards = new Map<string, any[]>();
  for (const r of rcRows) {
    const dueAt = Number(r.dueAt);
    if (dueAt <= now) dueReviewCount++;
    modCards.set(r.moduleId, [...(modCards.get(r.moduleId) ?? []), r]);
  }
  const reviewed = new Map<string, { lapses: number; maxStage: number }>();
  for (const m of userPlans.flatMap(p => p.modules)) for (const [li, l] of m.lessons.entries()) {
    const about = (modCards.get(m.id) ?? []).filter(c => isAbout(c.position, li));
    if (about.length) reviewed.set(l.id, { lapses: about.reduce((n, c) => n + (Number(c.lapses) || 0), 0), maxStage: Math.max(...about.map(c => Number(c.stage) || 0)) });
  }

  // Estimated concept-level retention using individual lesson age + spaced-repetition stability.
  // Returns null when no concepts have been studied yet (avoids misleading 100% on empty accounts).
  const studiedItems = graph.courses.flatMap(c => c.concepts).filter(item => item.strength !== 'unstarted');
  let retentionRate: number | null = null;
  if (studiedItems.length > 0) {
    let sumRetention = 0;
    for (const item of studiedItems) {
      const md = reviewed.get(item.lessonId);
      const compAt = lessonCompletedAt.get(item.lessonId) ?? item.completedAt ?? now;
      const daysSince = Math.max(0, (now - compAt) / DAY_MS);
      // Higher spaced-repetition stage increases memory half-life; lapses reduce it.
      const stabilityDays = Math.max(4, (10 + (md?.maxStage || 0) * 12) / (1 + (md?.lapses || 0) * 0.6));
      let est = Math.exp(-daysSince / stabilityDays);
      if (item.strength === 'weak') est = Math.min(est, 0.35);
      else if (item.strength === 'fading') est = Math.min(est, 0.65);
      sumRetention += est;
    }
    retentionRate = Math.round((sumRetention / studiedItems.length) * 100);
  }

  // At-risk concepts (weak, overdue, or predicted to fade within 7 days based on per-lesson decay)
  const atRisk: AtRiskConcept[] = [];
  const seenAtRisk = new Set<string>();
  for (const c of graph.courses) {
    for (const item of c.concepts) {
      if (seenAtRisk.has(item.lessonId)) continue;
      const md = reviewed.get(item.lessonId);
      const compAt = lessonCompletedAt.get(item.lessonId) ?? item.completedAt;
      const daysSince = compAt ? Math.max(0, (now - compAt) / DAY_MS) : 0;
      const stabilityDays = Math.max(4, (10 + (md?.maxStage || 0) * 12) / (1 + (md?.lapses || 0) * 0.6));
      // Predict when this individual lesson's estimated retention drops below 60% (~0.51 * stabilityDays)
      const fadeThresholdDays = Math.round(stabilityDays * 0.51);
      const daysLeftByAge = compAt ? Math.round(fadeThresholdDays - daysSince) : 99;

      if (item.strength === 'weak') {
        seenAtRisk.add(item.lessonId);
        atRisk.push({
          id: item.id,
          label: item.label,
          planId: item.planId,
          planTitle: item.planTitle,
          moduleId: item.moduleId,
          moduleTitle: item.moduleTitle,
          lessonId: item.lessonId,
          urgency: 'weak',
          daysUntilFade: 0,
          reason: md && md.lapses > 0 ? `Missed ${md.lapses}× in review` : 'Weak spot in quiz',
        });
      } else if (item.strength === 'fading' || (compAt && daysLeftByAge <= 0)) {
        seenAtRisk.add(item.lessonId);
        atRisk.push({
          id: item.id,
          label: item.label,
          planId: item.planId,
          planTitle: item.planTitle,
          moduleId: item.moduleId,
          moduleTitle: item.moduleTitle,
          lessonId: item.lessonId,
          urgency: 'overdue',
          daysUntilFade: 0,
          reason: 'Ready for spaced review now',
        });
      } else if (compAt && daysLeftByAge > 0 && daysLeftByAge <= 7) {
        seenAtRisk.add(item.lessonId);
        atRisk.push({
          id: item.id,
          label: item.label,
          planId: item.planId,
          planTitle: item.planTitle,
          moduleId: item.moduleId,
          moduleTitle: item.moduleTitle,
          lessonId: item.lessonId,
          urgency: 'fading_soon',
          daysUntilFade: daysLeftByAge,
          reason: `Est. fade in ${daysLeftByAge}d`,
        });
      }
    }
  }
  const urgencyRank = { weak: 0, overdue: 1, fading_soon: 2 };
  atRisk.sort((a, b) => urgencyRank[a.urgency] - urgencyRank[b.urgency] || a.daysUntilFade - b.daysUntilFade);

  // Course breakdown + quiz history
  const modMeta = new Map<string, { moduleTitle: string; planTitle: string }>();
  const graphByCourse = new Map(graph.courses.map(gc => [gc.id, gc]));
  let lessonsCompleted = 0;
  let totalLessons = 0;
  let modulesPassed = 0;
  let totalModules = 0;
  const allScores: number[] = [];

  const courseBreakdown: CourseAnalyticsRow[] = userPlans.map(p => {
    const ls = p.modules.flatMap(m => m.lessons);
    const done = ls.filter(l => l.completed).length;
    const passed = p.modules.filter(m => m.quizPassed).length;
    const scores = p.modules.filter(m => typeof m.quizScore === 'number').map(m => m.quizScore as number);
    scores.forEach(sc => allScores.push(sc));
    p.modules.forEach(m => modMeta.set(m.id, { moduleTitle: m.title, planTitle: p.title }));

    lessonsCompleted += done;
    totalLessons += ls.length;
    modulesPassed += passed;
    totalModules += p.modules.length;

    const gc = graphByCourse.get(p.id);
    const strong = gc ? gc.concepts.filter(c => c.strength === 'strong').length : 0;
    const fading = gc ? gc.concepts.filter(c => c.strength === 'fading').length : 0;
    const weak = gc ? gc.concepts.filter(c => c.strength === 'weak').length : 0;

    return {
      id: p.id,
      title: p.title,
      percent: ls.length ? Math.round((done / ls.length) * 100) : 0,
      lessonsDone: done,
      lessonsTotal: ls.length,
      modulesPassed: passed,
      modulesTotal: p.modules.length,
      quizAvg: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      strong,
      fading,
      weak,
    };
  });

  const quizHistory = qpRows
    .filter((r: any) => typeof r.bestScore === 'number' && modMeta.has(r.moduleId))
    .slice(0, 12)
    .map((r: any) => {
      const meta = modMeta.get(r.moduleId)!;
      return {
        moduleTitle: meta.moduleTitle,
        planTitle: meta.planTitle,
        score: Number(r.bestScore),
        passed: Boolean(r.passed),
        updatedAt: Number(r.updatedAt),
      };
    });

  const quizAverage = allScores.length ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length) : null;

  return {
    overview: {
      retentionRate,
      lessonsCompleted,
      totalLessons,
      modulesPassed,
      totalModules,
      quizAverage,
      weakCount: graph.summary.weak,
      dueReviewCount,
      activeDays30d: actRows.length,
    },
    velocity,
    atRisk: atRisk.slice(0, 12),
    courseBreakdown,
    quizHistory,
  };
};
