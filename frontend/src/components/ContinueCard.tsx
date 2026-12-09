import React from 'react';
import { LearningPlan, Lesson, Module } from '../types';
import { isUnlocked, lessonsOf, nextLesson, planPercent, shortTitle } from '../lib/progress';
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
  const saved = savedLessonId ? plan.modules
    .filter((_, i) => isUnlocked(plan, i))
    .flatMap(m => m.lessons || [])
    .find(l => l.id === savedLessonId && !l.completed) : undefined;
  const next = saved ?? nextLesson(plan);
  const here = plan.modules.find(m => !m.quizPassed);
  const hereLessons = here?.lessons || [];
  const ready = Boolean(!saved && here && hereLessons.length && hereLessons.every(l => l.completed));
  const started = Boolean(saved) || lessonsOf(plan).some(l => l.completed);
  const percent = planPercent(plan);
  // Ready for the quiz: the next module may already have lessons written ahead, but the step is this module's quiz.
  // The current module's lessons aren't written yet: everything on the card is about that module.
  const writing = Boolean(!saved && here && hereLessons.length === 0);
  const module = ready || writing ? here : (next && plan.modules.find(m => m.lessons?.some(l => l.id === next.id))) || here;
  const where = [shortTitle(plan.title), module && `Module ${plan.modules.indexOf(module) + 1}`,
    ready ? 'Quiz' : !writing && next && module && `Lesson ${module.lessons.findIndex(l => l.id === next.id) + 1} of ${module.lessons.length}`].filter(Boolean).join(' · ');

  const action = writing && here ? { label: 'Write the lessons', run: () => onWriteLessons(here, plan) }
    : ready ? { label: 'Go to the quiz', run: () => (onStartQuiz ? onStartQuiz(here!, plan) : onOpenPlan(plan)) }
    : next ? { label: started ? 'Continue learning' : 'Start first lesson', run: () => onResume(next, plan) }
    : { label: 'Open the course', run: () => onOpenPlan(plan) };

  return (
    <section className="card flex flex-col gap-5 p-6 sm:p-7" aria-label="Current plan">
      <div className="min-w-0">
        <h2 className="text-sm text-brand-text-muted">{!here ? 'Course finished' : started ? 'Pick up where you left off' : 'Start here'}</h2>
        <p className="mt-1 truncate text-sm text-brand-text-muted">{where}</p>
        <p className="mt-3 text-2xl font-medium leading-tight tracking-tight">{ready ? `Quiz: ${here!.title}` : writing && here ? here.title : next?.title || here?.title || shortTitle(plan.title)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="flex min-w-[200px] flex-1 items-center gap-3">
          <Progress value={percent} className="h-1.5 flex-1" aria-label="Course progress" />
          <span className="text-sm tabular-nums text-brand-text-muted">{percent}%</span>
        </div>
        {/* On narrow phones the main button takes its own line above "View full plan" rather than spilling out. */}
        <div className="flex w-full flex-wrap-reverse items-center justify-end gap-2 sm:w-auto">
          <Button variant="ghost" className="whitespace-nowrap px-3 text-brand-text-muted hover:text-brand-text" onClick={() => onOpenPlan(plan)}>View full plan</Button>
          <Button className="min-w-[12rem] flex-1 whitespace-nowrap px-6 sm:flex-none" onClick={action.run}>{action.label}<ArrowRightIcon className="h-4 w-4" /></Button>
        </div>
      </div>
    </section>
  );
};
