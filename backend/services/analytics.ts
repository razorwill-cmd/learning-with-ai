import { pool } from './database';
import { getKnowledgeGraph, GraphCourse } from './knowledgeGraph';
import { localDay } from './activity';
import { isAbout } from './quickQuestions';
import { reviewSchedule } from './reviewService';
import { needsWork, NeedsWork, StudiedModule, StudyWeek, studyWeeks, upcomingReviews, UpcomingReviews } from './learningStats';

export interface CourseAnalyticsRow extends Pick<GraphCourse, 'id' | 'title' | 'percent' | 'modules' | 'next'> {
  quizAvg: number | null;
  lastStudied: number | null;
}

export interface LearningAnalytics {
  overview: {
    reviewsAnswered: number;
    reviewsRight: number | null; // percent; null until a review has been answered
    quizzesTaken: number;
    quizAverage: number | null;
    activeDays30d: number;
    lessonsCompleted: number;
    modulesPassed: number;
    totalModules: number;
    dueQuestions: number;
    dueFlashcards: number;
  };
  weeks: StudyWeek[];
  upcoming: UpcomingReviews;
  needsWork: NeedsWork[];
  courses: CourseAnalyticsRow[]; // most recently studied first
  quizHistory: { moduleId: string; planId: string; moduleTitle: string; planTitle: string; score: number; passed: boolean; updatedAt: number }[];
}

const average = (n: number[]) => (n.length ? Math.round(n.reduce((a, b) => a + b, 0) / n.length) : null);

export const getLearningAnalytics = async (userId: string, tz: number): Promise<LearningAnalytics> => {
  const now = Date.now();
  const [graph, cards, [lessonRows], [quizRows], [flashRows], [[log]], [[active]]]: any[] = await Promise.all([
    getKnowledgeGraph(userId),
    reviewSchedule(userId),
    pool.query('SELECT lessonId, completedAt FROM lesson_progress WHERE userId = ?', [userId]),
    // A quiz that was opened but never handed in has no score.
    pool.query('SELECT moduleId, bestScore, passed, updatedAt FROM quiz_progress WHERE userId = ? AND attempts > 0 ORDER BY updatedAt DESC', [userId]),
    pool.query('SELECT dueAt FROM flashcards WHERE userId = ?', [userId]),
    pool.query('SELECT COUNT(*) AS n, COALESCE(SUM(correct), 0) AS ok FROM review_log WHERE userId = ?', [userId]),
    pool.query('SELECT COUNT(*) AS n FROM activity_days WHERE userId = ? AND day BETWEEN ? AND ?', [userId, localDay(tz, now - 29 * 86_400_000), localDay(tz, now)]),
  ]);
  const courses: GraphCourse[] = graph.courses;
  const quizzes = new Map<string, any>(quizRows.map((q: any) => [q.moduleId, q]));

  const cardsOf = new Map<string, typeof cards>();
  for (const c of cards) cardsOf.set(c.moduleId, [...(cardsOf.get(c.moduleId) ?? []), c]);

  const studied: StudiedModule[] = courses.flatMap(course => course.modules.map((m): StudiedModule => {
    const own = cardsOf.get(m.id) ?? [];
    const missed = own.filter((c: any) => c.weak);
    const lessons = m.lessons.map((l, position) => ({ ...l, position }));
    // Only a lesson's own question says which lesson: a quiz question is about the whole module.
    const about = lessons.find(l => missed.some((c: any) => c.position >= 1000 && isAbout(c.position, l.position)));
    return {
      planId: course.id, planTitle: course.title, moduleId: m.id, moduleTitle: m.title,
      questions: own.length,
      missed: missed.length,
      missedLesson: about ? { id: about.id, title: about.title } : null,
      stale: lessons.filter(l => l.completedAt && l.strength === 'fading' && !own.some((c: any) => isAbout(c.position, l.position))).map(l => ({ id: l.id, title: l.title })),
      quizReady: !m.passed && lessons.length > 0 && m.lessonsDone === m.lessonsTotal,
    };
  }));

  const rows = courses.map((c): CourseAnalyticsRow => {
    const taken = c.modules.map(m => quizzes.get(m.id)).filter(Boolean);
    const times = [...c.modules.flatMap(m => m.lessons.map(l => l.completedAt ?? 0)), ...taken.map(q => Number(q.updatedAt))];
    return {
      id: c.id, title: c.title, percent: c.percent, modules: c.modules, next: c.next,
      quizAvg: average(taken.map(q => Number(q.bestScore))),
      lastStudied: Math.max(0, ...times) || null,
    };
  }).sort((a, b) => (b.lastStudied ?? 0) - (a.lastStudied ?? 0) || a.title.localeCompare(b.title));

  const modules = courses.flatMap(c => c.modules.map(m => ({ m, course: c })));
  const placeOf = new Map(modules.map(x => [x.m.id, x]));
  const scored = quizRows.filter((q: any) => placeOf.has(q.moduleId));
  const dueAt = cards.map((c: any) => c.dueAt as number), flashDue = flashRows.map((f: any) => Number(f.dueAt));

  return {
    overview: {
      reviewsAnswered: Number(log.n),
      reviewsRight: Number(log.n) ? Math.round((Number(log.ok) / Number(log.n)) * 100) : null,
      quizzesTaken: scored.length,
      quizAverage: average(scored.map((q: any) => Number(q.bestScore))),
      activeDays30d: Number(active.n),
      lessonsCompleted: modules.reduce((n, x) => n + x.m.lessonsDone, 0),
      modulesPassed: modules.filter(x => x.m.passed).length,
      totalModules: modules.length,
      dueQuestions: dueAt.filter((at: number) => at <= now).length,
      dueFlashcards: flashDue.filter((at: number) => at <= now).length,
    },
    weeks: studyWeeks(lessonRows.map((l: any) => Number(l.completedAt)), quizRows.map((q: any) => Number(q.updatedAt)), now, tz),
    upcoming: upcomingReviews([...dueAt, ...flashDue], now, tz),
    needsWork: needsWork(studied),
    courses: rows,
    quizHistory: scored.slice(0, 5).map((q: any) => {
      const { m, course } = placeOf.get(q.moduleId)!;
      return { moduleId: m.id, planId: course.id, moduleTitle: m.title, planTitle: course.title, score: Number(q.bestScore), passed: Boolean(q.passed), updatedAt: Number(q.updatedAt) };
    }),
  };
};
