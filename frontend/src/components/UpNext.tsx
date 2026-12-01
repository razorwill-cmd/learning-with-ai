import React from 'react';
import { LearningPlan, Lesson, Module } from '../types';
import { LESSON_MINUTES, lessonLock, upNext } from '../lib/progress';
import { CheckIcon } from './icons/CheckIcon';

interface UpNextProps {
  plan: LearningPlan;
  onOpenLesson: (lesson: Lesson, plan: LearningPlan) => void;
  onStartQuiz: (module: Module, plan: LearningPlan) => void; // opens the quiz, writing it first if needed
  onShowAll: (plan: LearningPlan) => void;
}

const Mark: React.FC<{ done: boolean; now: boolean }> = ({ done, now }) =>
  done ? <span className="grid h-5 w-5 flex-shrink-0 place-items-center rounded-full border-2 border-brand-good text-brand-good" aria-hidden="true"><CheckIcon className="h-3 w-3" /></span>
    : now ? <span className="grid h-5 w-5 flex-shrink-0 place-items-center rounded-full border-2 border-brand-gold-text" aria-hidden="true"><span className="h-2 w-2 rounded-full bg-brand-gold-text" /></span>
    : <span className="h-5 w-5 flex-shrink-0 rounded-full border-2 border-brand-border" aria-hidden="true" />;

// Dashboard: the step before the current one, the current one, and what follows. A lesson opens with a click
// whenever the course page would open it (the same lock rules); the current step always does.
export const UpNext: React.FC<UpNextProps> = ({ plan, onOpenLesson, onStartQuiz, onShowAll }) => {
  const list = upNext(plan);
  if (!list) return null;
  const length = plan.preferences ? `${LESSON_MINUTES[plan.preferences.minutes]} min` : '';
  return (
    <section className="card overflow-hidden" aria-label="Up next">
      <div className="flex items-center justify-between gap-3 px-5 py-3.5">
        <h2 className="font-semibold">Up next</h2>
        <button type="button" onClick={() => onShowAll(plan)} className="text-sm font-medium text-brand-gold-text hover:underline">Show all</button>
      </div>
      <ol className="divide-y divide-brand-border border-t border-brand-border">
        {list.steps.map((s, i) => {
          const now = i === list.current;
          const title = s.kind === 'quiz' ? `Quiz: ${s.module.title}` : s.lesson!.title;
          const side = s.done ? (s.kind === 'quiz' ? 'Passed' : 'Done')
            : s.kind === 'quiz' ? (s.module.quiz?.length ? `${s.module.quiz.length} questions` : '') : length;
          const mi = plan.modules.indexOf(s.module), li = s.lesson ? s.module.lessons.indexOf(s.lesson) : -1;
          const open = now ? () => (s.kind === 'quiz' ? onStartQuiz(s.module, plan) : onOpenLesson(s.lesson!, plan))
            : s.lesson && !lessonLock(plan, mi, li) ? () => onOpenLesson(s.lesson!, plan) : null;
          const row = <>
            <Mark done={s.done} now={now} />
            <span className={`min-w-0 flex-1 truncate ${now ? 'font-medium' : ''} ${!open && !s.done ? 'text-brand-text-muted' : ''}`}>{title}</span>
            {side && <span className="flex-shrink-0 text-sm text-brand-text-muted">{side}</span>}
          </>;
          return (
            <li key={s.lesson?.id || `quiz-${s.module.id}`}>
              {open ? <button type="button" onClick={open} aria-current={now ? 'step' : undefined} className="flex w-full items-center gap-3 px-5 py-3 text-left transition hover:bg-brand-surface-light focus-visible:outline-offset-[-2px]">{row}</button>
                : <div className="flex items-center gap-3 px-5 py-3">{row}</div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
};
