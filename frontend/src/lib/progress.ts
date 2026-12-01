import { LearningPlan, Lesson, Module } from '../types';

export const lessonsOf = (plan: LearningPlan): Lesson[] => plan.modules.flatMap(m => m.lessons || []);

export const isUnlocked = (plan: LearningPlan, i: number): boolean => i === 0 || Boolean(plan.modules[i - 1]?.quizPassed);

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

// The course as steps in order: each module's lessons, then its quiz. It stops at the first module whose
// lessons aren't written yet, since nothing past that point is known.
export interface CourseStep { kind: 'lesson' | 'quiz'; module: Module; lesson?: Lesson; done: boolean }
export const courseSteps = (plan: LearningPlan): CourseStep[] => {
  const steps: CourseStep[] = [];
  for (const module of plan.modules) {
    const lessons = module.lessons || [];
    if (!lessons.length) break;
    // A passed module is done as far as "what's next" goes, even with a lesson left unread.
    for (const lesson of lessons) steps.push({ kind: 'lesson', module, lesson, done: Boolean(lesson.completed || module.quizPassed) });
    steps.push({ kind: 'quiz', module, done: Boolean(module.quizPassed) });
  }
  return steps;
};

// Dashboard "Up next": the step before the current one, the current one (the first not done) and the two after it.
// Null when there is no current step: the course is finished, or its next lessons aren't written yet.
export const upNext = (plan: LearningPlan): { steps: CourseStep[]; current: number } | null => {
  const all = courseSteps(plan);
  const i = all.findIndex(s => !s.done);
  if (i < 0) return null;
  const from = Math.max(0, i - 1);
  return { steps: all.slice(from, i + 3), current: i - from };
};

// The course page's rule: the module opens when the one before passes its quiz; a lesson opens when it is the
// first, the one before is finished, or it was finished itself.
export const lessonLock = (plan: LearningPlan, moduleIndex: number, lessonIndex: number): string | null => {
  if (!isUnlocked(plan, moduleIndex)) return `Opens when you pass Module ${moduleIndex}'s quiz`;
  const lessons = plan.modules[moduleIndex].lessons || [];
  return lessonIndex === 0 || lessons[lessonIndex - 1]?.completed || lessons[lessonIndex]?.completed ? null : 'Opens after the lesson before';
};
