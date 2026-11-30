

import { StreakCard } from './Streak';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ScoreGauge, FillGauge, ScoreBars } from './Gauges';
import { Ring } from './Ring';
import { CheckIcon } from './icons/CheckIcon';
import { RouteMap } from './RouteMap';
import { LoadingSpinner } from './LoadingSpinner';
import { planPercent, planStatus, nextLesson, lessonsOf, quizAverage, shortTitle, STATUS, PlanStatus } from '../lib/progress';
import { AppUser, LearningPlan, Lesson, Module, TopicOfTheDay, FurtherReadingResource, ForumComment } from '../types';
import { getTopicOfTheDay, getFurtherReading } from '../services/aiService';
import { Link } from 'react-router-dom';
import { paths } from '../lib/paths';
import { ArrowRightIcon } from './icons/ArrowRightIcon';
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
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ user, review, learningPlans, onCreatePlan, onSelectPlan, onGenerateLessons, onResumeLesson }) => {
  const [topic, setTopic] = useState('');
  const [topicOfTheDay, setTopicOfTheDay] = useState<TopicOfTheDay | null>(null);
  const [furtherReading, setFurtherReading] = useState<{ summary: string, resources: FurtherReadingResource[] } | null>(null);
  const [isLoadingTopic, setIsLoadingTopic] = useState(false);
  const [isLoadingReading, setIsLoadingReading] = useState(false);
  const [planOfTheWeek, setPlanOfTheWeek] = useState<ForumComment | null>(null);
  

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

  const jumpBackInData = useMemo(() => {
    if (!learningPlans || learningPlans.length === 0) return null;

    let targetPlan: LearningPlan | undefined;
    let firstUncompletedLesson: Lesson | undefined;

    // Plans already under way come first.
    for (const plan of [...learningPlans].sort((a, b) => Number(planStatus(b) === 'active') - Number(planStatus(a) === 'active'))) {
        const allLessons = plan.modules.flatMap(m => m.lessons || []);
        if (allLessons.length === 0) {
            continue;
        }
        firstUncompletedLesson = allLessons.find(l => !l.completed);
        if (firstUncompletedLesson) {
            targetPlan = plan;
            break;
        }
    }

    if (!targetPlan || !firstUncompletedLesson) {
        return null;
    }

    return {
        plan: targetPlan,
        lesson: firstUncompletedLesson,
        title: targetPlan.title,
        nextLesson: firstUncompletedLesson.title,
    };
  }, [learningPlans]);

  // Web search costs money, so it runs only when asked for.
  const readingTopic = jumpBackInData?.plan.topic;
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
  const [focusId, setFocusId] = useState<string | null>(null);
  const focus = learningPlans.find(p => p.id === focusId) || learningPlans.find(p => planStatus(p) === 'active') || jumpBackInData?.plan || learningPlans[learningPlans.length - 1];
  const next = focus && nextLesson(focus);
  const here = focus ? focus.modules.find(m => !m.quizPassed) : undefined;
  const hereLessons = here?.lessons || [];
  const upcoming = focus && here ? focus.modules.slice(focus.modules.indexOf(here) + 1).slice(0, quizAverage([focus]) !== null || hereLessons.length > 4 ? 4 : 7) : [];
  const percent = focus ? planPercent(focus) : 0;
  const avg = focus ? quizAverage([focus]) : null;
  const ready = Boolean(here && hereLessons.length && hereLessons.every(l => l.completed));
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
    <form onSubmit={handleSubmit} className="flex w-full items-center gap-2 rounded-full border border-brand-border/60 bg-brand-surface p-1.5 pl-5 focus-within:border-brand-gold lg:w-[400px]">
      <label htmlFor="topic" className="sr-only">What do you want to learn?</label>
      <input id="topic" value={topic} maxLength={300} onChange={e => setTopic(e.target.value)} placeholder="What do you want to learn?" className="min-w-0 flex-1 bg-transparent placeholder:text-brand-text-muted focus:outline-none" style={{ outline: 'none' }} />
      <button type="submit" disabled={!topic.trim()} className={`${focus ? 'btn-quiet' : 'btn-primary'} flex-shrink-0`}>Build plan</button>
    </form>
  );

  const topicCard = (
    <article className="card flex flex-1 flex-col p-5">
      <h2 className={label}>Topic of the day</h2>
      {isLoadingTopic || !topicOfTheDay ? <div className="mt-4"><LoadingSpinner /></div> : <>
        <h3 className="mt-2 text-lg font-medium leading-snug">{topicOfTheDay.topic}</h3>
        <p className="mt-2 text-sm leading-relaxed text-brand-text-muted">{topicOfTheDay.funFact}</p>
        <button onClick={() => onCreatePlan(topicOfTheDay.topic)} className="btn-quiet mt-4 self-start">Build this plan</button>
      </>}
    </article>
  );

  if (!focus) {
    return (
      <div className="page">
        <div className="mx-auto grid max-w-5xl gap-5 pt-[6vh] lg:grid-cols-[1.6fr_1fr]">
          <section className="card p-8 sm:p-10">
            <h1 className="text-4xl font-medium leading-tight tracking-tight">Welcome, {user.name}. What do you want to learn?</h1>
            <p className="mt-3 text-brand-text-muted">Name any subject and your course appears here as a route with lessons and quizzes.</p>
            <div className="mt-7">{builder}</div>
            <div className="mt-5 flex flex-wrap gap-2">{suggestions.map(x => <button key={x} onClick={() => handleSuggestionClick(x)} className="btn-quiet px-4 py-2">{x}</button>)}</div>
          </section>
          {topicCard}
        </div>
      </div>
    );
  }

  return (
    <div className="page space-y-4">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <h1 className="text-3xl font-medium tracking-tight">Dashboard</h1>
          <dl className="flex flex-wrap gap-2">{stats.map(([l, v]) => <div key={l} className="pill px-3.5 py-1.5"><dt>{l}</dt><dd className="font-medium text-brand-text">{v}</dd></div>)}</dl>
        </div>
        {builder}
      </header>

      <StreakCard />

      {review && review.total > 0 && (
        <section className={`card flex flex-wrap items-center justify-between gap-4 px-5 py-4 ${review.due ? '!border-brand-gold/60' : ''}`} aria-label="Review">
          <div className="min-w-0"><h2 className="font-medium">{review.due ? `${review.due} ${review.due === 1 ? 'question' : 'questions'} ready to review` : 'You are up to date on review'}</h2><p className="text-sm text-brand-text-muted">{[review.due ? `About ${Math.max(1, Math.ceil((Math.min(20, review.due) * 20) / 60))} min` : `${review.total} in your review`, review.streak > 1 && `${review.streak} days in a row`].filter(Boolean).join(', ')}</p></div>
          {review.due > 0 && <Link to={paths.review} className="btn-quiet">Review now</Link>}
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[310px_minmax(0,1fr)] 2xl:grid-cols-[320px_minmax(0,1fr)_320px]">
        {/* Current plan */}
        <section className="card flex flex-col p-5" aria-label="Current plan">
          <p className="flex items-center gap-2 text-sm" style={{ color: `rgb(var(--${STATUS[planStatus(focus)].color}))` }}><span className="h-3.5 w-2.5 rounded-[80%_0_80%_0] bg-current" />{STATUS[planStatus(focus)].label}</p>
          <h2 className="mt-2 text-2xl font-medium leading-tight tracking-tight">{shortTitle(focus.title)}</h2>

          <div className="mt-5 flex justify-between text-sm"><span className="text-brand-text-muted">Course progress</span><span className="font-medium">{percent}%</span></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-brand-amber/20"><div className="striped h-full rounded-full bg-brand-amber transition-all" style={{ width: `${percent}%` }} /></div>

          {avg !== null && <div className="mt-5 grid grid-cols-2 gap-3"><div className="inset-card p-3"><p className={label}>Quiz average</p><ScoreGauge value={avg} /></div><div className="inset-card p-3"><p className={label}>Course</p><FillGauge percent={percent} caption="complete" /></div></div>}

          {here && (
            <div className="mt-6">
              <p className={label}>Module {focus.modules.indexOf(here) + 1}</p>
              <p className="mt-0.5 font-medium leading-snug">{here.title}</p>
              {hereLessons.length > 0 ? (
                <ol className="mt-3 space-y-1">{hereLessons.slice(0, avg === null ? 8 : 4).map(l => (
                  <li key={l.id} className={`flex items-start gap-3 rounded-xl px-2 py-1.5 text-sm ${l.id === next?.id ? 'bg-brand-text/[.07]' : ''}`}>
                    <span className={`mt-0.5 grid h-4 w-4 flex-shrink-0 place-items-center rounded-full border ${l.completed ? 'border-brand-gold text-brand-gold' : l.id === next?.id ? 'border-brand-gold' : 'border-brand-border'}`}>{l.completed && <CheckIcon className="h-3 w-3" />}</span>
                    <span className={l.id === next?.id ? '' : 'text-brand-text-muted'}>{l.title}</span>
                  </li>
                ))}</ol>
              ) : <p className="mt-2 text-sm leading-relaxed text-brand-text-muted">{here.description}</p>}
            </div>
          )}

          {upcoming.length > 0 && (
            <div className="mt-6 border-t border-brand-border/60 pt-5">
              <p className={label}>Coming up</p>
              <ol className="mt-2 space-y-2.5">{upcoming.map(m => <li key={m.id} className="flex gap-3 text-sm leading-snug"><span className="w-4 flex-shrink-0 text-right tabular-nums text-brand-text-muted">{focus.modules.indexOf(m) + 1}</span><span className="text-brand-text-muted">{m.title}</span></li>)}</ol>
            </div>
          )}

          <div className="mt-auto space-y-2 pt-6">
            {here && hereLessons.length === 0 ? <button onClick={() => onGenerateLessons(here, focus)} className="btn-primary w-full py-3.5">Write the lessons</button>
              : ready ? <button onClick={() => onSelectPlan(focus)} className="btn-primary w-full py-3.5">Go to the quiz</button>
              : next ? <button onClick={() => onResumeLesson(next, focus)} className="btn-primary w-full py-3.5">{lessonsOf(focus).some(l => l.completed) ? 'Continue learning' : 'Start first lesson'}<ArrowRightIcon className="h-4 w-4" /></button> : null}
            <button onClick={() => onSelectPlan(focus)} className="btn w-full text-brand-text-muted hover:text-brand-text">View full plan</button>
          </div>
        </section>

        <RouteMap plan={focus} onOpen={() => onSelectPlan(focus)} />

        {/* Side column */}
        <div className="grid min-w-0 gap-4 md:grid-cols-2 lg:col-span-2 2xl:col-span-1 2xl:flex 2xl:flex-col">
          <section className="card p-5" aria-label="Your plans">
            <div className="flex items-center justify-between gap-3"><h2 className={label}>Your plans</h2>
              {counts.length > 1 && <select aria-label="Filter plans" value={tab} onChange={e => setFilter(e.target.value as 'all' | PlanStatus)} className="rounded-full border border-brand-border bg-brand-surface px-3 py-1 text-sm"><option value="all">All ({learningPlans.length})</option>{counts.map(c => <option key={c.key} value={c.key}>{STATUS[c.key].label} ({c.n})</option>)}</select>}
            </div>
            <ul className="-mx-2 mt-3 max-h-[340px] space-y-1 overflow-y-auto">{listed.map(p => (
              <li key={p.id}><button onClick={() => (p.id === focus.id ? onSelectPlan(p) : setFocusId(p.id))} aria-current={p.id === focus.id ? 'true' : undefined} className={`flex w-full items-center gap-3 rounded-lg p-2.5 text-left transition ${p.id === focus.id ? 'bg-brand-text/[.07]' : 'hover:bg-brand-text/[.04]'}`}>
                <Ring percent={planPercent(p)} size={44} />
                <span className="min-w-0"><span className="line-clamp-2 font-medium leading-snug">{shortTitle(p.title)}</span><span className="mt-0.5 flex items-center gap-1.5 text-xs text-brand-text-muted"><span className="h-2.5 w-2 rounded-[80%_0_80%_0]" style={{ background: `rgb(var(--${STATUS[planStatus(p)].color}))` }} />{STATUS[planStatus(p)].label}</span></span>
              </button></li>
            ))}</ul>
          </section>
          {topicCard}
        </div>
      </div>

      {(scores.length >= 3 || planOfTheWeek?.sharedPlanTitle) && (
        <section className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))' }}>
        {scores.length >= 3 && <article className="card p-5"><h2 className={label}>Best quiz score for each module</h2><div className="mt-6"><ScoreBars scores={scores} /></div></article>}
        {planOfTheWeek?.sharedPlanTitle && <article className="card p-5"><h2 className={`flex items-center gap-2 ${label}`}><StarIcon className="h-4 w-4 text-brand-gold" />Plan of the week</h2><h3 className="mt-2 text-lg font-medium">{planOfTheWeek.sharedPlanTitle}</h3><p className="mt-2 text-sm text-brand-text-muted">{planOfTheWeek.sharedPlanDescription}</p><p className="mt-3 flex items-center gap-2 text-sm text-brand-text-muted"><Avatar avatar={planOfTheWeek.userAvatar} className="h-5 w-5" />Shared by {planOfTheWeek.userName}</p>{planOfTheWeek.sharedPlanTopic && <button onClick={() => onCreatePlan(planOfTheWeek.sharedPlanTopic!)} className="btn-quiet mt-4">Build this plan</button>}</article>}
        </section>
      )}
        {jumpBackInData && (
          <article className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3"><h2 className={`flex items-center gap-2 ${label}`}><NewspaperIcon className="h-4 w-4" />Further reading for {shortTitle(jumpBackInData.plan.title)}</h2>{!isLoadingReading && !furtherReading?.resources.length && <button onClick={loadReading} className="btn-quiet px-4 py-2">{furtherReading ? 'Try again' : 'Find articles'}</button>}</div>
            {isLoadingReading && <div className="mt-4"><LoadingSpinner /></div>}
            {furtherReading && <p className="mt-2 max-w-[110ch] text-sm text-brand-text-muted">{furtherReading.resources.length ? furtherReading.summary : 'Nothing found this time.'}</p>}
            {furtherReading && furtherReading.resources.length > 0 && <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">{furtherReading.resources.map(r => <li key={r.web.uri} className="min-w-0"><a href={r.web.uri} target="_blank" rel="noopener noreferrer" className="inset-card block h-full min-w-0 hover:bg-brand-text/10"><span className="line-clamp-2 break-words font-medium leading-snug">{r.web.title}</span><span className="mt-1 block truncate text-sm text-brand-text-muted">{r.web.uri.replace(/^https?:\/\//, '')}</span></a></li>)}</ul>}
          </article>
        )}
    </div>
  );
};
