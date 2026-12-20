import React, { Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Dropdown } from './Dropdown';
import { WeakSpotsCard } from './WeakSpotsCard';
import { StudyHeatmap } from './StudyHeatmap';
import { StudyToday, TodayTime } from './StudyToday';
import { Link } from 'react-router-dom';
import { Ring } from './Ring';
import { ContinueCard } from './ContinueCard';
import { StreakTag } from './Streak';

const ScoreBars = React.lazy(() => import('./Gauges').then(m => ({ default: m.ScoreBars })));
const MicroSprintModal = React.lazy(() => import('./MicroSprintModal').then(m => ({ default: m.MicroSprintModal })));
import { useScormCourses } from '../hooks/useScormCourses';
import { scormDueSoon } from '../lib/scormCourses';
import { planPercent, planStatus, lessonsOf, quizAverage, shortTitle, STATUS, PlanStatus } from '../lib/progress';
import { AppUser, LearningPlan, Lesson, Module, ForumComment } from '../types';
import { SharedCourseAction } from './SharedCourseAction';
import { paths } from '../lib/paths';
import { lastActivity } from '../lib/lastActivity';
import { isSample } from '../lib/sample';
import * as db from '../services/db';
import { StarIcon } from './icons/StarIcon';
import { Avatar } from './Avatar';
import { useStudyPlan } from '../hooks/useStudyPlan';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';

interface WelcomeScreenProps {
  user: AppUser;
  review: db.Review | null;
  learningPlans: LearningPlan[];
  onCreatePlan: (topic: string) => void;
  onSelectPlan: (plan: LearningPlan) => void;
  onGenerateLessons: (module: Module, plan: LearningPlan) => void;
  onResumeLesson: (lesson: Lesson, plan: LearningPlan) => void;
  onStartQuiz: (module: Module, plan: LearningPlan) => void;
  onImportCourse?: (file: File) => void;
  onCopyCourse: (token: string) => Promise<void>; // a course shared in the Forum (Plan of the week)
  notice?: React.ReactNode; // shown above everything, e.g. "Finish setting up" for an admin
}

// "Good morning, Alex" by the viewer's local hour: 5–11 morning, 12–17 afternoon, otherwise evening.
const greeting = (name: string, hour = new Date().getHours()) =>
  `Good ${hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'afternoon' : 'evening'}, ${name.trim().split(/\s+/)[0] || name}`;

// Isolated so typing into #topic never re-renders StudyHeatmap, ScoreBars, or the course cards.
const TopicBuilder: React.FC<{
  hasFocus: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onCreatePlan: (topic: string) => void;
}> = React.memo(({ hasFocus, inputRef, onCreatePlan }) => {
  const [topic, setTopic] = useState('');
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreatePlan(topic.trim());
  };
  return (
    <div className="w-full lg:w-[420px]">
      <form onSubmit={handleSubmit} className="flex w-full items-center gap-1.5 rounded-lg border border-brand-text/20 bg-brand-surface p-1.5 pl-3 shadow-sm focus-within:border-brand-gold-text sm:gap-2 sm:pl-4">
        <label htmlFor="topic" className="sr-only">What do you want to learn?</label>
        <input ref={inputRef} id="topic" value={topic} maxLength={300} onChange={e => setTopic(e.target.value)} placeholder="What do you want to learn?" className="min-w-0 flex-1 bg-transparent text-sm placeholder:text-brand-text-muted focus:outline-none sm:text-base" style={{ outline: 'none' }} />
        {/* The course card's button is the main action; this one takes the accent only when there is nothing to continue. */}
        <Button variant={hasFocus ? 'outline' : 'default'} className="flex-shrink-0 px-3 sm:px-4" type="submit">Set up course</Button>
      </form>
      <div className="mt-1.5 flex justify-end px-1">
        <Link to={paths.start()} className="text-xs text-brand-text-muted transition-colors hover:text-brand-text hover:underline">
          Or start from a PDF, notes, or URL →
        </Link>
      </div>
    </div>
  );
});

export const WelcomeScreen: React.FC<WelcomeScreenProps> = React.memo(({ user, review, learningPlans, onCreatePlan, onSelectPlan, onGenerateLessons, onResumeLesson, onStartQuiz, onImportCourse, onCopyCourse, notice }) => {
  const [planOfTheWeek, setPlanOfTheWeek] = useState<ForumComment | null>(null);
  const [sprintOpen, setSprintOpen] = useState(false);
  const topicField = useRef<HTMLInputElement>(null);

  // SCORM courses have their own page; the dashboard keeps only a line for those due within a week.
  // Shared store in useScormCourses already fetches once per user and refreshes on lwa:scorm-changed.
  const { courses: scormCourses } = useScormCourses(user.id);

  const suggestions = useMemo(() => {
    const allTopics = [
      "The History of Ancient Rome", "Machine Learning Fundamentals", "The Art of Creative Writing",
      "Introduction to Astrophysics", "Basics of Personal Finance", "The Philosophy of Stoicism",
      "How to play the Guitar", "The Science of Cooking", "Beginner's Guide to Digital Photography"
    ];
    return [...allTopics].sort(() => 0.5 - Math.random()).slice(0, 3);
  }, []);

  useEffect(() => {
    const fetchPlanOfWeek = async () => {
        try {
            const plan = await db.getPlanOfTheWeek();
            setPlanOfTheWeek(plan);
        } catch (error) {
            console.error("Failed to fetch plan of the week", error);
        }
    };
    fetchPlanOfWeek();
  }, [user.id]);

  const { plan: study, ready: studyReady, change: changeStudy } = useStudyPlan(user.id, learningPlans.length > 0, review?.due);

  // The course to continue: most recently opened course first, else one under way, else any with a lesson left, else newest.
  const recentActivity = useMemo(() => lastActivity(user.id), [user.id]);

  const focus = useMemo(() => {
    const unfinished = (p: LearningPlan) => lessonsOf(p).some(l => !l.completed);
    const recent = learningPlans.find(p => p.id === recentActivity.planId && (!recentActivity.legacy || p.ownerId === user.id));
    if (recent && unfinished(recent)) return recent;
    return learningPlans.find(p => planStatus(p) === 'active' && unfinished(p)) || recent || learningPlans.find(p => planStatus(p) === 'active')
      || learningPlans.find(unfinished) || learningPlans[learningPlans.length - 1];
  }, [learningPlans, recentActivity, user.id]);

  const handleSuggestionClick = (suggestion: string) => {
    onCreatePlan(suggestion);
  };

  const [filter, setFilter] = useState<'all' | PlanStatus>('all');
  const counts = useMemo(
    () => (['active', 'new', 'done'] as PlanStatus[]).map(k => ({ key: k, n: learningPlans.filter(p => planStatus(p) === k).length })).filter(c => c.n > 0),
    [learningPlans]
  );
  const tab = counts.some(c => c.key === filter) ? filter : 'all';
  const listed = useMemo(
    () => learningPlans.filter(p => tab === 'all' || planStatus(p) === tab),
    [learningPlans, tab]
  );
  const scores = useMemo(
    () => learningPlans.flatMap(p => p.modules.filter(m => m.quizPassed && typeof m.quizScore === 'number').map(m => ({ label: m.title, score: m.quizScore as number }))).slice(-24),
    [learningPlans]
  );
  const stats = useMemo<[string, string | number][]>(() => {
    const pct = quizAverage(learningPlans);
    const allModules = learningPlans.flatMap(p => p.modules);
    return [
      ['Plans', learningPlans.length],
      ['Lessons finished', learningPlans.flatMap(lessonsOf).filter(l => l.completed).length],
      ['Modules passed', `${allModules.filter(m => m.quizPassed).length} of ${allModules.length}`],
      ...(pct === null ? [] : [['Quiz average', `${pct}%`] as [string, string]]),
    ];
  }, [learningPlans]);
  const label = 'text-sm text-brand-text-muted';

  const builder = <TopicBuilder hasFocus={Boolean(focus)} inputRef={topicField} onCreatePlan={onCreatePlan} />;

  const scormDue = scormDueSoon(scormCourses, Date.now());
  const scormLine = scormDue.count > 0 ? (
    <section aria-label="SCORM courses due soon" className="card flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3.5">
      <p className="text-sm font-medium">
        {scormDue.count} SCORM {scormDue.count === 1 ? 'course' : 'courses'} due soon
        {scormDue.overdue > 0 && <span className="text-brand-bad"> · {scormDue.overdue} overdue</span>}
      </p>
      <Button asChild variant="outline" className="px-3 py-1.5 text-sm"><Link to={paths.scormCourses}>Open SCORM Courses</Link></Button>
    </section>
  ) : null;

  if (!focus) {
    return (
      <div className="page space-y-8">
        {notice && <div className="mx-auto max-w-3xl">{notice}</div>}
        <div className={`mx-auto max-w-3xl ${notice ? 'pt-5' : 'pt-[6vh]'}`}>
          <section className="card p-8 sm:p-10">
            <h1 className="text-4xl font-semibold leading-tight tracking-tight">Welcome, {user.username || user.name}. What do you want to learn?</h1>
            <p className="mt-3 text-brand-text-muted">Name any subject and your course appears here as a route with lessons and quizzes.</p>
            <div className="mt-7">{builder}</div>
            <div className="mt-5 flex flex-wrap gap-2">{suggestions.map(x => <Button variant="outline" className="px-4 py-2" key={x} onClick={() => handleSuggestionClick(x)}>{x}</Button>)}</div>
          </section>
        </div>
        {scormLine && <div className="mx-auto max-w-3xl">{scormLine}</div>}
      </div>
    );
  }

  const continueCard = <ContinueCard plan={focus} savedLessonId={recentActivity.planId === focus.id && (!recentActivity.legacy || focus.ownerId === user.id) ? recentActivity.lessonId : undefined} onResume={onResumeLesson} onWriteLessons={onGenerateLessons} onOpenPlan={onSelectPlan} onStartQuiz={onStartQuiz} />;
  const scoreChart = scores.length >= 3 ? <section className="card p-5" aria-label="Best quiz scores"><h2 className={label}>Best quiz score for each module</h2><div className="mt-6"><Suspense fallback={<div className="h-44" />}><ScoreBars scores={scores} /></Suspense></div></section> : null;
  // Nothing left in any planned course, or no study time: Home is as it is without a plan.
  const planned = Boolean(study && study.week.some(m => m > 0) && (study.done.length || study.courses.some(c => c.lessonsLeft || c.quizzesLeft)));
  const canPlan = Boolean(study && study.week.some(m => m > 0) && study.available.some(c => c.id === focus.id));
  const minutes = review ? Math.max(1, Math.ceil((Math.min(20, review.due) * 20) / 60)) : 0;
  return (
    <div className="page space-y-8">
      {notice}
      {sprintOpen && <Suspense fallback={null}><MicroSprintModal plans={learningPlans} onClose={() => setSprintOpen(false)} /></Suspense>}
      <header className="flex flex-col gap-4 pt-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="min-w-0 text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]">{greeting(user.username || user.name)}</h1>
          <StreakTag />
          <Button
            variant="outline"
            onClick={() => setSprintOpen(true)}
            className="h-8 rounded-full border-brand-gold/40 bg-brand-gold/10 px-3.5 text-brand-gold-text hover:bg-brand-gold/20 hover:text-brand-gold-text"
          >
            ⚡ 5-Min Sprint
          </Button>
        </div>
        {builder}
      </header>

      {/* What to do now: today's plan once there is one, else the course to continue and the reviews */}
      {!studyReady ? <div className="card h-56 animate-pulse" aria-hidden="true" /> : planned ? (
        <div className={`grid gap-4 ${review?.weak ? 'lg:grid-cols-[minmax(0,1fr)_300px]' : ''}`}>
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-label="Today" className="card p-6 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <h2 className="text-lg font-semibold">Today</h2>
                <div className="flex items-center gap-4"><TodayTime plan={study!} /><Link to={paths.planner} className="text-sm text-brand-text-muted underline-offset-4 hover:text-brand-text hover:underline">Study Planner</Link></div>
              </div>
              {study!.days[0].minutes > 0 && <Progress value={Math.min(100, (study!.spent / study!.days[0].minutes) * 100)} className="mt-3 h-1.5" aria-label="Today’s study time" />}
              <div className="mt-5"><StudyToday plan={study!} /></div>
            </section>
            {!study!.courses.some(c => c.id === focus.id) && continueCard}
            {scoreChart}
          </div>
          {Boolean(review?.weak) && <div className="self-start"><WeakSpotsCard labelClass={label} /></div>}
        </div>
      ) : (
        <div className={`grid gap-4 ${review && review.total > 0 ? 'lg:grid-cols-[minmax(0,1fr)_300px]' : ''}`}>
          <div className="flex min-w-0 flex-col gap-4">
            {continueCard}
            {canPlan && (
              <section aria-label="Plan your days" className="card flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-sm font-medium">See what to do each day, and when you’ll finish</p>
                  <p className="text-sm text-brand-text-muted">{study!.weekSaved ? 'Uses the study time you set in the Study Planner.' : 'Starts at 30 minutes a day. Change it in the Study Planner.'}</p>
                </div>
                <Button variant="outline" className="px-3 py-1.5 text-sm" onClick={() => changeStudy(() => db.saveStudyCourse(focus.id, ''))}>Plan this course</Button>
              </section>
            )}
            {scoreChart}
          </div>
          {review && review.total > 0 && (
            <div className="flex flex-col gap-4">
            <section className="card flex flex-1 flex-col justify-between gap-4 p-6" aria-label="Review">
              <div>
                <h2 className={label}>Review</h2>
                <p className="mt-2 text-lg font-medium leading-snug">{review.due ? `${review.due} ${review.due === 1 ? 'question' : 'questions'} ready to review` : 'You are up to date on review'}</p>
                <p className={`mt-1 ${label}`}>{[review.due ? `About ${minutes} min` : `${review.total} in your review`, review.streak > 1 && `${review.streak} days in a row`].filter(Boolean).join(' · ')}</p>
              </div>
              {review.due > 0 && <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline"><Link to={paths.review}>Start review</Link></Button>
                <Button asChild variant="outline"><Link to={paths.review + '?adaptive=1'}>Adaptive practice</Link></Button>
              </div>}
            </section>
            <WeakSpotsCard labelClass={label} />
            </div>
          )}
        </div>
      )}

      {scormLine}

      {/* Your plans */}
      <section aria-label="Your plans">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Your plans</h2>
          <div className="flex items-center gap-2">
            {counts.length > 1 && <Dropdown aria-label="Filter plans" value={tab} onChange={e => setFilter(e.target.value as 'all' | PlanStatus)} className="rounded-lg border border-brand-border bg-brand-surface px-3 py-1.5 text-sm"><option value="all">All ({learningPlans.length})</option>{counts.map(c => <option key={c.key} value={c.key}>{STATUS[c.key].label} ({c.n})</option>)}</Dropdown>}
            {onImportCourse && (
              <Button asChild variant="outline" className="cursor-pointer px-3 py-1.5 text-sm"><label>
                Import course
                <input type="file" accept=".json,application/json" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) onImportCourse(f); e.target.value = ''; }} />
              </label></Button>
            )}
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map(([l, v]) => (
            <div key={l} className="card px-4 py-3">
              <dt className="text-xs font-medium text-brand-text-muted">{l}</dt>
              <dd className="mt-1 text-xl font-semibold tracking-tight text-brand-text">{v}</dd>
            </div>
          ))}
        </dl>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {listed.map(p => {
            const allLessons = lessonsOf(p);
            const doneLessons = allLessons.filter(l => l.completed).length;
            const meta = allLessons.length > 0 ? `${doneLessons}/${allLessons.length} lessons` : `${p.modules.length} modules`;
            const isFocus = p.id === focus.id;
            return (
              <li key={p.id} className="[contain-intrinsic-size:auto_84px] [content-visibility:auto]">
                <button
                  onClick={() => onSelectPlan(p)}
                  aria-current={isFocus ? 'true' : undefined}
                  className={`card flex h-full w-full items-center gap-3.5 p-4 text-left transition hover:bg-brand-surface-light ${isFocus ? '!border-brand-accent/50' : ''}`}
                >
                  <Ring percent={planPercent(p)} size={46} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className="line-clamp-2 font-medium leading-snug">{shortTitle(p.title)}</span>
                      {isFocus && (
                        <Badge variant="secondary" className="bg-brand-accent/15 text-[10px] font-semibold text-brand-gold-text">
                          Current
                        </Badge>
                      )}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-brand-text-muted">
                      <span className="h-2 w-2 rounded-full" style={{ background: `rgb(var(--${STATUS[planStatus(p)].color}))` }} />
                      <span>{STATUS[planStatus(p)].label}</span>
                      <span className="opacity-50">·</span>
                      <span>{meta}</span>
                      {isSample(p) && <span className="ml-0.5 rounded bg-brand-text/[.07] px-1.5 py-px text-[11px] font-medium text-brand-text-muted">Sample</span>}
                    </span>
                    {p.cohort && (() => {
                      const done = planStatus(p) === 'done';
                      const overdue = Boolean(!done && p.cohort.dueAt && Date.now() > p.cohort.dueAt);
                      const dueShort = p.cohort.dueAt
                        ? new Date(p.cohort.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                        : null;
                      return (
                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <Badge variant="outline" className="border-brand-gold/40 bg-brand-gold/10 font-semibold text-brand-gold-text">
                            Cohort: {p.cohort.name}
                          </Badge>
                          {dueShort && (
                            <Badge variant="secondary"
                              className={`font-medium ${ overdue ? 'bg-brand-bad/15 text-brand-bad' : done ? 'bg-brand-good/15 text-brand-good' : 'bg-brand-well text-brand-text-muted' }`}
                            >
                              {overdue ? `Overdue (${dueShort})` : `Due ${dueShort}`}
                            </Badge>
                          )}
                        </span>
                      );
                    })()}
                  </span>
                </button>
              </li>
            );
          })}
          {tab === 'all' && (
            <li>
              <button
                type="button"
                onClick={() => { topicField.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); topicField.current?.focus(); }}
                className="flex h-full min-h-[78px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-brand-border bg-brand-surface/40 p-4 text-sm font-medium text-brand-text-muted transition hover:border-brand-accent/50 hover:bg-brand-surface-light hover:text-brand-text"
              >
                <span className="text-lg leading-none">+</span>
                <span>Start a new course</span>
              </button>
            </li>
          )}
        </ul>
      </section>

      {/* Study activity heatmap & daily goal */}
      <StudyHeatmap />

      {/* Discover: the Forum's Plan of the week, when there is one */}
      {planOfTheWeek?.sharedPlanTitle && <section aria-label="Discover">
        <h2 className="text-lg font-semibold">Discover</h2>
        <div className="mt-4">
          <article className="card p-5"><h2 className={`flex items-center gap-2 ${label}`}><StarIcon className="h-4 w-4 text-brand-gold-text" />Plan of the week</h2><h3 className="mt-2 text-lg font-semibold">{planOfTheWeek.sharedPlanTitle}</h3><p className="mt-2 text-sm text-brand-text-muted">{planOfTheWeek.sharedPlanDescription}</p><p className="mt-3 flex items-center gap-2 text-sm text-brand-text-muted"><Avatar avatar={planOfTheWeek.userAvatar} className="h-5 w-5" />Shared by {planOfTheWeek.userName}</p><SharedCourseAction comment={planOfTheWeek} onCopy={onCopyCourse} onBuild={onCreatePlan} className="mt-4" /></article>
        </div>
      </section>}
    </div>
  );
});
