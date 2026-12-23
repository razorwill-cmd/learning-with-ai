import { useId, useState } from 'react';
import { BookOpen, Check, ChevronDown, CircleCheck, Layers, Plus } from 'lucide-react';
import { addFlashcard } from '../services/db';
import type { Lesson } from '../types';
import { notify } from './Toast';

// The two pages share a spine and catch the current theme's accent along their edges.
function GlassBook() {
  const id = useId();
  const page = 'M150 55Q112 23 48 30L39 111Q100 103 150 137Z';
  return (
    <svg viewBox="0 0 300 170" fill="none" className="lesson-art" aria-hidden="true" data-html2canvas-ignore>
      <defs>
        <linearGradient id={id + 'glass'} x1="0" y1=".1" x2="1" y2=".45">
          <stop stopColor="currentColor" stopOpacity=".65" />
          <stop offset=".16" stopColor="currentColor" stopOpacity=".2" />
          <stop offset=".7" stopColor="currentColor" stopOpacity=".08" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".54" />
        </linearGradient>
        <radialGradient id={id + 'glow'}>
          <stop stopColor="currentColor" stopOpacity=".32" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="150" cy="99" rx="149" ry="71" fill={'url(#' + id + 'glow)'} />
      <g stroke="currentColor" strokeLinejoin="round" strokeLinecap="round">
        <ellipse cx="150" cy="92" rx="144" ry="53" strokeDasharray="2 6" opacity=".5" transform="rotate(-12 150 92)" />
        {[false, true].map(right => (
          <g key={String(right)} transform={right ? 'translate(300 0) scale(-1 1)' : undefined}>
            <path d="M150 65Q100 40 38 47L24 132Q82 125 150 151Z" fill={'url(#' + id + 'glass)'} opacity=".66" />
            <path d="M150 66Q100 33 42 39L31 122Q91 114 150 144Z" fill="rgb(var(--surface))" />
            <path d={page} fill="rgb(var(--surface))" />
            <path d={page} fill={'url(#' + id + 'glass)'} strokeWidth="1.6" />
            <path d="M48 33Q111 26 148 57" stroke="white" opacity=".72" />
            <path d="M61 50q38-1 72 15M60 63q38-1 73 15M59 76q38-1 74 15M58 89q25-1 45 5" opacity=".64" strokeWidth="2" />
          </g>
        ))}
        <path d="M192 35q8-3 19-4l2 48-11-7-9 12Z" fill="currentColor" fillOpacity=".85" />
        <path d="M151 55v81" stroke="white" opacity=".68" />
        <path d="M94 3q1 12 12 13-11 1-12 13-1-12-12-13Q93 15 94 3ZM262 7q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Z" fill="currentColor" />
      </g>
    </svg>
  );
}

function Concept({ concept, lesson, planId }: { concept: string; lesson: Lesson; planId: string }) {
  const [state, setState] = useState<'ready' | 'saving' | 'saved'>('ready');
  const save = async () => {
    setState('saving');
    try {
      await addFlashcard({ front: concept, back: [lesson.title, lesson.description].filter(Boolean).join(' — '), planId, lessonId: lesson.id });
      setState('saved');
    } catch (e) {
      setState('ready');
      notify(e instanceof Error ? e.message : 'Could not save flashcard.');
    }
  };
  const label = state === 'saved' ? 'Flashcard saved' : state === 'saving' ? 'Saving flashcard' : 'Save as flashcard';
  return <button type="button" title={label} disabled={state !== 'ready'} aria-busy={state === 'saving'}
    onClick={save} data-saved={state === 'saved'} className="lesson-concept">
    {state === 'saved' ? <Check /> : <Plus />}<span>{concept}<span className="sr-only">, {label}</span></span>
    <span className="sr-only" role="status">{state === 'saved' ? 'Saved' : ''}</span>
  </button>;
}

export function LessonIntro({ lesson, planId, moduleNumber, number, sections, children }: {
  lesson: Lesson; planId: string; moduleNumber: number; number: number; sections: number; children: React.ReactNode;
}) {
  const concepts = [...new Set(lesson.concepts?.filter(c => c.trim()))];
  const [expanded, setExpanded] = useState(false);
  return (
    <header className="lesson-intro">
      <GlassBook />
      <div className="lesson-meta">
        <span><BookOpen />Module {moduleNumber} · Lesson {number}</span>
        {sections > 0 && <span className="text-brand-text-muted">{sections} {sections === 1 ? 'section' : 'sections'}</span>}
        {lesson.completed && <span className="text-brand-good"><CircleCheck />Completed</span>}
      </div>
      <h1 tabIndex={-1} className="font-semibold tracking-tight outline-none">{lesson.title}</h1>
      {lesson.description && <p className="lesson-summary text-brand-text-muted">{lesson.description}</p>}
      <div role="group" aria-label="Lesson tools" className="lesson-tools" data-html2canvas-ignore>{children}</div>
      {concepts.length > 0 && <div className="lesson-concepts" data-expanded={expanded}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><Layers className="size-4 text-brand-gold-text" />Key concepts</h2>
          <span className="lesson-save-hint text-xs text-brand-text-muted">Select a concept to save a flashcard</span>
          <button className="lesson-expand ml-auto items-center gap-1 text-sm font-medium text-brand-gold-text" type="button"
            aria-expanded={expanded} onClick={() => setExpanded(!expanded)} data-html2canvas-ignore>
            {expanded ? 'Hide' : 'Show ' + concepts.length}<ChevronDown className={'size-4 ' + (expanded ? 'rotate-180' : '')} />
          </button>
        </div>
        <ul className="mt-2.5 flex flex-wrap gap-2">
          {concepts.map(c => <li key={c}><Concept concept={c} lesson={lesson} planId={planId} /></li>)}
        </ul>
      </div>}
    </header>
  );
}
