
import React, { useCallback, useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { SourceList } from './SourceList';
import { shortTitle } from '../lib/progress';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { LearningPlan, Lesson } from '../types';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { DownloadIcon } from './icons/DownloadIcon';
import { FormattedCode } from './FormattedCode';
import { InteractiveExercise } from './InteractiveExercise';
import { ClipboardCheckIcon } from './icons/ClipboardCheckIcon';
import { PrinterIcon } from './icons/PrinterIcon';
import { BookOpenIcon } from './icons/BookOpenIcon';
import { ArrowRightIcon } from './icons/ArrowRightIcon';
import { XIcon } from './icons/XIcon';
import { Menu, menuItem } from './Menu';
import { holdInert } from '../lib/inert';
import { notify } from './Toast';
import { ContentsSheet, LessonContents, sectionsOf } from './LessonContents';
import { RailDot, RailLine } from './Rail';
import { TeachBack } from './TeachBack';
import { HighlightLayer } from './HighlightLayer';
import { ListenPlayer } from './ListenPlayer';
import { InteractiveLabModal } from './InteractiveLabModal';
import { ExplainerVideoModal } from './ExplainerVideoModal';
import { explainerAvailable } from '../lib/explainer';
import { ReadingComfortMenu } from './ReadingComfortMenu';
import { SpeakerIcon } from './icons/SpeakerIcon';
import { kokoroVoices, primeAudio, primeSpeech, speechAvailable } from '../lib/speech';
import { scrollBehavior } from '../lib/motion';
import * as db from '../services/db';

interface LessonViewProps {
  plan: LearningPlan;
  lesson: Lesson;
  onBackToPlan: () => void;
  onCompleteLesson: (lesson: Lesson) => void | Promise<void>;
  onSelectLesson: (lesson: Lesson) => void;
  isOwner: boolean;
  waitingFor: string; // why the button has to wait, or empty
  onUpdate: () => void;
  onRestore: () => void;
  onTakeQuiz?: () => void; // the module quiz, for the bar under the last lesson
  onGenerateExercises: (lesson: Lesson, plan: LearningPlan) => void;
  // The knowledge check being written for this lesson, if any: its step while running, or its error.
  checkJob?: { step: string; error: string | null } | null;
  onRetryCheck?: () => void;
  model: string;
}

export const LessonView: React.FC<LessonViewProps> = ({
  plan,
  lesson,
  onBackToPlan,
  onCompleteLesson,
  onSelectLesson,
  isOwner,
  waitingFor,
  onUpdate,
  onRestore,
  onTakeQuiz,
  onGenerateExercises,
  checkJob,
  onRetryCheck,
  model,
}) => {
  const contentRef = useRef<HTMLDivElement>(null);
  // When a knowledge check arrives while you wait for it, it's brought into view (it replaces the button you pressed).
  const checkRef = useRef<HTMLDivElement>(null);
  const waitingForCheck = useRef(false);
  if (checkJob && !checkJob.error) waitingForCheck.current = true;
  // Keyboard focus follows the knowledge check when its button was pressed (the button itself goes away): to the
  // "Writing…" line, then to the error or the check's heading. Only if focus hasn't been moved somewhere else.
  const pressed = useRef(false);
  const statusRef = useRef<HTMLParagraphElement>(null), errorRef = useRef<HTMLParagraphElement>(null), headingRef = useRef<HTMLHeadingElement>(null);
  const follow = useCallback((el: HTMLElement | null) => {
    const a = document.activeElement;
    if (pressed.current && el && (!a || a === document.body || checkRef.current?.contains(a))) el.focus({ preventScroll: true });
  }, []);
  const checkState = checkJob ? (checkJob.error ? 'error' : 'writing') : 'idle';
  useEffect(() => {
    if (checkState === 'writing') follow(statusRef.current);
    else if (checkState === 'error') follow(errorRef.current);
  }, [checkState, follow]);
  useEffect(() => {
    if (!waitingForCheck.current || !lesson.exercises?.length) return;
    waitingForCheck.current = false;
    follow(headingRef.current);
    pressed.current = false;
    checkRef.current?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
  }, [lesson.exercises, follow]);
  const [isCompleting, setIsCompleting] = useState(false);
  const pdfExportRef = useRef<HTMLDivElement>(null);

  // Opening a lesson starts at its top. Only for another lesson: the course reloads (the next lesson written in the
  // background, a knowledge check written) give this lesson a new object, and must leave the page where it is.
  useEffect(() => {
    contentRef.current?.scrollTo(0, 0);
  }, [lesson.id]);
  
  const fileName = `${plan.title}-${lesson.title}`.replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 120);

  const handleExportMarkdown = (): void => {
    let markdown = `# Learning Plan: ${plan.title}\n\n`;
    markdown += `## Lesson: ${lesson.title}\n\n`;
    markdown += `*${lesson.description}*\n\n---\n\n`;

    if(lesson.contentParts) {
        lesson.contentParts.forEach(part => {
            if(part.header) markdown += `### ${part.header}\n`;
            if(part.type === 'code') {
              markdown += `\`\`\`${part.language || ''}\n${part.content}\n\`\`\`\n\n`;
            } else if(part.type === 'diagram') {
              markdown += `\`\`\`mermaid\n${part.content}\n\`\`\`\n${part.caption ? `*${part.caption}*\n` : ''}\n`;
            } else if(part.type === 'image' && part.image) {
              markdown += `*Picture: ${part.image.caption}* ([Wikipedia: ${part.image.article}](${part.image.page}))\n\n`;
            } else if(part.type === 'video' && part.video) {
              markdown += `Video: [${part.video.title}](https://www.youtube.com/watch?v=${part.video.id}) by ${part.video.channel}. ${part.content || ''}\n\n`;
            } else {
              markdown += `${part.content}\n\n`;
            }
        });
    }

    if(lesson.exercises && lesson.exercises.length > 0) {
        markdown += `## Knowledge Check\n\n`;
        lesson.exercises.forEach(exercise => {
            markdown += `**Q: ${exercise.question}**\n\n`;
            if(exercise.options) {
                exercise.options.forEach(opt => markdown += `- ${opt}\n`);
            }
            markdown += `\n`;
        });
    }

    if (lesson.sources?.length) {
        markdown += `## Sources\n\n`;
        lesson.sources.forEach((x, i) => markdown += `${i + 1}. [${x.title.replace(/[[\]]/g, '')}](${x.url})\n`);
    }

    const blob = new Blob([markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  const handlePrintToPdf = async () => {
    const elementToCapture = pdfExportRef.current;
    if (!elementToCapture) {
      console.error("PDF export failed: content element not found.");
      return;
    }

    try {
      const canvas = await html2canvas(elementToCapture, {
        scale: 2, // Higher scale for better quality
        useCORS: true,
        backgroundColor: getComputedStyle(elementToCapture).backgroundColor,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.92);
      // Split into A4 pages so long lessons stay readable and printable.
      const pdf = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });
      const w = pdf.internal.pageSize.getWidth();
      const h = pdf.internal.pageSize.getHeight();
      const total = (canvas.height * w) / canvas.width;
      for (let y = 0, page = 0; y < total; y += h, page++) {
        if (page) pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, -y, w, total);
      }
      pdf.save(`${fileName}.pdf`);
    } catch (error) {
      console.error("Error generating PDF:", error);
      notify("Sorry, there was an error generating the PDF.");
    }
  };


  const currentModule = plan.modules.find(m => m.lessons?.some(l => l.id === lesson.id));
  const isLastLessonInModule = currentModule?.lessons?.[currentModule.lessons.length - 1]?.id === lesson.id;
  const completionButtonText = isLastLessonInModule ? "Finish and take the quiz" : "Finish and continue";

  const renderKnowledgeCheck = () => {
    const hasExercises = lesson.exercises && lesson.exercises.length > 0;
    if (hasExercises) {
        return (
            <div ref={checkRef} className="mt-10 pt-6 border-t border-brand-border">
                <h3 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold text-brand-text mb-6 focus:outline-none">Knowledge Check</h3>
                <div className="space-y-8">
                    {lesson.exercises!.map((exercise, index) => (
                        <InteractiveExercise key={`${lesson.id}-${index}`} part={exercise} model={model} />
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div ref={checkRef} className="mt-10 pt-6 border-t border-brand-border text-center">
             <span className="mx-auto grid h-14 w-14 place-items-center rounded-xl bg-brand-gold/15 text-brand-gold-text"><ClipboardCheckIcon className="h-7 w-7" /></span>
            <h3 className="text-2xl font-semibold text-brand-text mt-4 mb-2">Ready to test your knowledge?</h3>
            <p className="text-brand-text-muted mb-6 max-w-lg mx-auto">Generate interactive exercises to check your understanding of the lesson content.</p>
            {/* Written here, in place: the lesson stays on screen and the page doesn't move. */}
            <div aria-live="polite">
              {checkJob?.error
                ? <><p ref={errorRef} tabIndex={-1} className="notice-bad mx-auto max-w-lg text-left focus:outline-none">{checkJob.error}</p><button onClick={() => { pressed.current = true; onRetryCheck?.(); }} className="btn-quiet mt-4">Try again</button></>
                : checkJob
                ? <p ref={statusRef} tabIndex={-1} className="inline-flex items-center gap-2 text-brand-text-muted focus:outline-none"><span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-border border-t-brand-gold-text" aria-hidden="true" />{checkJob.step || 'Writing your knowledge check…'}</p>
                : <button onClick={() => { pressed.current = true; onGenerateExercises(lesson, plan); }} className="btn-quiet">Generate Knowledge Check</button>}
            </div>
        </div>
    );
  }

  const renderContent = () => {
    const hasContent = lesson.contentParts && lesson.contentParts.length > 0;

    if (!hasContent) {
      return <div className="text-center p-8 text-brand-text-muted">Generating lesson content...</div>;
    }
    
    return (
        <>
            <FormattedCode parts={lesson.contentParts!} sources={lesson.sources} about={{ planTitle: plan.title, lessonTitle: lesson.title }} />
            {renderKnowledgeCheck()}
        </>
    );
  }

  const hasContents = sectionsOf(lesson.contentParts || []).length > 1; // then narrow screens get the contents button
  const lessons = currentModule?.lessons || [];
  const at = lessons.findIndex(l => l.id === lesson.id);
  const nextUp = lessons[at + 1];
  const [drawer, setDrawer] = useState(false);
  // The lesson's own text (its parts), for highlights and for listening.
  const textRoot = useRef<HTMLDivElement>(null);
  const written = Boolean(lesson.contentParts?.length);
  const [listening, setListening] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const [explainerOpen, setExplainerOpen] = useState(false);
  const [hasExplainer, setHasExplainer] = useState(false);
  // Listen is offered with a device voice or a Kokoro voice (when the site runs the speech service).
  const [kokoro, setKokoro] = useState(false);
  useEffect(() => { let live = true; kokoroVoices().then(v => { if (live) setKokoro(v.length > 0); }); return () => { live = false; }; }, []);
  useEffect(() => { let live = true; explainerAvailable().then(ok => { if (live) setHasExplainer(ok); }); return () => { live = false; }; }, []);
  // The drawer is a modal dialog, rendered outside the app: focus moves into it, nothing behind it can be reached
  // (so one Escape closes only the drawer), and focus comes back to Lessons. The hold is released in the cleanup,
  // so closing the drawer or leaving the page (Back, the course link, another lesson) always frees the app.
  const lessonsButton = useRef<HTMLButtonElement>(null);
  const drawerClose = useRef<HTMLButtonElement>(null);
  const drawerRoot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!drawer || !drawerRoot.current) return;
    const release = holdInert(drawerRoot.current);
    drawerClose.current?.focus();
    const back = lessonsButton.current;
    return () => { release(); back?.focus(); };
  }, [drawer]);
  useEffect(() => {
    if (!drawer) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [drawer]);
  const complete = async () => { setIsCompleting(true); try { await onCompleteLesson(lesson); } finally { setIsCompleting(false); } };
  const finish = lesson.contentParts && lesson.contentParts.length > 0 && !lesson.completed
    ? <button disabled={isCompleting || Boolean(waitingFor)} onClick={complete} className="btn-primary min-w-0 px-4 text-center leading-tight sm:flex-shrink-0 sm:px-6" aria-live="polite">{waitingFor || completionButtonText}</button> : null;
  const done = lessons.filter(l => l.completed).length;

  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="flex min-h-0 flex-1 flex-col">
      <div ref={contentRef} className="page !relative !inset-auto min-h-0 flex-1">
        <button onClick={onBackToPlan} className="mb-3 flex items-center gap-2 text-sm text-brand-text-muted hover:text-brand-text xl:hidden"><ArrowLeftIcon className="h-4 w-4" />{shortTitle(plan.title)}</button>
        <div className="mx-auto grid max-w-[1180px] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_240px]">
          <div className="min-w-0">
            <article ref={pdfExportRef} className="card p-6 sm:p-10">
              <div>
                <div className="mb-5 flex flex-wrap items-center gap-2" data-html2canvas-ignore>
                  <button ref={lessonsButton} onClick={() => setDrawer(true)} className="btn-quiet px-3 py-1.5"><BookOpenIcon className="h-4 w-4" />Lessons · {at + 1} of {lessons.length}</button>
                  <Menu place="below-start" panelClassName="w-48" buttonClassName="btn-quiet px-3 py-1.5" label={<><DownloadIcon className="h-4 w-4" />Export</>}>
                    <button className={menuItem} onClick={handlePrintToPdf}><PrinterIcon className="h-4 w-4" />PDF</button>
                    <button className={menuItem} onClick={handleExportMarkdown}><DownloadIcon className="h-4 w-4" />Markdown</button>
                  </Menu>
                  {written && (speechAvailable() || kokoro) && <button type="button" onClick={() => { if (!listening) { primeSpeech(); primeAudio(); } setListening(l => !l); }} aria-pressed={listening} className="btn-quiet px-3 py-1.5"><SpeakerIcon className="h-4 w-4" />Listen</button>}
                  {written && (
                    <button
                      type="button"
                      onClick={() => setLabOpen(true)}
                      className="rounded-lg border border-brand-accent/50 bg-brand-accent/12 px-3 py-1.5 text-sm font-medium text-brand-gold-text transition hover:bg-brand-accent/20"
                    >
                      ✦ Interactive Lab
                    </button>
                  )}
                  {written && hasExplainer && (
                    <button
                      type="button"
                      onClick={() => setExplainerOpen(true)}
                      className="rounded-lg border border-brand-border bg-brand-surface px-3 py-1.5 text-sm font-medium text-brand-text transition hover:border-brand-accent hover:text-brand-accent"
                    >
                      ▶ Explainer
                    </button>
                  )}
                  <ReadingComfortMenu />
                </div>
                <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{lesson.title}</h1>
                <p className="mt-2 max-w-[70ch] text-lg text-brand-text-muted">{lesson.description}</p>
                {lesson.concepts && lesson.concepts.length > 0 && <div className="mt-5 flex flex-wrap items-center gap-1.5"><h2 className="mr-1 text-sm text-brand-text-muted">Key concepts</h2><ul className="contents">{lesson.concepts.map(c => <li key={c}><button type="button" title="Click to save as a flashcard" onClick={async () => { try { await db.addFlashcard({ front: c, back: `${lesson.title} — ${lesson.description}`, planId: plan.id, lessonId: lesson.id }); notify(`Saved flashcard: ${c}`); } catch (e: any) { notify(e?.message || 'Could not save flashcard.'); } }} className="chip py-1 text-sm hover:border-brand-text/30 hover:text-brand-text">{c}</button></li>)}</ul></div>}
              </div>
              <hr className="my-7 border-brand-border" />
              <div ref={textRoot} data-lesson-body className="max-w-[70ch]">{renderContent()}</div>
            </article>
            {written && <TeachBack planId={plan.id} lessonId={lesson.id} />}
            {written && <HighlightLayer planId={plan.id} lessonId={lesson.id} root={textRoot} parts={lesson.contentParts} />}
            <section className="card mt-4 p-6 sm:px-10" aria-label="Sources">
              <h2 className="text-sm text-brand-text-muted">Sources</h2>
              {lesson.sources?.length ? <><div className="mt-3"><SourceList sources={lesson.sources} /></div>{lesson.checkedAt && <p className="mt-3 text-xs text-brand-text-muted">Checked {new Date(lesson.checkedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</p>}</> : <p className="mt-2 text-sm">Written from the AI's own knowledge, without checking the web. Details may be out of date.</p>}
              {isOwner && <div className="mt-5 flex flex-wrap gap-2"><button onClick={onUpdate} className="btn-quiet px-4 py-2">{lesson.sources?.length ? 'Check again' : 'Check against the web'}</button>{lesson.canRestore && <button onClick={onRestore} className="btn px-4 py-2 text-brand-text-muted hover:text-brand-text">Switch to the other version</button>}</div>}
            </section>
          </div>

          <LessonContents parts={lesson.contentParts || []} lessonId={lesson.id} />
        </div>
      </div>

      {listening && <ListenPlayer root={textRoot} onClose={() => setListening(false)} />}
      {labOpen && <InteractiveLabModal planId={plan.id} lessonId={lesson.id} lessonTitle={lesson.title} onClose={() => setLabOpen(false)} />}
      {explainerOpen && <ExplainerVideoModal planId={plan.id} lessonId={lesson.id} lessonTitle={lesson.title} onClose={() => setExplainerOpen(false)} />}
      {/* Pinned to the bottom, outside the scrolling area, so it never covers the end of the lesson. */}
      <nav aria-label="Lesson navigation" className="gutter flex-shrink-0 border-t border-brand-border/70 bg-brand-bg py-3">
        <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-3 sm:gap-4">
          {/* On phones the contents button stands alone on the left and never shrinks under the main button. */}
          <div className={`flex items-center gap-3 ${hasContents ? 'flex-shrink-0 sm:min-w-0 sm:flex-shrink' : 'min-w-0'}`}>
            <ContentsSheet parts={lesson.contentParts || []} lessonId={lesson.id} />
            <p className={`min-w-0 truncate text-sm text-brand-text-muted ${hasContents ? 'hidden sm:block' : ''}`}>Lesson {at + 1} of {lessons.length}<span className="hidden sm:inline"> · Next: <span className="text-brand-text">{nextUp ? nextUp.title : 'the module quiz'}</span></span></p>
          </div>
          {finish || (lesson.completed && nextUp ? <button onClick={() => onSelectLesson(nextUp)} className="btn-quiet flex-shrink-0">Next lesson<ArrowRightIcon className="h-4 w-4" /></button>
            : lesson.completed && onTakeQuiz ? <button onClick={onTakeQuiz} className="btn-quiet flex-shrink-0">Take the quiz<ArrowRightIcon className="h-4 w-4" /></button> : null)}
        </div>
      </nav>
      </div>

      {drawer && createPortal(<div ref={drawerRoot}>
        <div className="fixed inset-0 z-40 bg-black/50" onClick={() => setDrawer(false)} aria-hidden="true" />
        <div role="dialog" aria-modal="true" aria-label="Lessons in this module" className="fixed inset-y-0 left-0 z-50 flex w-80 max-w-[85vw] flex-col overflow-y-auto border-r border-brand-border bg-brand-surface p-5 shadow-float">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><button onClick={() => { setDrawer(false); onBackToPlan(); }} className="flex items-center gap-2 text-left text-sm text-brand-text-muted hover:text-brand-text"><ArrowLeftIcon className="h-4 w-4" />{shortTitle(plan.title)}</button><p className="mt-3 font-medium leading-snug">{currentModule?.title}</p></div>
            <button ref={drawerClose} onClick={() => setDrawer(false)} className="icon-btn flex-shrink-0" aria-label="Close lessons"><XIcon className="h-5 w-5" /></button>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-brand-text/10" role="progressbar" aria-label="Lessons finished" aria-valuenow={done} aria-valuemin={0} aria-valuemax={lessons.length}><div className="h-full rounded-full bg-brand-gold" style={{ width: `${lessons.length ? (done / lessons.length) * 100 : 0}%` }} /></div>
          <ol className="-mx-1 mt-4">{lessons.map((l, i) => {
            const open = i === 0 || l.completed || lessons[i - 1]?.completed;
            const now = l.id === lesson.id;
            return <li key={l.id} className="relative"><RailLine first={i === 0} last={i === lessons.length - 1} left="left-[19px]" size="md" />
              <button disabled={!open || now} onClick={() => { setDrawer(false); onSelectLesson(l); }} aria-current={now ? 'true' : undefined} className={`relative flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left text-sm leading-snug transition ${now ? 'bg-brand-text/[.06] font-medium text-brand-text' : open ? 'text-brand-text-muted hover:bg-brand-text/5 hover:text-brand-text' : 'text-brand-text-muted/60'}`}>
              <RailDot mark={now ? 'current' : l.completed ? 'done' : 'todo'} on="panel" dim={!open} /><span className="min-w-0">{l.title}</span><span className="sr-only">{l.completed ? ', finished' : !open ? ', locked' : ''}</span></button></li>;
          })}</ol>
        </div>
      </div>, document.body)}
    </div>
  );
};
