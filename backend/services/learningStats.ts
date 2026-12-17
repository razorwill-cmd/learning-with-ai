// The sums behind Learning Analytics, apart from the database. Days are the learner's own: tz is their UTC offset as
// Date.getTimezoneOffset gives it.
const DAY_MS = 86_400_000;
const dayNumber = (at: number, tz: number) => Math.floor((at - tz * 60_000) / DAY_MS);
const isoDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

export interface StudyWeek { from: string; lessons: number; quizzes: number }

// Weeks of 7 days, the last one ending today.
export const studyWeeks = (lessons: number[], quizzes: number[], now: number, tz: number, count = 8): StudyWeek[] => {
  const first = dayNumber(now, tz) - count * 7 + 1;
  const weeks = Array.from({ length: count }, (_, i): StudyWeek => ({ from: isoDay(first + i * 7), lessons: 0, quizzes: 0 }));
  const add = (times: number[], key: 'lessons' | 'quizzes') => {
    for (const at of times) {
      const week = weeks[Math.floor((dayNumber(at, tz) - first) / 7)];
      if (week) week[key]++;
    }
  };
  add(lessons, 'lessons');
  add(quizzes, 'quizzes');
  return weeks;
};

export interface UpcomingReviews { now: number; laterToday: number; days: { day: string; due: number }[] }

// What is ready now, what becomes ready later today, and each of the days after.
export const upcomingReviews = (dueAts: number[], now: number, tz: number, daysAhead = 6): UpcomingReviews => {
  const today = dayNumber(now, tz);
  const out: UpcomingReviews = { now: 0, laterToday: 0, days: Array.from({ length: daysAhead }, (_, i) => ({ day: isoDay(today + 1 + i), due: 0 })) };
  for (const at of dueAts) {
    const ahead = dayNumber(at, tz) - today;
    if (at <= now) out.now++;
    else if (ahead === 0) out.laterToday++;
    else if (ahead <= daysAhead) out.days[ahead - 1].due++;
  }
  return out;
};

export interface StudiedModule {
  planId: string; planTitle: string; moduleId: string; moduleTitle: string;
  questions: number; // its review questions
  missed: number; // those that are weak spots now
  missedLesson: { id: string; title: string } | null; // the first lesson with a missed question of its own
  stale: { id: string; title: string }[]; // finished over two weeks ago, with no review question to bring them back
  quizReady: boolean; // every lesson is finished and the quiz is not passed: taking it brings them into Review
}
export interface NeedsWork {
  kind: 'practice' | 'quiz' | 'reread';
  planId: string; planTitle: string; moduleId: string; moduleTitle: string;
  lessonId: string | null; lessonTitle: string | null;
  missed: number; questions: number; lessons: number;
}

// Modules with missed questions first, most missed on top; then those with lessons to read again.
export const needsWork = (modules: StudiedModule[]): NeedsWork[] => modules
  .filter(m => m.missed > 0 || m.stale.length > 0)
  .map((m): NeedsWork => {
    const lesson = m.missed > 0 ? m.missedLesson : m.stale[0];
    return {
      kind: m.missed > 0 ? 'practice' : m.quizReady ? 'quiz' : 'reread',
      planId: m.planId, planTitle: m.planTitle, moduleId: m.moduleId, moduleTitle: m.moduleTitle,
      lessonId: lesson?.id ?? null, lessonTitle: lesson?.title ?? null,
      missed: m.missed, questions: m.questions, lessons: m.stale.length,
    };
  })
  .sort((a, b) => b.missed - a.missed || b.missed / (b.questions || 1) - a.missed / (a.questions || 1) || b.lessons - a.lessons);
