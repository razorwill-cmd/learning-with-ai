import { LearningPlan, Lesson, Module } from '../types';

export const lessonsOf = (plan: LearningPlan): Lesson[] => plan.modules.flatMap(m => m.lessons || []);

export const isUnlocked = (plan: LearningPlan, i: number): boolean => i === 0 || Boolean(plan.modules[i - 1]?.quizPassed);

// A standalone assessment already has a quiz, even though it has no lessons.
export const quizReady = (m: Module): boolean =>
  m.lessons?.length ? m.lessons.every(l => l.completed) : (m.quiz?.length ?? m.quizCount ?? 0) > 0;

const moduleProgress = (m: Module): number => {
  if (m.quizPassed) return 1;
  const ls = m.lessons || [];
  return ls.length ? (ls.filter(l => l.completed).length / ls.length) * 0.9 : 0;
};

// Modules get their lessons only once unlocked, so progress is measured per module.
export const planPercent = (plan: LearningPlan): number =>
  plan.modules.length ? Math.round((plan.modules.reduce((a, m) => a + moduleProgress(m), 0) / plan.modules.length) * 100) : 0;

export const nextLesson = (plan: LearningPlan): Lesson | undefined => lessonsOf(plan).find(l => !l.completed);

export type PlanStatus = 'active' | 'new' | 'done';
export const planStatus = (plan: LearningPlan): PlanStatus =>
  planPercent(plan) >= 100 ? 'done' : lessonsOf(plan).some(l => l.completed) ? 'active' : 'new';
export const STATUS: Record<PlanStatus, { label: string; color: string; hint: string }> = {
  active: { label: 'In progress', color: 'amber', hint: 'Plans you have started' },
  new: { label: 'Not started', color: 'muted', hint: 'Waiting for a first lesson' },
  done: { label: 'Finished', color: 'accent', hint: 'Every quiz passed' },
};

// Only quizzes that were actually passed; an unattempted quiz is stored with a score of 0.
export const quizAverage = (plans: LearningPlan[]): number | null => {
  const s = plans.flatMap(p => p.modules).filter(m => m.quizPassed && typeof m.quizScore === 'number').map(m => m.quizScore as number);
  return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : null;
};

// "Quickshell Mastery: Building ..." -> "Quickshell Mastery" for cards. The plan page shows the full title.
export const shortTitle = (title: string): string => {
  const head = title.split(/\s*[:\u2013\u2014|]\s+/)[0].trim();
  return head.length >= 6 ? head : title;
};

// Lesson length choices are stored as 10, 20 or 40; this is how long each now takes to work through.
export const LESSON_MINUTES: Record<number, number> = { 10: 20, 20: 40, 40: 60 };

// The course page's rule: the module opens when the one before passes its quiz; a lesson opens when it is the
// first, the one before is finished, or it was finished itself.
export const lessonLock = (plan: LearningPlan, moduleIndex: number, lessonIndex: number): string | null => {
  if (!isUnlocked(plan, moduleIndex)) return `Opens when you pass Module ${moduleIndex}'s quiz`;
  const lessons = plan.modules[moduleIndex].lessons || [];
  return lessonIndex === 0 || lessons[lessonIndex - 1]?.completed || lessons[lessonIndex]?.completed ? null : 'Opens after the lesson before';
};
