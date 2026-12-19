// The arithmetic behind the Study Planner, apart from the database. Days are numbered from today (0), in the learner's
// own time zone; the caller says which weekday today is.

export interface PlanItem {
  kind: 'lesson' | 'quiz';
  id: string | null; // null for a lesson that isn't written yet
  title: string;
  moduleId: string;
  moduleTitle: string;
  minutes: number;
  estimated: boolean; // its module isn't written yet
}
export interface PlanCourse { id: string; title: string; target: number | null; items: PlanItem[] } // target: the day number to finish by

export interface PlanEntry extends PlanItem {
  planId: string;
  first: boolean; // the course's next step: the only one that is open now
  spend: number; // minutes on this day
  before: number; // minutes already spent on it on earlier days
}
export interface PlanDay { day: number; minutes: number; reviews: number; entries: PlanEntry[] }
export interface CourseForecast { id: string; finish: number | null } // null: not within the horizon

export const HORIZON = 3 * 365;
const MIN_START = 15; // a new item isn't begun with less than this left, unless it fits
const OVER = 10; // a day may run over by this much to finish an item: better than a few minutes of it tomorrow
export const REVIEWS_PER_MINUTE = 3;
export const QUIZ_MINUTES = 15;
export const reviewMinutes = (questions: number) => Math.ceil(questions / REVIEWS_PER_MINUTE);

export interface PlanInput {
  week: number[]; // minutes, Monday first
  weekday: number; // today's, 0 is Monday
  spentToday: number; // minutes of finished work
  reviewedToday: number; // questions answered
  reviews: number[]; // questions that come back, by day; the first is everything due now or later today
  courses: PlanCourse[];
}

type Simulation = { days: PlanDay[]; courses: CourseForecast[] };

// Courses take turns for as long as every target can still be met. If taking turns makes one late, targets go first
// sooner, and in the end always: only then is a target really out of reach.
export const simulate = (input: PlanInput): Simulation => {
  const late = (s: Simulation) => input.courses.some((c, i) => c.target !== null && c.target >= 0 && c.items.length > 0 && (s.courses[i].finish ?? Infinity) > c.target);
  let result = run(input, 0.8);
  for (const share of [0.6, 0]) {
    if (!late(result)) break;
    result = run(input, share);
  }
  return result;
};

// share: how much of the time before a target may be needed for it before its course goes first
const run = (input: PlanInput, share: number): Simulation => {
  const { week, weekday, courses } = input;
  const timeOn = (d: number) => week[(weekday + d) % 7];
  const left = courses.map(c => c.items.reduce((n, i) => n + i.minutes, 0));
  const at = courses.map(() => 0); // which item each course is on
  const used = courses.map(() => 0); // minutes spent on that item so far
  const finish: (number | null)[] = courses.map(c => (c.items.length ? null : 0));
  const days: PlanDay[] = [];
  if (!week.some(m => m > 0)) return { days, courses: courses.map((c, i) => ({ id: c.id, finish: finish[i] })) };

  const total = [0]; // time before each day
  for (let d = 0; d < HORIZON; d++) total.push(total[d] + timeOn(d));

  let turn = 0;
  let current = -1; // a course in the middle of an item keeps its turn
  const waiting = () => courses.map((_, i) => i).filter(i => at[i] < courses[i].items.length);
  const pick = (day: number, free: number): number => {
    const open = waiting();
    if (!open.length) return -1;
    // The time until each achievable target, less what it and the achievable targets before it still need.
    // Already-overdue courses (target < day) do not starve achievable future targets.
    const dated = open.filter(i => courses[i].target !== null).sort((a, b) => courses[a].target! - courses[b].target!);
    const achievable = dated.filter(i => courses[i].target! >= day);
    let need = 0;
    for (const i of achievable) {
      need += left[i];
      const end = Math.min(HORIZON - 1, courses[i].target!);
      const have = free + total[end + 1] - total[day + 1];
      if (need > have * share) return achievable[0];
    }
    const next = open.find(i => i >= turn) ?? open[0];
    turn = next + 1;
    return next;
  };

  let carried = 0;
  for (let d = 0; d < HORIZON; d++) {
    const minutes = timeOn(d);
    carried += input.reviews[d] ?? 0;
    const done = d === 0 ? input.reviewedToday : 0;
    // Reviews come first, but never take more than half of a day, so a pile of them can't stop the course.
    const most = Math.floor(minutes / 2) * REVIEWS_PER_MINUTE;
    let free = minutes - (d === 0 ? input.spentToday : 0);
    const reviews = free > 0 ? Math.max(0, Math.min(carried, most - done, free * REVIEWS_PER_MINUTE)) : 0;
    carried -= reviews;
    free -= reviewMinutes(reviews);
    const entries: PlanEntry[] = [];
    while (free > 0) {
      if (current < 0) current = pick(d, free);
      if (current < 0) break;
      const course = courses[current];
      const item = course.items[at[current]];
      const rest = item.minutes - used[current];
      const untouched = !entries.length && (d > 0 || !input.spentToday);
      const going = used[current] > 0 || untouched || free >= MIN_START;
      if (rest > free && !going) break;
      const spend = rest <= free + OVER ? rest : free;
      entries.push({ ...item, planId: course.id, first: at[current] === 0, spend, before: used[current] });
      free -= spend;
      left[current] -= spend;
      used[current] += spend;
      if (used[current] < item.minutes) break; // the day is full
      used[current] = 0;
      if (++at[current] === course.items.length) finish[current] = d;
      current = -1;
    }
    if (d === 0 || reviews || entries.length) days.push({ day: d, minutes, reviews, entries });
    if (d >= input.reviews.length && !carried && !waiting().length) break;
  }
  return { days, courses: courses.map((c, i) => ({ id: c.id, finish: finish[i] })) };
};

const STEP = 15, MOST = 240;

// The smallest addition to every study day that gets a course done by its target, as the new week. Null: none does.
export const moreTime = (input: PlanInput, courseId: string): number[] | null => {
  const target = input.courses.find(c => c.id === courseId)?.target;
  if (target === null || target === undefined || target < 0) return null;
  const base = input.week.some(m => m > 0) ? input.week : input.week.map(() => 1); // nothing yet: every day
  const widen = (n: number) => base.map(m => (m > 0 ? Math.min(MOST, Math.floor(m / STEP) * STEP + n * STEP) : 0));
  const works = (n: number) => {
    const f = simulate({ ...input, week: widen(n) }).courses.find(c => c.id === courseId)!.finish;
    return f !== null && f <= target;
  };
  if (!works(MOST / STEP)) return null;
  for (let n = 1; ; n++) if (works(n)) return widen(n);
};

interface SourceModule { id: string; title: string; passed: boolean; hasQuiz?: boolean; lessons: { id: string; title: string; completed: boolean }[] }

// What is left of a course, in order. Modules get their lessons only when they open, so one without any counts as many as
// the others have on average — unless it is an already-authored quiz-only module (hasQuiz && no lessons).
export const itemsLeft = (modules: SourceModule[], lessonMinutes: number, usual: number): PlanItem[] => {
  const written = modules.filter(m => m.lessons.length);
  const each = written.length ? Math.max(1, Math.round(written.reduce((n, m) => n + m.lessons.length, 0) / written.length)) : usual;
  return modules.flatMap((m): PlanItem[] => {
    const base = { moduleId: m.id, moduleTitle: m.title };
    const quizOnly = !m.lessons.length && Boolean(m.hasQuiz);
    const quiz: PlanItem[] = m.passed ? [] : [{ ...base, kind: 'quiz', id: m.id, title: m.title, minutes: QUIZ_MINUTES, estimated: !m.lessons.length && !quizOnly }];
    if (quizOnly) return quiz;
    if (!m.lessons.length) return m.passed ? [] : [...Array.from({ length: each }, (_, i): PlanItem => ({ ...base, kind: 'lesson', id: null, title: `Lesson ${i + 1}`, minutes: lessonMinutes, estimated: true })), ...quiz];
    return [...m.lessons.filter(l => !l.completed).map((l): PlanItem => ({ ...base, kind: 'lesson', id: l.id, title: l.title, minutes: lessonMinutes, estimated: false })), ...quiz];
  });
};
