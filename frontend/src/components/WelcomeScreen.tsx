import React, { useState, useEffect, useMemo, useRef } from 'react';
import { WeakSpotsCard } from './WeakSpotsCard';
import { StudyHeatmap } from './StudyHeatmap';
import { Link } from 'react-router-dom';
import { ScoreBars } from './Gauges';
import { Ring } from './Ring';
import { LoadingSpinner } from './LoadingSpinner';
import { ContinueCard } from './ContinueCard';
import { UpNext } from './UpNext';
import { StreakTag } from './Streak';
import { MicroSprintModal } from './MicroSprintModal';
import { ScormPlayerModal } from './ScormPlayerModal';
import { planPercent, planStatus, lessonsOf, quizAverage, shortTitle, STATUS, PlanStatus } from '../lib/progress';
import { AppUser, LearningPlan, Lesson, Module, FurtherReadingResource, ForumComment } from '../types';
import { getFurtherReading } from '../services/aiService';
import { TopicCard } from './TopicCard';
import { paths } from '../lib/paths';
import { isSample } from '../lib/sample';
import { NewspaperIcon } from './icons/NewspaperIcon';
import * as db from '../services/db';
import { StarIcon } from './icons/StarIcon';
import { Avatar } from './Avatar';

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
  notice?: React.ReactNode; // shown above everything, e.g. "Finish setting up" for an admin
}

// "Good morning, Alex" by the viewer's local hour: 5–11 morning, 12–17 afternoon, otherwise evening.
const greeting = (name: string, hour = new Date().getHours()) =>
  `Good ${hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'afternoon' : 'evening'}, ${name.trim().split(/\s+/)[0] || name}`;

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ user, review, learningPlans, onCreatePlan, onSelectPlan, onGenerateLessons, onResumeLesson, onStartQuiz, onImportCourse, notice }) => {
  const [topic, setTopic] = useState('');
  const [furtherReading, setFurtherReading] = useState<{ summary: string, resources: FurtherReadingResource[] } | null>(null);
  const [isLoadingReading, setIsLoadingReading] = useState(false);
  const [planOfTheWeek, setPlanOfTheWeek] = useState<ForumComment | null>(null);
  const [sprintOpen, setSprintOpen] = useState(false);
  const [scormPkgs, setScormPkgs] = useState<db.ScormPackageSummary[]>([]);
  const [activeScorm, setActiveScorm] = useState<db.ScormPackageSummary | null>(null);
  const topicField = useRef<HTMLInputElement>(null);

  const loadScorm = () => {
    db.getScormPackages().then(setScormPkgs).catch(() => {});
  };

  useEffect(() => {
    loadScorm();
    const onRefresh = () => loadScorm();
    window.addEventListener('lwa:features-changed', onRefresh);
    return () => window.removeEventListener('lwa:features-changed', onRefresh);
  }, [user.id]);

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

  // The course to continue: most recently opened course first, else one under way, else any with a lesson left, else newest.
  const lastActivity = useMemo<{ planId?: string; lessonId?: string }>(() => {
    try { return JSON.parse(localStorage.getItem('lwa:last-activity') || '{}'); } catch { return {}; }
  }, []);

  const focus = useMemo(() => {
    const unfinished = (p: LearningPlan) => lessonsOf(p).some(l => !l.completed);
    const recent = lastActivity.planId ? learningPlans.find(p => p.id === lastActivity.planId) : undefined;
    if (recent && unfinished(recent)) return recent;
    return learningPlans.find(p => planStatus(p) === 'active' && unfinished(p)) || recent || learningPlans.find(p => planStatus(p) === 'active')
      || learningPlans.find(unfinished) || learningPlans[learningPlans.length - 1];
  }, [learningPlans, lastActivity.planId]);

  // The exact lesson you are currently on (last opened in focus, or the next uncompleted lesson in focus).
  const currentLesson = useMemo(() => {
    if (!focus) return null;
    const all = lessonsOf(focus);
    if (lastActivity.planId === focus.id && lastActivity.lessonId) {
      const hit = all.find(l => l.id === lastActivity.lessonId);
      if (hit) return hit;
    }
    return all.find(l => !l.completed) || all[all.length - 1] || null;
  }, [focus, lastActivity.planId, lastActivity.lessonId]);

  // Web search costs money, so it runs only when asked for.
  const readingLabel = currentLesson ? currentLesson.title : focus ? shortTitle(focus.title) : '';
  const readingTopic = currentLesson && focus
    ? `${currentLesson.title} (${shortTitle(focus.title)})`
    : focus && isSample(focus) ? focus.title : focus?.topic;
  const latestTopic = useRef(readingTopic);
  latestTopic.current = readingTopic;
  useEffect(() => { setFurtherReading(null); setIsLoadingReading(false); }, [readingTopic]);
  const loadReading = async () => {
    if (!readingTopic || isLoadingReading) return;
    setIsLoadingReading(true);
    const data = await getFurtherReading(readingTopic, user.model);
    if (latestTopic.current !== readingTopic) return;
    setFurtherReading(data);
    setIsLoadingReading(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreatePlan(topic.trim());
  };

  const handleSuggestionClick = (suggestion: string) => {
    setTopic(suggestion);
    onCreatePlan(suggestion);
  };

  const [filter, setFilter] = useState<'all' | PlanStatus>('all');
  const counts = (['active', 'new', 'done'] as PlanStatus[]).map(k => ({ key: k, n: learningPlans.filter(p => planStatus(p) === k).length })).filter(c => c.n > 0);
  const tab = counts.some(c => c.key === filter) ? filter : 'all';
  const listed = learningPlans.filter(p => tab === 'all' || planStatus(p) === tab);
  const scores = learningPlans.flatMap(p => p.modules.filter(m => m.quizPassed && typeof m.quizScore === 'number').map(m => ({ label: m.title, score: m.quizScore as number }))).slice(-24);
  const pct = quizAverage(learningPlans);
  const allModules = learningPlans.flatMap(p => p.modules);
  const stats: [string, string | number][] = [
    ['Plans', learningPlans.length],
    ['Lessons finished', learningPlans.flatMap(lessonsOf).filter(l => l.completed).length],
    ['Modules passed', `${allModules.filter(m => m.quizPassed).length} of ${allModules.length}`],
    ...(pct === null ? [] : [['Quiz average', `${pct}%`] as [string, string]]),
  ];
  const label = 'text-sm text-brand-text-muted';

  const builder = (
    <div className="w-full lg:w-[420px]">
      <form onSubmit={handleSubmit} className="flex w-full items-center gap-2 rounded-lg border border-brand-text/20 bg-brand-surface p-1.5 pl-4 shadow-sm focus-within:border-brand-gold-text">
        <label htmlFor="topic" className="sr-only">What do you want to learn?</label>
        <input ref={topicField} id="topic" value={topic} maxLength={300} onChange={e => setTopic(e.target.value)} placeholder="What do you want to learn?" className="min-w-0 flex-1 bg-transparent placeholder:text-brand-text-muted focus:outline-none" style={{ outline: 'none' }} />
        <button type="submit" className="btn-primary flex-shrink-0">Set up course</button>
      </form>
      <div className="mt-1.5 flex justify-end px-1">
        <Link to={paths.start()} className="text-xs text-brand-text-muted transition hover:text-brand-text hover:underline">
          Or start from a PDF, notes, or URL →
        </Link>
      </div>
    </div>
  );

  const topicCard = <TopicCard userId={user.id} onBuild={onCreatePlan} />;

  const scormSection = scormPkgs.length > 0 ? (
    <section aria-label="SCORM courses">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold">SCORM courses</h2>
          <span className="rounded-full bg-brand-well px-2 py-0.5 text-[11px] font-medium text-brand-text-muted">
            {scormPkgs.length}
          </span>
        </div>
        <span className="text-xs text-brand-text-muted">Interactive SCORM 1.2 &amp; 2004 modules assigned by your admin</span>
      </div>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {scormPkgs.map(pkg => {
          const st = pkg.myStatus || 'not attempted';
          const isDone = st === 'passed' || st === 'completed';
          const isFail = st === 'failed';
          return (
            <li key={pkg.id}>
              <button
                type="button"
                onClick={() => setActiveScorm(pkg)}
                className="card flex h-full w-full items-center justify-between gap-3 p-4 text-left transition hover:bg-brand-surface-light"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="line-clamp-2 font-medium leading-snug text-brand-text">{pkg.title}</span>
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-brand-text-muted">
                    <span className="rounded bg-brand-well px-1.5 py-0.5 font-mono text-[10px]">
                      SCORM {pkg.version}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                        isDone
                          ? 'bg-brand-good/15 text-brand-good'
                          : isFail
                            ? 'bg-brand-bad/15 text-brand-bad'
                            : 'bg-brand-well text-brand-text-muted'
                      }`}
                    >
                      {st}
                    </span>
                    {pkg.myScore !== null && (
                      <span className="font-semibold text-brand-text">{Math.round(pkg.myScore)}%</span>
                    )}
                  </span>
                  {pkg.cohort && (() => {
                    const overdue = Boolean(!isDone && pkg.cohort.dueAt && Date.now() > pkg.cohort.dueAt);
                    const dueShort = pkg.cohort.dueAt
                      ? new Date(pkg.cohort.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                      : null;
                    return (
                      <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-full border border-brand-gold/40 bg-brand-gold/10 px-2 py-0.5 font-semibold text-brand-gold-text">
                          Cohort: {pkg.cohort.name}
                        </span>
                        {dueShort && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-medium ${
                              overdue
                                ? 'bg-brand-bad/15 text-brand-bad'
                                : isDone
                                  ? 'bg-brand-good/15 text-brand-good'
                                  : 'bg-brand-well text-brand-text-muted'
                            }`}
                          >
                            {overdue ? `Overdue (${dueShort})` : `Due ${dueShort}`}
                          </span>
                        )}
                      </span>
                    );
                  })()}
                </span>
                <span className="btn-quiet flex-shrink-0 px-3 py-1.5 text-xs">
                  {st === 'not attempted' ? '▶ Launch' : isDone ? '▶ Review' : '▶ Resume'}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  ) : null;

  const scormModal = activeScorm ? (
    <ScormPlayerModal
      pkg={activeScorm}
      onClose={() => {
        setActiveScorm(null);
        loadScorm();
      }}
    />
  ) : null;

  if (!focus) {
    return (
      <div className="page space-y-8">
        {scormModal}
        {notice && <div className="mx-auto max-w-5xl">{notice}</div>}
        <div className={`mx-auto grid max-w-5xl gap-5 lg:grid-cols-[1.6fr_1fr] ${notice ? 'pt-5' : 'pt-[6vh]'}`}>
          <section className="card p-8 sm:p-10">
            <h1 className="text-4xl font-semibold leading-tight tracking-tight">Welcome, {user.username || user.name}. What do you want to learn?</h1>
            <p className="mt-3 text-brand-text-muted">Name any subject and your course appears here as a route with lessons and quizzes.</p>
            <div className="mt-7">{builder}</div>
            <div className="mt-5 flex flex-wrap gap-2">{suggestions.map(x => <button key={x} onClick={() => handleSuggestionClick(x)} className="btn-quiet px-4 py-2">{x}</button>)}</div>
          </section>
          {topicCard}
        </div>
        {scormSection && <div className="mx-auto max-w-5xl">{scormSection}</div>}
      </div>
    );
  }

  const minutes = review ? Math.max(1, Math.ceil((Math.min(20, review.due) * 20) / 60)) : 0;
  return (
    <div className="page space-y-8">
      {notice}
      {sprintOpen && <MicroSprintModal plans={learningPlans} onClose={() => setSprintOpen(false)} />}
      {scormModal}
      <header className="flex flex-col gap-4 pt-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="min-w-0 text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]">{greeting(user.username || user.name)}</h1>
          <StreakTag />
          <button
            type="button"
            onClick={() => setSprintOpen(true)}
            className="pill border border-brand-gold/40 bg-brand-gold/10 px-3.5 py-1.5 font-medium text-brand-gold-text transition hover:bg-brand-gold/20"
          >
            ⚡ 5-Min Sprint
          </button>
        </div>
        {builder}
      </header>

      {/* What to do now */}
      <div className={`grid gap-4 ${review && review.total > 0 ? 'lg:grid-cols-[minmax(0,1fr)_300px]' : ''}`}>
        <div className="flex min-w-0 flex-col gap-4">
          <ContinueCard plan={focus} onResume={onResumeLesson} onWriteLessons={onGenerateLessons} onOpenPlan={onSelectPlan} onStartQuiz={onStartQuiz} />
          <UpNext plan={focus} onOpenLesson={onResumeLesson} onStartQuiz={onStartQuiz} onShowAll={onSelectPlan} />
        </div>
        {review && review.total > 0 && (
          <div className="flex flex-col gap-4">
          <section className="card flex flex-1 flex-col justify-between gap-4 p-6" aria-label="Review">
            <div>
              <h2 className={label}>Review</h2>
              <p className="mt-2 text-lg font-medium leading-snug">{review.due ? `${review.due} ${review.due === 1 ? 'question' : 'questions'} ready to review` : 'You are up to date on review'}</p>
              <p className={`mt-1 ${label}`}>{[review.due ? `About ${minutes} min` : `${review.total} in your review`, review.streak > 1 && `${review.streak} days in a row`].filter(Boolean).join(' · ')}</p>
            </div>
            {review.due > 0 && <Link to={paths.review} className="btn-quiet self-start">Start review</Link>}
          </section>
          <WeakSpotsCard labelClass={label} />
          </div>
        )}
      </div>

      {/* Study activity heatmap & daily goal */}
      <StudyHeatmap />

      {/* Your plans */}
      <section aria-label="Your plans">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Your plans</h2>
          <div className="flex items-center gap-2">
            {counts.length > 1 && <select aria-label="Filter plans" value={tab} onChange={e => setFilter(e.target.value as 'all' | PlanStatus)} className="rounded-lg border border-brand-border bg-brand-surface px-3 py-1.5 text-sm"><option value="all">All ({learningPlans.length})</option>{counts.map(c => <option key={c.key} value={c.key}>{STATUS[c.key].label} ({c.n})</option>)}</select>}
            {onImportCourse && (
              <label className="btn-quiet cursor-pointer px-3 py-1.5 text-sm">
                Import course
                <input type="file" accept=".json,application/json" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) onImportCourse(f); e.target.value = ''; }} />
              </label>
            )}
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map(([l, v]) => (
            <div key={l} className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
              <dt className="text-xs text-brand-text-muted">{l}</dt>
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
              <li key={p.id}>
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
                        <span className="flex-shrink-0 rounded-full bg-brand-accent/15 px-2 py-0.5 text-[10px] font-semibold text-brand-gold-text">
                          Current
                        </span>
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
                          <span className="rounded-full border border-brand-gold/40 bg-brand-gold/10 px-2 py-0.5 font-semibold text-brand-gold-text">
                            Cohort: {p.cohort.name}
                          </span>
                          {dueShort && (
                            <span
                              className={`rounded-full px-2 py-0.5 font-medium ${
                                overdue
                                  ? 'bg-brand-bad/15 text-brand-bad'
                                  : done
                                    ? 'bg-brand-good/15 text-brand-good'
                                    : 'bg-brand-well text-brand-text-muted'
                              }`}
                            >
                              {overdue ? `Overdue (${dueShort})` : `Due ${dueShort}`}
                            </span>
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

      {scormSection}

      {/* Discover */}
      <section aria-label="Discover">
        <h2 className="text-lg font-semibold">Discover</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {topicCard}
          <article className="card flex flex-col p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className={`flex items-center gap-2 ${label}`}><NewspaperIcon className="h-4 w-4 flex-shrink-0" />Further reading for your current lesson</h2>
                <p className="mt-1.5 text-lg font-semibold leading-snug">{readingLabel}</p>
                {currentLesson && <p className="mt-0.5 text-xs text-brand-text-muted">{shortTitle(focus.title)}</p>}
              </div>
              {!isLoadingReading && <button onClick={loadReading} className="btn-quiet flex-shrink-0 px-4 py-2">{furtherReading ? 'Refresh' : 'Find articles'}</button>}
            </div>
            {!isLoadingReading && !furtherReading && (
              <p className="mt-4 text-sm text-brand-text-muted">
                Pull fresh web articles and references specifically tailored to <strong>{readingLabel}</strong>.
              </p>
            )}
            {isLoadingReading && <div className="mt-4"><LoadingSpinner /></div>}
            {furtherReading && <p className="mt-2 text-sm text-brand-text-muted">{furtherReading.resources.length ? furtherReading.summary : 'Nothing found this time.'}</p>}
            {furtherReading && furtherReading.resources.length > 0 && <ul className="mt-4 grid grid-cols-1 gap-2">{furtherReading.resources.map(r => <li key={r.web.uri} className="min-w-0"><a href={r.web.uri} target="_blank" rel="noopener noreferrer" className="inset-card block h-full min-w-0 hover:bg-brand-text/10"><span className="line-clamp-2 break-words font-medium leading-snug">{r.web.title}</span><span className="mt-1 block truncate text-sm text-brand-text-muted">{r.web.uri.replace(/^https?:\/\//, '')}</span></a></li>)}</ul>}
          </article>
          {scores.length >= 3 && <article className="card p-5"><h2 className={label}>Best quiz score for each module</h2><div className="mt-6"><ScoreBars scores={scores} /></div></article>}
          {planOfTheWeek?.sharedPlanTitle && <article className="card p-5"><h2 className={`flex items-center gap-2 ${label}`}><StarIcon className="h-4 w-4 text-brand-gold-text" />Plan of the week</h2><h3 className="mt-2 text-lg font-semibold">{planOfTheWeek.sharedPlanTitle}</h3><p className="mt-2 text-sm text-brand-text-muted">{planOfTheWeek.sharedPlanDescription}</p><p className="mt-3 flex items-center gap-2 text-sm text-brand-text-muted"><Avatar avatar={planOfTheWeek.userAvatar} className="h-5 w-5" />Shared by {planOfTheWeek.userName}</p>{planOfTheWeek.sharedPlanTopic && <button onClick={() => onCreatePlan(planOfTheWeek.sharedPlanTopic!)} className="btn-quiet mt-4">Build this plan</button>}</article>}
        </div>
      </section>
    </div>
  );
};
