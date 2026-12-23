import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, CircleCheck, CirclePlay, ClipboardCheck, FolderKanban, Headphones, LockKeyhole, MapPin, BookOpen } from 'lucide-react';
import type { LearningPlan, Lesson, Module } from '../types';
import { isUnlocked, lessonLock, lessonsOf, quizAverage, quizReady } from '../lib/progress';
import { paths } from '../lib/paths';
import { scrollBehavior } from '../lib/motion';
import { Button } from './ui/button';
import { Progress } from './ui/progress';

interface Props {
  plan: LearningPlan;
  current: number;
  query: string;
  remaining: boolean;
  focus: { id: string; at: number } | null;
  onStartLesson: (lesson: Lesson) => void;
  onStartModuleQuiz: (module: Module) => void;
  onGenerateLessons: (module: Module) => void;
  onOpenAudio: (module: Module) => void;
  clear: () => void;
}

const matches = (item: Module | Lesson, query: string) =>
  [item.title, item.description].some(text => text?.toLowerCase().includes(query));

export function CourseOutline(props: Props) {
  const { plan, remaining, clear } = props;
  const query = props.query.trim().toLowerCase();
  const steps = plan.modules.map((module, index) => {
    if (remaining && module.quizPassed) return null;
    const showAll = !query || matches(module, query);
    // Keep the original indices. A search result may still depend on a hidden lesson.
    const indices = (module.lessons || []).flatMap((lesson, i) =>
      (!remaining || !lesson.completed) && (showAll || matches(lesson, query)) ? [i] : []);
    if (!showAll && (!indices.length || !isUnlocked(plan, index))) return null;
    return <ModuleStep key={module.id} {...props} query={query} index={index} indices={indices} />;
  }).filter(Boolean);

  if (!steps.length) return <div className="card p-8 text-center" role="status">
    <p className="font-semibold">{!plan.modules.length ? 'No modules yet' : query ? 'No matching modules or lessons' : 'All modules passed'}</p>
    {(query || remaining) && <Button variant="outline" className="mt-3" onClick={clear}>Show full outline</Button>}
  </div>;
  return <>
    {(query || remaining) && <div className="mb-3 flex items-center justify-between gap-2 text-sm text-brand-text-muted">
      <span role="status">Showing {steps.length} of {plan.modules.length} modules</span>
      <Button size="sm" variant="ghost" onClick={clear}>Show full outline</Button>
    </div>}
    <ol className="space-y-3" aria-label="Course modules">{steps}</ol>
  </>;
}

function ModuleStep({ plan, index, current, focus, query, indices, remaining, onStartLesson, onGenerateLessons,
  onStartModuleQuiz, onOpenAudio }: Props & { index: number; indices: number[] }) {
  const module = plan.modules[index];
  const unlocked = isUnlocked(plan, index);
  const active = index === current;
  const lessons = module.lessons || [];
  const done = lessons.filter(l => l.completed).length;
  const ready = quizReady(module);
  const next = active ? lessons.findIndex(l => !l.completed) : -1;
  const [expanded, setExpanded] = useState(active);
  const [closedQuery, setClosedQuery] = useState('');
  const open = unlocked && (query ? closedQuery !== query : expanded);
  const target = focus?.id === module.id ? focus.at : 0;
  const row = useRef<HTMLLIElement>(null);
  const heading = useRef<HTMLButtonElement>(null);
  const panel = useId();

  useEffect(() => {
    if (!target) return;
    if (unlocked) setExpanded(true);
    row.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    heading.current?.focus({ preventScroll: true });
  }, [target, unlocked]);

  const status = !unlocked ? 'Locked' : module.quizPassed ? 'Passed' : ready ? 'Quiz ready' : done ? 'In progress' : active ? 'Up next' : 'Available';
  const score = typeof module.quizScore === 'number' ? module.quizScore + '%' : null;
  return (
    <li ref={row} className="card course-module scroll-mt-4" data-current={active} data-passed={!!module.quizPassed}>
      <button ref={heading} type="button" className="course-module-heading" aria-disabled={!unlocked}
        aria-expanded={unlocked ? open : undefined} aria-controls={open ? panel : undefined}
        onClick={() => {
          if (!unlocked) return;
          if (query) setClosedQuery(open ? query : '');
          else setExpanded(!open);
        }}>
        <span className="course-number" aria-hidden="true">
          {!unlocked ? <LockKeyhole /> : module.quizPassed ? <Check /> : String(index + 1).padStart(2, '0')}
        </span>
        <span className="min-w-0 flex-1">
          <span className="mb-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-brand-text-muted">
            <span className="course-kicker">Module {index + 1}</span>
            <span className="course-state">{status}</span>
            {module.quizPassed && score && <span>Quiz {score}</span>}
            {unlocked && lessons.length > 0 && <span>{done} of {lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'} done</span>}
          </span>
          <span className="block text-base font-semibold leading-snug sm:text-xl">{module.title}</span>
          {module.description && <span className={'mt-1 text-sm leading-relaxed text-brand-text-muted ' + (open ? 'block' : 'line-clamp-2')}>{module.description}</span>}
          {!unlocked && <span className="mt-1.5 block text-xs text-brand-text-muted">Opens when you pass Module {index}&apos;s quiz</span>}
        </span>
        {unlocked && <ChevronDown className={'mt-1 size-5 shrink-0 text-brand-text-muted transition-transform ' + (open ? 'rotate-180' : '')} />}
      </button>
      {open && <div id={panel} className="border-t border-brand-border">
        {!lessons.length ? (
          <div className="course-footer">
            <p className="text-sm text-brand-text-muted">{ready
              ? module.quizPassed ? 'You can retake this assessment to improve your score.' : `Module quiz · ${module.quiz?.length ?? module.quizCount} questions · 70% to pass`
              : 'The lessons for this module have not been written yet.'}</p>
            {ready ? <Button variant="outline" onClick={() => onStartModuleQuiz(module)}>{module.quizPassed ? 'Retake quiz' : 'Take the quiz'}</Button>
              : <Button variant="outline" onClick={() => onGenerateLessons(module)}>Write the lessons</Button>}
          </div>
        ) : <>
          {indices.length > 0 && <ol className="divide-y divide-brand-border" aria-label={`Lessons in module ${index + 1}`}>
            {indices.map(i => {
              const lesson = lessons[i];
              const lock = lessonLock(plan, index, i);
              const Icon = lesson.completed ? CircleCheck : lock ? LockKeyhole : CirclePlay;
              return <li key={lesson.id}>
                <button disabled={!!lock} onClick={() => onStartLesson(lesson)} className="course-lesson" aria-current={i === next ? 'step' : undefined}>
                  <Icon className={'size-5 shrink-0 ' + (lesson.completed ? 'text-brand-good' : lock ? 'text-brand-text-muted' : 'text-brand-gold-text')} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold">{lesson.title}</span>
                      {i === next && <span className="course-state">Next lesson</span>}
                    </span>
                    {lesson.description && <span className="mt-1 block text-sm leading-relaxed text-brand-text-muted">{lesson.description}</span>}
                    {lock && <span className="mt-1 block text-xs text-brand-text-muted">{lock}</span>}
                  </span>
                  {!lock && <span className="flex items-center gap-1 text-sm font-semibold text-brand-gold-text">
                    <span className="course-lesson-action">{lesson.completed ? 'Review' : 'Start'}</span><ArrowRight className="size-4" />
                  </span>}
                </button>
              </li>;
            })}
          </ol>}
          <div className="course-footer">
            <div className="min-w-0 flex-1 text-xs text-brand-text-muted">
              {module.quizPassed ? 'Module complete' : ready ? 'All lessons done. Pass the quiz with 70% or higher.' :
                remaining && !indices.length ? 'No remaining lessons match.' : `${lessons.length - done} lesson${lessons.length - done === 1 ? '' : 's'} left before the quiz`}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => onOpenAudio(module)}><Headphones />Podcast</Button>
              <Button size="sm" variant="outline" asChild><Link to={paths.project(plan.id, module.id)}><FolderKanban />Project</Link></Button>
              <Button size="sm" variant="outline" disabled={!ready} onClick={() => onStartModuleQuiz(module)}><ClipboardCheck />{module.quizPassed ? 'Practice quiz' : 'Take the quiz'}</Button>
            </div>
          </div>
        </>}
      </div>}
    </li>
  );
}

export function CourseProgress({ plan, percent, current, jump }: { plan: LearningPlan; percent: number; current: number; jump: (index: number) => void }) {
  const avg = quizAverage([plan]);
  const passed = plan.modules.filter(m => m.quizPassed).length;
  const [show, setShow] = useState(false);
  return (
    <aside className="course-progress card" aria-label="Progress" data-expanded={show}>
      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Course progress</h2>
          <span className="ml-auto text-xl font-semibold tabular-nums text-brand-gold-text">{percent}%</span>
          <Button className="course-progress-toggle" variant="outline" size="sm" aria-expanded={show}
            onClick={() => setShow(!show)}>Modules <ChevronDown className={show ? 'rotate-180' : ''} /></Button>
        </div>
        <Progress value={percent} className="mt-3 h-2" aria-label="Course progress" />
        <dl className="mt-4 grid grid-cols-3 gap-1 text-xs text-brand-text-muted">
          {[[`${passed} of ${plan.modules.length}`, 'Modules passed'], [lessonsOf(plan).filter(l => l.completed).length, 'Lessons finished'],
            [avg === null ? '—' : avg + '%', 'Quiz average']].map(([value,label]) =>
            <div key={label} className="flex flex-col-reverse justify-end gap-1"><dt>{label}</dt><dd className="text-base font-semibold tabular-nums text-brand-text">{value}</dd></div>)}
        </dl>
      </div>
      <div className="course-jump border-t border-brand-border">
        {plan.modules.length > 0 && <nav className="p-3" aria-label="Jump to module">
          <h3 className="course-kicker mb-2 flex items-center gap-2 px-2 pt-1 text-brand-text-muted"><MapPin className="size-4" />Jump to module</h3>
          {plan.modules.map((m,i) => {
            const Icon = m.quizPassed ? CircleCheck : isUnlocked(plan,i) ? BookOpen : LockKeyhole;
            return <button key={m.id} type="button" title={m.title} aria-current={current === i ? 'step' : undefined}
              onClick={() => { setShow(false); jump(i); }}>
              <span className="text-xs tabular-nums">{String(i+1).padStart(2,'0')}</span>
              <span className="min-w-0 flex-1 line-clamp-2">{m.title}</span>
              <Icon className={'size-4 shrink-0 ' + (m.quizPassed ? 'text-brand-good' : '')} aria-label={m.quizPassed ? 'Passed' : isUnlocked(plan,i) ? 'Available' : 'Locked'} />
            </button>;
          })}
        </nav>}
        {(plan.preferences?.goal || plan.material) && <div className="space-y-2 border-t border-brand-border p-4 text-sm text-brand-text-muted">
          {plan.preferences?.goal && <p><strong>Goal</strong> · {plan.preferences.goal}</p>}
          {plan.material && <p><strong>Source</strong> · {plan.material}</p>}
        </div>}
      </div>
    </aside>
  );
}
