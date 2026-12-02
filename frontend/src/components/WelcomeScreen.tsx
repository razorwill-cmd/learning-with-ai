import React, { useState, useEffect, useMemo, useRef } from 'react';
import { WeakSpotsCard } from './WeakSpotsCard';
import { Link } from 'react-router-dom';
import { ScoreBars } from './Gauges';
import { Ring } from './Ring';
import { LoadingSpinner } from './LoadingSpinner';
import { ContinueCard } from './ContinueCard';
import { UpNext } from './UpNext';
import { StreakTag } from './Streak';
import { planPercent, planStatus, lessonsOf, quizAverage, shortTitle, STATUS, PlanStatus } from '../lib/progress';
import { AppUser, LearningPlan, Lesson, Module, TopicOfTheDay, FurtherReadingResource, ForumComment } from '../types';
import { getTopicOfTheDay, getFurtherReading } from '../services/aiService';
import { paths } from '../lib/paths';
import { isSample } from '../lib/sample';
import { NewspaperIcon } from './icons/NewspaperIcon';
import { PlusIcon } from './icons/PlusIcon';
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
  notice?: React.ReactNode; // shown above everything, e.g. "Finish setting up" for an admin
}

// "Good morning, Alex" by the viewer's local hour: 5–11 morning, 12–17 afternoon, otherwise evening.
const greeting = (name: string, hour = new Date().getHours()) =>
  `Good ${hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'afternoon' : 'evening'}, ${name.trim().split(/\s+/)[0] || name}`;

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ user, review, learningPlans, onCreatePlan, onSelectPlan, onGenerateLessons, onResumeLesson, onStartQuiz, notice }) => {
  const [topic, setTopic] = useState('');
  const [topicOfTheDay, setTopicOfTheDay] = useState<TopicOfTheDay | null>(null);
  const [furtherReading, setFurtherReading] = useState<{ summary: string, resources: FurtherReadingResource[] } | null>(null);
  const [isLoadingTopic, setIsLoadingTopic] = useState(false);
  const [isLoadingReading, setIsLoadingReading] = useState(false);
  const [planOfTheWeek, setPlanOfTheWeek] = useState<ForumComment | null>(null);
  const topicField = useRef<HTMLInputElement>(null);

  const suggestions = useMemo(() => {
    const allTopics = [
      "The History of Ancient Rome", "Machine Learning Fundamentals", "The Art of Creative Writing",
      "Introduction to Astrophysics", "Basics of Personal Finance", "The Philosophy of Stoicism",
      "How to play the Guitar", "The Science of Cooking", "Beginner's Guide to Digital Photography"
    ];
    return [...allTopics].sort(() => 0.5 - Math.random()).slice(0, 3);
  }, []);

  useEffect(() => {
    const fetchTopic = async () => {
      setIsLoadingTopic(true);
      const topicData = await getTopicOfTheDay(user.model);
      setTopicOfTheDay(topicData);
      setIsLoadingTopic(false);
    };
    const fetchPlanOfWeek = async () => {
        try {
            const plan = await db.getPlanOfTheWeek();
            setPlanOfTheWeek(plan);
        } catch (error) {
            console.error("Failed to fetch plan of the week", error);
        }
    };
    fetchTopic();
    fetchPlanOfWeek();
    // Once per person: asking again when the model setting changes would cost another AI call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  // The course to continue: one under way first, else any with a lesson left, else the newest.
  const focus = useMemo(() => {
    const unfinished = (p: LearningPlan) => lessonsOf(p).some(l => !l.completed);
    return learningPlans.find(p => planStatus(p) === 'active' && unfinished(p)) || learningPlans.find(p => planStatus(p) === 'active')
      || learningPlans.find(unfinished) || learningPlans[learningPlans.length - 1];
  }, [learningPlans]);

  // Web search costs money, so it runs only when asked for.
  const readingTopic = focus && isSample(focus) ? focus.title : focus?.topic; // the sample's topic is only a marker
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
    if (topic.trim()) {
      onCreatePlan(topic.trim());
    }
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
    <form onSubmit={handleSubmit} className="flex w-full items-center gap-2 rounded-lg border border-brand-border bg-brand-well p-1.5 pl-4 focus-within:border-brand-gold-text lg:w-[400px]">
      <label htmlFor="topic" className="sr-only">What do you want to learn?</label>
      <input ref={topicField} id="topic" value={topic} maxLength={300} onChange={e => setTopic(e.target.value)} placeholder="What do you want to learn?" className="min-w-0 flex-1 bg-transparent placeholder:text-brand-text-muted focus:outline-none" style={{ outline: 'none' }} />
      <button type="submit" disabled={!topic.trim()} className={`${focus ? 'btn-quiet' : 'btn-primary'} flex-shrink-0`}>Build plan</button>
    </form>
  );

  const topicCard = (
    <article className="card flex flex-1 flex-col p-5">
      <h2 className={label}>Topic of the day</h2>
      {isLoadingTopic || !topicOfTheDay ? <div className="mt-4"><LoadingSpinner /></div> : <>
        <h3 className="mt-2 text-lg font-semibold leading-snug">{topicOfTheDay.topic}</h3>
        <p className="mt-2 text-sm leading-relaxed text-brand-text-muted">{topicOfTheDay.funFact}</p>
        <button onClick={() => onCreatePlan(topicOfTheDay.topic)} className="btn-quiet mt-4 self-start">Build this plan</button>
      </>}
    </article>
  );

  if (!focus) {
    return (
      <div className="page">
        {notice && <div className="mx-auto max-w-5xl">{notice}</div>}
        <div className={`mx-auto grid max-w-5xl gap-5 lg:grid-cols-[1.6fr_1fr] ${notice ? 'pt-5' : 'pt-[6vh]'}`}>
          <section className="card p-8 sm:p-10">
            <h1 className="text-4xl font-semibold leading-tight tracking-tight">Welcome, {user.name}. What do you want to learn?</h1>
            <p className="mt-3 text-brand-text-muted">Name any subject and your course appears here as a route with lessons and quizzes.</p>
            <div className="mt-7">{builder}</div>
            <div className="mt-5 flex flex-wrap gap-2">{suggestions.map(x => <button key={x} onClick={() => handleSuggestionClick(x)} className="btn-quiet px-4 py-2">{x}</button>)}</div>
          </section>
          {topicCard}
        </div>
      </div>
    );
  }

  const minutes = review ? Math.max(1, Math.ceil((Math.min(20, review.due) * 20) / 60)) : 0;
  return (
    <div className="page space-y-8">
      {notice}
      <header className="flex flex-col gap-4 pt-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="min-w-0 text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]">{greeting(user.name)}</h1>
          <StreakTag />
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
          <div className="flex flex-col gap-4 lg:self-start">
          <section className="card flex flex-col justify-between gap-4 p-6" aria-label="Review">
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

      {/* Your plans */}
      <section aria-label="Your plans">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Your plans</h2>
          <div className="flex items-center gap-2">
            {counts.length > 1 && <select aria-label="Filter plans" value={tab} onChange={e => setFilter(e.target.value as 'all' | PlanStatus)} className="rounded-lg border border-brand-border bg-brand-surface px-3 py-1.5 text-sm"><option value="all">All ({learningPlans.length})</option>{counts.map(c => <option key={c.key} value={c.key}>{STATUS[c.key].label} ({c.n})</option>)}</select>}
            <button onClick={() => topicField.current?.focus()} className="btn-quiet px-3 py-1.5"><PlusIcon className="h-4 w-4" />New</button>
          </div>
        </div>
        <dl className={`mt-1 flex flex-wrap gap-x-4 ${label}`}>{stats.map(([l, v]) => <div key={l} className="flex gap-1.5"><dt>{l}</dt><dd className="font-medium text-brand-text">{v}</dd></div>)}</dl>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{listed.map(p => (
          <li key={p.id}><button onClick={() => onSelectPlan(p)} aria-current={p.id === focus.id ? 'true' : undefined} className={`card flex h-full w-full items-center gap-3 p-4 text-left transition hover:bg-brand-surface-light ${p.id === focus.id ? '!border-brand-text/30' : ''}`}>
            <Ring percent={planPercent(p)} size={44} />
            <span className="min-w-0"><span className="line-clamp-2 font-medium leading-snug">{shortTitle(p.title)}</span><span className="mt-0.5 flex items-center gap-1.5 text-xs text-brand-text-muted"><span className="h-2.5 w-2 rounded-[80%_0_80%_0]" style={{ background: `rgb(var(--${STATUS[planStatus(p)].color}))` }} />{STATUS[planStatus(p)].label}{isSample(p) && <span className="ml-1 rounded bg-brand-text/[.07] px-1.5 py-px text-xs font-medium text-brand-text-muted">Sample</span>}</span></span>
          </button></li>
        ))}</ul>
      </section>

      {/* Discover */}
      <section aria-label="Discover">
        <h2 className="text-lg font-semibold">Discover</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {topicCard}
          <article className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3"><h2 className={`flex items-center gap-2 ${label}`}><NewspaperIcon className="h-4 w-4" />Further reading for {shortTitle(focus.title)}</h2>{!isLoadingReading && !furtherReading?.resources.length && <button onClick={loadReading} className="btn-quiet px-4 py-2">{furtherReading ? 'Try again' : 'Find articles'}</button>}</div>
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
