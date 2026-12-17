import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert } from 'lucide-react';
import * as db from '../services/db';
import { STRENGTH, STRENGTHS } from '../lib/memoryColors';
import { nextPath, paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { Bars } from './Bars';
import { LoadingSpinner } from './LoadingSpinner';
import { PageHeader } from './Page';
import { StudyHeatmap } from './StudyHeatmap';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';

const INTRO = 'How your learning is going, and what to do next.';
const SHOWN = 5; // modules under Needs work, and courses, before "Show all"

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
// Days arrive as 2026-12-17, already the learner's own: shown as they are, in no time zone.
const dayName = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const shortDay = (iso: string) => dayName(iso, { month: 'short', day: 'numeric' });

const ready = (o: db.LearningAnalytics['overview']) =>
  [o.dueQuestions && plural(o.dueQuestions, 'question'), o.dueFlashcards && plural(o.dueFlashcards, 'flashcard')].filter(Boolean).join(' and ');
const nextLabel = (c: db.CourseAnalytics) => (c.next?.kind === 'quiz' ? `Quiz: ${c.next.title}` : c.next?.title ?? '');
const whyWork = (w: db.NeedsWork) => (w.kind === 'practice'
  ? `${w.missed} of ${plural(w.questions, 'question')} to practice`
  : `${plural(w.lessons, 'lesson')} finished over 2 weeks ago, not in your reviews yet`);

const report = (d: db.LearningAnalytics): string => {
  const o = d.overview;
  return [
    '# Learning Performance Report',
    `Generated: ${new Date().toLocaleDateString()}`,
    '',
    '## Overview',
    `- **Reviews answered right:** ${o.reviewsRight === null ? 'No reviews yet' : `${o.reviewsRight}% of ${o.reviewsAnswered}`}`,
    `- **Quiz average:** ${o.quizAverage === null ? 'No quizzes yet' : `${o.quizAverage}% over ${o.quizzesTaken} ${o.quizzesTaken === 1 ? 'quiz' : 'quizzes'}`}`,
    `- **Days studied (last 30):** ${o.activeDays30d}`,
    `- **Lessons completed:** ${o.lessonsCompleted}`,
    `- **Modules passed:** ${o.modulesPassed} / ${o.totalModules}`,
    `- **Ready to review:** ${ready(o) || 'Nothing'}`,
    '',
    '## Courses',
    ...d.courses.map(c => `- **${shortTitle(c.title)}** — ${c.percent}% (${c.modules.filter(m => m.passed).length}/${c.modules.length} modules passed${c.quizAvg !== null ? `, quiz average ${c.quizAvg}%` : ''})${c.next ? `. Next: ${nextLabel(c)}` : ''}`),
    '',
    '## Needs work',
    ...(d.needsWork.length ? d.needsWork.map(w => `- **${w.moduleTitle}** (${shortTitle(w.planTitle)}) — ${whyWork(w)}`) : ['- Nothing right now.']),
  ].join('\n') + '\n';
};

const exportReport = (d: db.LearningAnalytics) => {
  const u = URL.createObjectURL(new Blob([report(d)], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = u;
  a.download = `learning-report-${new Date().toISOString().slice(0, 10)}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(u);
};

const Stat: React.FC<{ name: string; value: string; note: string }> = ({ name, value, note }) => (
  <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3.5">
    <dt className="text-xs text-brand-text-muted">{name}</dt>
    <dd className="mt-1">
      <span className="block text-2xl font-semibold tracking-tight text-brand-text">{value}</span>
      <span className="text-xs text-brand-text-muted">{note}</span>
    </dd>
  </div>
);

const Section: React.FC<{ title: string; intro?: string; aside?: React.ReactNode; className?: string; children: React.ReactNode }> = ({ title, intro, aside, className = '', children }) => (
  <section aria-label={title} className={`card p-5 ${className}`}>
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {intro && <p className="text-xs text-brand-text-muted">{intro}</p>}
      </div>
      {aside}
    </div>
    <div className="mt-4">{children}</div>
  </section>
);

const ShowAll: React.FC<{ total: number; open: boolean; onToggle: () => void }> = ({ total, open, onToggle }) => (total > SHOWN
  ? <Button variant="outline" className="mt-3 px-3 py-1.5 text-xs" aria-expanded={open} onClick={onToggle}>{open ? 'Show fewer' : `Show all ${total}`}</Button>
  : null);

const moduleState = (m: db.GraphModule) => (m.passed ? 'passed' : !m.open ? 'not open yet' : m.lessonsTotal ? `${m.lessonsDone} of ${m.lessonsTotal} lessons done` : 'no lessons yet');

// The Knowledge Map's dots: filled once every lesson is done, dashed until the module opens.
const ModuleDots: React.FC<{ modules: db.GraphModule[] }> = ({ modules }) => (
  <ol aria-label="Modules" className="flex flex-wrap gap-1.5">
    {modules.map((m, i) => {
      const done = m.passed || (m.lessonsTotal > 0 && m.lessonsDone === m.lessonsTotal);
      const label = `Module ${i + 1}, ${m.title}: ${moduleState(m)}${m.strength === 'unstarted' ? '' : `, ${STRENGTH[m.strength].label.toLowerCase()}`}`;
      return (
        <li key={m.id} aria-label={label} title={label}
          className={`grid h-5 w-5 place-items-center rounded-full border-2 text-[10px] font-semibold leading-none ${m.open ? '' : 'border-dashed'} ${done ? 'text-slate-950' : 'text-brand-text'}`}
          style={{ borderColor: STRENGTH[m.strength].fill, background: done ? STRENGTH[m.strength].fill : undefined }}>
          {i + 1}
        </li>
      );
    })}
  </ol>
);

export const AnalyticsView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [data, setData] = useState<db.LearningAnalytics | null>(null);
  const [error, setError] = useState('');
  const [allWork, setAllWork] = useState(false);
  const [allCourses, setAllCourses] = useState(false);

  useEffect(() => {
    db.getLearningAnalytics()
      .then(setData)
      .catch((e: any) => setError(e?.message || 'Could not load learning analytics.'));
  }, []);

  if (error || !data) {
    return (
      <div className="page">
        <PageHeader title="Learning Analytics" intro={INTRO} onBack={onBack} />
        {error ? <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert> : <LoadingSpinner />}
      </div>
    );
  }

  const { overview: o, weeks, upcoming, needsWork, courses, quizHistory } = data;
  const due = o.dueQuestions + o.dueFlashcards;
  const current = courses.find(c => c.next); // the one studied last that isn't finished
  const [before, latest] = weeks.slice(-2);
  const weekBars = (key: 'lessons' | 'quizzes') => weeks.map(w => ({ key: w.from, name: shortDay(w.from), full: `Week from ${shortDay(w.from)}`, value: w[key] }));
  const soon = upcoming.laterToday + upcoming.days.reduce((n, d) => n + d.due, 0);

  return (
    <div className="page space-y-4">
      <PageHeader title="Learning Analytics" intro={INTRO} onBack={onBack}>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" className="px-3.5 py-2 text-xs"><Link to={paths.planner}>Study Planner</Link></Button>
          <Button variant="outline" className="px-3.5 py-2 text-xs" onClick={() => exportReport(data)}>Export Report (.md)</Button>
        </div>
      </PageHeader>

      <section aria-label="Today" className="card divide-y divide-brand-border px-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4">
          <div className="min-w-0">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">Today</h2>
            <p className="mt-0.5 text-lg font-semibold">{due ? `${ready(o)} ready to review` : 'No reviews waiting'}</p>
          </div>
          {due > 0 && <Button asChild className="px-4 py-2 text-sm"><Link to={paths.review}>Start review</Link></Button>}
        </div>
        {current ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4">
            <div className="min-w-0 flex-1 basis-60">
              <p className="text-xs text-brand-text-muted">{current.lastStudied ? 'Next' : 'Start'} in {shortTitle(current.title)}</p>
              <p className="mt-0.5 font-medium">{nextLabel(current)}</p>
            </div>
            <Button asChild variant={due ? 'outline' : 'default'} className="px-4 py-2 text-sm"><Link to={nextPath(current)}>Continue</Link></Button>
          </div>
        ) : !courses.length && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4">
            <p className="text-sm text-brand-text-muted">Your results appear here once you start a course.</p>
            <Button asChild className="px-4 py-2 text-sm"><Link to={paths.start()}>Start a course</Link></Button>
          </div>
        )}
      </section>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat name="Reviews answered right" value={o.reviewsRight === null ? '—' : `${o.reviewsRight}%`} note={o.reviewsRight === null ? 'No reviews yet' : `of ${plural(o.reviewsAnswered, 'answer')}`} />
        <Stat name="Quiz average" value={o.quizAverage === null ? '—' : `${o.quizAverage}%`} note={o.quizAverage === null ? 'No quizzes yet' : `${o.quizzesTaken} taken, ${o.modulesPassed} passed`} />
        <Stat name="Days studied" value={String(o.activeDays30d)} note="of the last 30" />
        <Stat name="Lessons, last 7 days" value={String(latest.lessons)} note={`${before.lessons} the 7 days before`} />
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <StudyHeatmap days={84} />
        <Section title="Reviews coming up" intro="Questions and flashcards, on the day they come back.">
          {due + soon > 0 ? (
            <Bars label="Reviews coming up" height={150} items={[
              { key: 'now', name: 'Now', full: 'Ready now', value: upcoming.now },
              { key: 'later', name: 'Later', full: 'Later today', value: upcoming.laterToday },
              ...upcoming.days.map(d => ({ key: d.day, name: dayName(d.day, { weekday: 'short' }), full: dayName(d.day, { weekday: 'long', month: 'short', day: 'numeric' }), value: d.due })),
            ]} />
          ) : <p className="py-6 text-sm text-brand-text-muted">Nothing is due in the next 7 days. Finish a lesson or take a quiz and its questions come back here.</p>}
        </Section>
      </div>

      <Section title="Needs work" intro="Modules with questions you missed, and older lessons that aren’t in your reviews."
        aside={needsWork.some(w => w.kind === 'practice') && <Button asChild variant="outline" className="px-3 py-1.5 text-xs"><Link to={paths.weakSpots}>See the questions</Link></Button>}>
        {needsWork.length ? (
          <>
            <ul className="divide-y divide-brand-border">
              {(allWork ? needsWork : needsWork.slice(0, SHOWN)).map(w => (
                <li key={w.moduleId} data-needs-work={w.kind} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="text-sm font-medium">{w.moduleTitle}</p>
                    <p className="text-xs text-brand-text-muted">{shortTitle(w.planTitle)} · {whyWork(w)}</p>
                  </div>
                  <div className="flex gap-2">
                    {w.lessonId && w.kind !== 'reread' && <Button asChild variant="ghost" className="px-3 py-1.5 text-xs"><Link to={paths.lesson(w.planId, w.lessonId)} title={w.lessonTitle ?? undefined}>{w.kind === 'quiz' ? 'Read again' : 'Read the lesson'}</Link></Button>}
                    <Button asChild variant="outline" className="px-3 py-1.5 text-xs">
                      {w.kind === 'practice' ? <Link to={paths.practiceModule(w.moduleId)}>Practice</Link>
                        : w.kind === 'quiz' ? <Link to={paths.quiz(w.planId, w.moduleId)}>Take the quiz</Link>
                          : <Link to={w.lessonId ? paths.lesson(w.planId, w.lessonId) : paths.plan(w.planId)}>Read again</Link>}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <ShowAll total={needsWork.length} open={allWork} onToggle={() => setAllWork(v => !v)} />
          </>
        ) : <p className="text-sm text-brand-text-muted">{o.lessonsCompleted ? 'Nothing right now. Questions you miss will show up here.' : 'Questions you miss will show up here.'}</p>}
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Last 8 weeks" intro="Each bar is 7 days, named by its first day. The last one ends today.">
          <h3 className="mb-2 text-xs font-medium text-brand-text-muted">Lessons finished</h3>
          <Bars label="Lessons finished each week" items={weekBars('lessons')} />
          <h3 className="mb-2 mt-5 text-xs font-medium text-brand-text-muted">Quizzes taken</h3>
          <Bars label="Quizzes taken each week" height={40} items={weekBars('quizzes')} />
        </Section>
        <Section title="Recent quizzes" intro="Your best score on each.">
          {quizHistory.length ? (
            <ul className="divide-y divide-brand-border">
              {quizHistory.map(q => (
                <li key={q.moduleId} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                  <div className="min-w-0">
                    <Link to={paths.results(q.planId, q.moduleId)} className="text-sm font-medium hover:underline">{q.moduleTitle}</Link>
                    <p className="text-xs text-brand-text-muted">{shortTitle(q.planTitle)}</p>
                  </div>
                  <Badge variant="secondary" className="flex-shrink-0 tabular-nums">{q.score}% · {q.passed ? 'Passed' : 'Not passed'}</Badge>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-brand-text-muted">No quizzes yet. Each module ends with one.</p>}
        </Section>
      </div>

      {courses.length > 0 && (
        <Section title="Courses" intro="Most recently studied first. One dot per module, filled when its lessons are done." aside={
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-brand-text-muted">
            {STRENGTHS.map(s => <li key={s} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: STRENGTH[s].fill }} />{STRENGTH[s].label}</li>)}
          </ul>}>
          <ul className="divide-y divide-brand-border">
            {(allCourses ? courses : courses.slice(0, SHOWN)).map(c => (
              <li key={c.id} data-course={c.id} className="grid gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] lg:items-center">
                <div className="min-w-0">
                  <Link to={paths.plan(c.id)} className="text-sm font-medium hover:underline">{shortTitle(c.title)}</Link>
                  <div className="mt-1.5 flex items-center gap-3">
                    <Progress value={c.percent} aria-label={`${shortTitle(c.title)} progress`} className="h-1.5 flex-1" />
                    <span className="w-10 text-right text-xs font-semibold tabular-nums">{c.percent}%</span>
                  </div>
                  <p className="mt-1 text-xs text-brand-text-muted">{c.modules.filter(m => m.passed).length} of {plural(c.modules.length, 'module')} passed{c.quizAvg !== null && ` · quiz average ${c.quizAvg}%`}</p>
                </div>
                <div className="min-w-0">
                  <ModuleDots modules={c.modules} />
                  <p className="mt-2 text-xs text-brand-text-muted">{c.next ? `Next: ${nextLabel(c)}` : 'Finished'}</p>
                </div>
                <Button asChild variant="outline" className="justify-self-start px-3 py-1.5 text-xs lg:w-24 lg:justify-self-end">
                  <Link to={nextPath(c)} aria-label={`${c.next ? (c.lastStudied ? 'Continue' : 'Start') : 'Open'} ${shortTitle(c.title)}`}>{c.next ? (c.lastStudied ? 'Continue' : 'Start') : 'Open'}</Link>
                </Button>
              </li>
            ))}
          </ul>
          <ShowAll total={courses.length} open={allCourses} onToggle={() => setAllCourses(v => !v)} />
        </Section>
      )}
    </div>
  );
};
