import React from 'react';
import { LearningPlan, Lesson, Module } from '../types';
import { nextStep } from '../lib/dashboard';
import { lessonsOf, planPercent, shortTitle } from '../lib/progress';
import { ArrowRightIcon } from './icons/ArrowRightIcon';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';

interface ContinueCardProps {
  plan: LearningPlan;
  savedLessonId?: string;
  onResume: (lesson: Lesson, plan: LearningPlan) => void;
  onWriteLessons: (module: Module, plan: LearningPlan) => void;
  onOpenPlan: (plan: LearningPlan) => void;
  onStartQuiz?: (module: Module, plan: LearningPlan) => void; // opens the quiz, writing it first if needed
}

// Dashboard: the one next step in a course — start or continue a lesson, write the module's lessons, or take its quiz.
export const ContinueCard: React.FC<ContinueCardProps> = ({ plan, savedLessonId, onResume, onWriteLessons, onOpenPlan, onStartQuiz }) => {
  const { module: here, lesson: next, quiz: ready } = nextStep(plan, savedLessonId);
  const started = Boolean(next && next.id === savedLessonId) || plan.modules.some(m => m.quizPassed) || lessonsOf(plan).some(l => l.completed);
  const percent = planPercent(plan);
  const writing = Boolean(here && !ready && !next);
  const where = [shortTitle(plan.title), here && `Module ${plan.modules.indexOf(here) + 1}`,
    ready ? 'Quiz' : next && here && `Lesson ${here.lessons.findIndex(l => l.id === next.id) + 1} of ${here.lessons.length}`].filter(Boolean).join(' · ');

  const action = writing && here ? { label: 'Write the lessons', run: () => onWriteLessons(here, plan) }
    : ready ? { label: 'Go to the quiz', run: () => (onStartQuiz ? onStartQuiz(here!, plan) : onOpenPlan(plan)) }
    : next ? { label: started ? 'Continue learning' : 'Start first lesson', run: () => onResume(next, plan) }
    : { label: 'Open the course', run: () => onOpenPlan(plan) };

  return (
    <section className="card dash-hero flex flex-1 flex-col justify-center gap-5 p-6 sm:p-7" aria-label="Current plan">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-brand-gold-text">{!here ? 'Course finished' : started ? 'Pick up where you left off' : 'Start here'}</h2>
          <p className="mt-1 line-clamp-3 text-sm text-brand-text-muted">{where}</p>
          <p className="mt-3 text-2xl font-medium leading-tight tracking-tight">{ready ? `Quiz: ${here!.title}` : writing && here ? here.title : next?.title || here?.title || shortTitle(plan.title)}</p>
        </div>
        <GlassSteps />
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="flex min-w-[min(100%,12rem)] flex-1 items-center gap-3">
          <Progress value={percent} className="h-1.5 flex-1" aria-label="Course progress" />
          <span className="text-sm tabular-nums text-brand-text-muted">{percent}%</span>
        </div>
        {/* On narrow phones the main button takes its own line above "View full plan" rather than spilling out. */}
        <div className="dash-actions flex w-full flex-wrap-reverse items-center justify-end gap-2">
          <Button variant="ghost" className="whitespace-nowrap px-3 text-brand-text-muted hover:text-brand-text" onClick={() => onOpenPlan(plan)}>View full plan</Button>
          <Button className="min-w-0 flex-1 whitespace-nowrap px-4" onClick={action.run}>{action.label}<ArrowRightIcon className="h-4 w-4" /></Button>
        </div>
      </div>
    </section>
  );
};

// A faceted version of the stair mark. All tinted faces take the current accent.
export function GlassSteps() {
  const id = React.useId().replace(/:/g, '');
  return <svg className="dash-glass" viewBox="0 0 244 166" aria-hidden="true">
    <defs>
      <linearGradient id={id + 'face'} x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="currentColor" stopOpacity=".96" /><stop offset=".45" stopColor="currentColor" stopOpacity=".32" />
        <stop offset="1" stopColor="currentColor" stopOpacity=".88" />
      </linearGradient>
      <linearGradient id={id + 'rim'} x2="0" y2="1">
        <stop stopColor="white" /><stop offset="1" stopColor="currentColor" />
      </linearGradient>
      <radialGradient id={id + 'glow'}>
        <stop stopColor="currentColor" stopOpacity=".4" /><stop offset="1" stopColor="currentColor" stopOpacity="0" />
      </radialGradient>
    </defs>
    <ellipse cx="121" cy="120" rx="116" ry="43" fill={'url(#' + id + 'glow)'} />
    <g fill="none" stroke="currentColor" strokeOpacity=".45" transform="rotate(-18 122 82)">
      <ellipse cx="122" cy="82" rx="120" ry="40" strokeDasharray="3 5" />
      <ellipse cx="122" cy="82" rx="111" ry="34" />
      <circle cx="13" cy="89" r="3" fill="currentColor" /><circle cx="215" cy="63" r="4" fill="currentColor" />
    </g>
    {[2, 1, 0].map(i => <g key={i} transform={'translate(' + (53 + i * 65) + ' ' + (111 - i * 39) + ')'}>
      <path d="M-47 0 0 22 47 0V17L0 40-47 17Z" fill="currentColor" opacity=".7" />
      <path d="M0 22 47 0V17L0 40Z" fill="black" opacity=".18" />
      <path d="M-47 0 0-22 47 0 0 22Z" fill={'url(#' + id + 'face)'} stroke={'url(#' + id + 'rim)'} strokeWidth="1.6" />
      <path d="M-47 0V17L0 40 47 17V0M0 22V40" fill="none" stroke={'url(#' + id + 'rim)'} strokeWidth="1.4" />
      <path d="M-13 0 -4 6 14-6" stroke="white" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </g>)}
    <path d="M65 34l3 10 10 3-10 3-3 10-3-10-10-3 10-3zM215 87l2 7 7 2-7 2-2 7-2-7-7-2 7-2z" fill="currentColor" />
  </svg>;
}
