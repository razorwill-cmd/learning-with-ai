
import { Sheet, SheetContent, SheetTitle } from '@/src/components/ui/sheet';
import React, { Suspense, useCallback, useMemo, useState, useEffect, useRef } from 'react';
import { SourceList } from './SourceList';
import { shortTitle } from '../lib/progress';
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
import { notify } from './Toast';
import { ContentsSheet, LessonContents, sectionsOf } from './LessonContents';
import { RailDot, RailLine } from './Rail';
import { TeachBack } from './TeachBack';
import { HighlightLayer } from './HighlightLayer';
import { ListenPlayer } from './ListenPlayer';
import { explainerAvailable } from '../lib/explainer';
import { ReadingComfortMenu } from './ReadingComfortMenu';
import { SpeakerIcon } from './icons/SpeakerIcon';
import { kokoroVoices, primeAudio, primeSpeech, speechAvailable } from '../lib/speech';
import { scrollBehavior } from '../lib/motion';
import { LessonIntro } from './LessonIntro';
import { LessonStreamOverlay } from './LessonStreamOverlay';
import { LessonDiffusionField, LessonDiffusionStream } from './LessonDiffusion';
import type { LessonStreamController } from '../hooks/useLessonStream';
import './lesson.css';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';
import { Spinner } from '@/src/components/ui/spinner';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert, FlaskConical, Clapperboard, Globe2 } from 'lucide-react';
import { Toggle } from '@/src/components/ui/toggle';

const InteractiveLabModal = React.lazy(() => import('./InteractiveLabModal').then(m => ({ default: m.InteractiveLabModal })));
const ExplainerVideoModal = React.lazy(() => import('./ExplainerVideoModal').then(m => ({ default: m.ExplainerVideoModal })));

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
  stream?: LessonStreamController;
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
  stream,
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

  // Smart auto-scroll while live Markdown tokens stream: follows incoming text near the bottom,
  // and pauses immediately if the learner scrolls up to read earlier paragraphs.
  const autoScrollRef = useRef(true);
  const programmaticScrollRef = useRef(false);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScrollTopRef = useRef(0);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);
  const streamActive = Boolean(stream?.isActive);
  const streamState = stream?.state;
  const streamMarkdown = stream?.markdown || '';

  useEffect(() => () => {
    if (resumeTimerRef.current !== null) clearTimeout(resumeTimerRef.current);
  }, []);

  useEffect(() => {
    if (streamState === 'connecting' || streamState === 'idle') {
      autoScrollRef.current = true;
      setAutoScrollPaused(false);
    }
    if (streamState === 'connecting' && stream?.isRefresh) {
      contentRef.current?.scrollTo({ top: 0, behavior: scrollBehavior() });
    }
    if (streamState === 'done') {
      // Wait two animation frames so FormattedCode + LessonContents grid settle before scrolling to top.
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          contentRef.current?.scrollTo({ top: 0, behavior: scrollBehavior() });
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
  }, [streamState, stream?.isRefresh, lesson.id]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el || !streamActive) return;
    const NEAR_BOTTOM = 84;
    lastScrollTopRef.current = el.scrollTop;

    const pause = () => {
      if (resumeTimerRef.current !== null) {
        clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = null;
      }
      programmaticScrollRef.current = false;
      if (autoScrollRef.current) {
        autoScrollRef.current = false;
        setAutoScrollPaused(true);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (e.deltaY < 0) pause();
    };

    let touchStartY = 0;
    const onTouchStart = (e: TouchEvent) => {
      touchStartY = e.touches[0]?.clientY ?? 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY ?? touchStartY;
      // Dragging finger downward scrolls content upward.
      if (y - touchStartY > 12) pause();
    };

    const onScroll = () => {
      const top = el.scrollTop;
      const dist = el.scrollHeight - top - el.clientHeight;
      if (programmaticScrollRef.current) {
        lastScrollTopRef.current = top;
        return;
      }
      if (top < lastScrollTopRef.current - 4 && dist > NEAR_BOTTOM) {
        pause();
      } else if (dist <= NEAR_BOTTOM && !autoScrollRef.current) {
        autoScrollRef.current = true;
        setAutoScrollPaused(false);
      }
      lastScrollTopRef.current = top;
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: true });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
    };
  }, [streamActive]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el || !streamActive || !streamMarkdown || !autoScrollRef.current) return;
    programmaticScrollRef.current = true;
    el.scrollTop = el.scrollHeight - el.clientHeight;
    lastScrollTopRef.current = el.scrollTop;
    const raf = requestAnimationFrame(() => {
      programmaticScrollRef.current = false;
    });
    return () => cancelAnimationFrame(raf);
  }, [streamActive, streamMarkdown]);

  const resumeAutoScroll = useCallback(() => {
    const el = contentRef.current;
    autoScrollRef.current = true;
    setAutoScrollPaused(false);
    if (!el) return;
    if (resumeTimerRef.current !== null) clearTimeout(resumeTimerRef.current);
    programmaticScrollRef.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: scrollBehavior() });
    resumeTimerRef.current = setTimeout(() => {
      resumeTimerRef.current = null;
      programmaticScrollRef.current = false;
      if (contentRef.current) lastScrollTopRef.current = contentRef.current.scrollTop;
    }, 350);
  }, []);
  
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
        markdown += `## Check yourself\n\n`;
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
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ]);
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
            <div ref={checkRef} id="lesson-check" tabIndex={-1} className="scroll-mt-5 mt-10 pt-6 border-t border-brand-border">
                <h3 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold text-brand-text mb-6 focus:outline-none">Check yourself</h3>
                <div className="space-y-8">
                    {lesson.exercises!.map((exercise, index) => (
                        <InteractiveExercise key={`${lesson.id}-${index}`} part={exercise} model={model} />
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div ref={checkRef} id="lesson-check" tabIndex={-1} className="scroll-mt-5 mt-10 pt-6 border-t border-brand-border text-center">
             <span className="mx-auto grid h-14 w-14 place-items-center rounded-xl bg-brand-gold/15 text-brand-gold-text"><ClipboardCheckIcon className="h-7 w-7" /></span>
            <h3 className="text-2xl font-semibold text-brand-text mt-4 mb-2">Check yourself</h3>
            <p className="text-brand-text-muted mb-6 max-w-lg mx-auto">A few exercises on this lesson, to try what you just read.</p>
            {/* Written here, in place: the lesson stays on screen and the page doesn't move. */}
            <div aria-live="polite">
              {checkJob?.error
                ? <><Alert variant="destructive" className="mx-auto max-w-lg focus:outline-none" ref={errorRef} tabIndex={-1}><CircleAlert /><AlertDescription>{checkJob.error}</AlertDescription></Alert><Button variant="outline" className="mt-4" onClick={() => { pressed.current = true; onRetryCheck?.(); }}>Try again</Button></>
                : checkJob
                ? <p ref={statusRef} tabIndex={-1} className="inline-flex items-center gap-2 text-brand-text-muted focus:outline-none"><Spinner className="text-brand-gold-text" aria-hidden="true" /><span className="shimmer">{checkJob.step || 'Writing your knowledge check…'}</span></p>
                : <Button variant="outline" onClick={() => { pressed.current = true; onGenerateExercises(lesson, plan); }}>Write practice exercises</Button>}
            </div>
        </div>
    );
  }

  const about = useMemo(() => ({ planTitle: plan.title, lessonTitle: lesson.title }), [plan.title, lesson.title]);

  const hasPersistedContent = Boolean(lesson.contentParts && lesson.contentParts.length > 0);
  const showingStreamTokens = Boolean(
    stream &&
      stream.hasTokens &&
      (stream.isActive || stream.state === 'error' || stream.state === 'aborted' || (!hasPersistedContent && stream.state === 'done')),
  );
  const showingStreamCanvas = showingStreamTokens || (!hasPersistedContent && Boolean(stream && stream.state !== 'idle'));

  const renderContent = () => {
    if (showingStreamTokens && stream) {
      return (
        <LessonDiffusionStream
          key={stream.runId}
          markdown={stream.markdown}
          streaming={stream.state === 'streaming'}
          planId={plan.hasMaterialPages ? plan.id : undefined}
        />
      );
    }

    if (!hasPersistedContent) {
      if (stream && stream.state !== 'idle') {
        return <LessonDiffusionField phase={stream.phase} />;
      }
      return <div className="text-center p-8 text-brand-text-muted">Writing this lesson…</div>;
    }

    return (
        <>
            <FormattedCode textbookPlanId={plan.hasMaterialPages ? plan.id : undefined} parts={lesson.contentParts!} sources={lesson.sources} about={about} />
            {renderKnowledgeCheck()}
        </>
    );
  }

  const sectionCount = showingStreamCanvas ? 0 : sectionsOf(lesson.contentParts || []).length;
  const hasContents = sectionCount > 1;
  const lessons = currentModule?.lessons || [];
  const at = lessons.findIndex(l => l.id === lesson.id);
  const nextUp = lessons[at + 1];
  const previous = lessons[at - 1];
  const canGoBack = previous && (at === 1 || previous.completed || lessons[at - 2]?.completed);
  const [drawer, setDrawer] = useState(false);
  const [contentsOpen, setContentsOpen] = useState(false);
  // The lesson's own text (its parts), for highlights and for listening.
  const textRoot = useRef<HTMLDivElement>(null);
  const written = hasPersistedContent && !showingStreamCanvas && !streamActive;
  const [listening, setListening] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const [explainerOpen, setExplainerOpen] = useState(false);
  const [hasExplainer, setHasExplainer] = useState(false);
  // Listen is offered with a device voice or a Kokoro voice (when the site runs the speech service).
  const [kokoro, setKokoro] = useState(false);
  useEffect(() => { let live = true; kokoroVoices().then(v => { if (live) setKokoro(v.length > 0); }); return () => { live = false; }; }, []);
  useEffect(() => { let live = true; explainerAvailable().then(ok => { if (live) setHasExplainer(ok); }); return () => { live = false; }; }, []);
  // The drawer is a shadcn Sheet: focus moves to its Close, nothing behind it can be reached (so one Escape closes
  // only the drawer), and focus comes back to Lessons.
  const lessonsButton = useRef<HTMLButtonElement>(null);
  const drawerClose = useRef<HTMLButtonElement>(null);
  const complete = async () => { setIsCompleting(true); try { await onCompleteLesson(lesson); } finally { setIsCompleting(false); } };
  const finish = written && !lesson.completed
    ? <Button className="h-auto min-h-9 min-w-0 whitespace-normal px-2 text-center leading-tight sm:flex-shrink-0 sm:px-6" disabled={isCompleting || Boolean(waitingFor)} onClick={complete} aria-live="polite">{waitingFor || completionButtonText}</Button> : null;
  const done = lessons.filter(l => l.completed).length;

  // Radix leaves live regions exposed. Keep the controls inside them inert while either portaled sheet is open.
  return (
    <div inert={drawer || contentsOpen} className="lesson-reader absolute inset-0 flex flex-col">
      <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={contentRef} className="page !relative !inset-auto min-h-0 flex-1">
        <button onClick={onBackToPlan} className="mb-3 flex max-w-full items-center gap-2 text-sm text-brand-text-muted hover:text-brand-text xl:hidden"><ArrowLeftIcon className="h-4 w-4 flex-shrink-0" /><span className="truncate">{shortTitle(plan.title)}</span></button>
        <div className="lesson-layout" data-contents={hasContents}>
          <div className="min-w-0">
            <article ref={pdfExportRef} className="card lesson-sheet">
              <LessonIntro planId={plan.id} lesson={lesson} moduleNumber={plan.modules.findIndex(m => m === currentModule) + 1} number={at + 1} sections={sectionCount}>
                  <Button variant="outline" className="px-3 py-1.5" ref={lessonsButton} onClick={() => setDrawer(true)}><BookOpenIcon className="h-4 w-4" />Lessons · {at + 1} of {lessons.length}</Button>
                  {written && (speechAvailable() || kokoro) && <Toggle pressed={listening} variant="outline" className="px-3 py-1.5" onClick={() => { if (!listening) { primeSpeech(); primeAudio(); } setListening(l => !l); }}><SpeakerIcon className="h-4 w-4" />Listen</Toggle>}
                  {written && <Button variant="outline" className="px-3 py-1.5" type="button" onClick={() => setLabOpen(true)}><FlaskConical />Practice lab</Button>}
                  {written && hasExplainer && <Button variant="outline" className="px-3 py-1.5" type="button" onClick={() => setExplainerOpen(true)}><Clapperboard />Explainer video</Button>}
                  <ReadingComfortMenu />
                  {written && <Menu place="below-start" panelClassName="w-48" buttonClassName="px-3 py-1.5" label={<><DownloadIcon className="h-4 w-4" />Export</>}>
                    <button className={menuItem} onClick={handlePrintToPdf}><PrinterIcon className="h-4 w-4" />PDF</button>
                    <button className={menuItem} onClick={handleExportMarkdown}><DownloadIcon className="h-4 w-4" />Markdown</button>
                  </Menu>}
              </LessonIntro>
              <div ref={textRoot} data-lesson-body className="mx-auto max-w-[70ch]">{renderContent()}</div>
            </article>
            {written && <TeachBack planId={plan.id} lessonId={lesson.id} />}
            {written && <HighlightLayer planId={plan.id} lessonId={lesson.id} root={textRoot} parts={lesson.contentParts} />}
            {written && <section className="card mt-4 p-6 sm:px-10" aria-label="Sources">
              <h2 className="flex items-center gap-2 font-semibold"><Globe2 className="size-4 text-brand-gold-text" />Sources</h2>
              {lesson.sources?.length ? <><div className="mt-3"><SourceList sources={lesson.sources} /></div>{lesson.checkedAt && <p className="mt-3 text-xs text-brand-text-muted">Checked {new Date(lesson.checkedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</p>}</> : <p className="mt-2 text-sm">Written from the AI's own knowledge, without checking the web. Details may be out of date.</p>}
              {lesson.referencesChecked && <p className="mt-3 text-sm">Page references were checked against your material. AI can still be wrong, so open a page to see for yourself.</p>}
              {isOwner && <div className="mt-5 flex flex-wrap gap-2"><Button variant="outline" className="px-4 py-2" onClick={onUpdate}>{lesson.sources?.length ? 'Check again' : 'Check against the web'}</Button>{lesson.canRestore && <Button variant="ghost" className="px-4 py-2 text-brand-text-muted hover:text-brand-text" onClick={onRestore}>Switch to the other version</Button>}</div>}
            </section>}
          </div>

          {written && <LessonContents parts={lesson.contentParts || []} lessonId={lesson.id} />}
        </div>
      </div>

      {stream && (
        <LessonStreamOverlay
          stream={stream}
          hasPersistedContent={hasPersistedContent}
          autoScrollPaused={autoScrollPaused}
          onResumeAutoScroll={resumeAutoScroll}
          onBackToPlan={onBackToPlan}
        />
      )}
      </div>

      {listening && <ListenPlayer root={textRoot} onClose={() => setListening(false)} />}
      {labOpen && <Suspense fallback={null}><InteractiveLabModal planId={plan.id} lessonId={lesson.id} lessonTitle={lesson.title} onClose={() => setLabOpen(false)} /></Suspense>}
      {explainerOpen && <Suspense fallback={null}><ExplainerVideoModal planId={plan.id} lessonId={lesson.id} lessonTitle={lesson.title} onClose={() => setExplainerOpen(false)} /></Suspense>}
      {/* Pinned to the bottom, outside the scrolling area, so it never covers the end of the lesson. */}
      <nav aria-label="Lesson navigation" className="gutter glass-bar flex-shrink-0 border-t border-brand-border/70 bg-brand-bg py-3">
        <div className="lesson-navigation flex items-center justify-between gap-2 sm:gap-4">
          {/* On phones the contents button stands alone on the left and never shrinks under the main button. */}
          <div className={`flex items-center gap-3 ${hasContents ? 'flex-shrink-0 sm:min-w-0 sm:flex-shrink' : 'min-w-0'}`}>
            <ContentsSheet open={contentsOpen} setOpen={setContentsOpen} parts={lesson.contentParts || []} lessonId={lesson.id} />
            <div className={`min-w-0 text-sm text-brand-text-muted ${hasContents ? 'hidden sm:block' : ''}`}>
              <p className="truncate"><span className="font-medium text-brand-text">Lesson {at + 1} of {lessons.length}</span>
                <span className="hidden sm:inline"> · Next: {nextUp ? nextUp.title : 'the module quiz'}</span>
              </p>
              <Progress value={lessons.length ? done * 100 / lessons.length : 0} aria-label="Module lessons finished" className="mt-1.5 h-1 w-40 max-w-full" />
            </div>
          </div>
          {canGoBack && <Button variant="outline" size="icon" className="ml-auto shrink-0" onClick={() => onSelectLesson(previous)}
            title={previous.title} aria-label="Previous lesson"><ArrowLeftIcon className="size-4" /></Button>}
          {finish || (lesson.completed && nextUp ? <Button className="flex-shrink-0" onClick={() => onSelectLesson(nextUp)}>Next lesson<ArrowRightIcon className="h-4 w-4" /></Button>
            : lesson.completed && onTakeQuiz ? <Button className="flex-shrink-0" onClick={onTakeQuiz}>Take the quiz<ArrowRightIcon className="h-4 w-4" /></Button> : null)}
        </div>
      </nav>
      </div>

      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" aria-describedby={undefined} onOpenAutoFocus={e => { e.preventDefault(); drawerClose.current?.focus(); }} onCloseAutoFocus={e => { e.preventDefault(); lessonsButton.current?.focus(); }}
          className="flex w-80 max-w-[85vw] flex-col gap-0 overflow-y-auto p-5 sm:max-w-[85vw] [&>button:first-child]:hidden">
          <SheetTitle className="sr-only">Lessons in this module</SheetTitle>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><button onClick={() => { setDrawer(false); onBackToPlan(); }} className="flex items-center gap-2 text-left text-sm text-brand-text-muted hover:text-brand-text"><ArrowLeftIcon className="h-4 w-4" />{shortTitle(plan.title)}</button><p className="mt-3 font-medium leading-snug">{currentModule?.title}</p></div>
            <Button variant="ghost" size="icon" className="text-muted-foreground flex-shrink-0" ref={drawerClose} onClick={() => setDrawer(false)} aria-label="Close lessons"><XIcon className="h-5 w-5" /></Button>
          </div>
          <Progress value={lessons.length ? (done / lessons.length) * 100 : 0} className="mt-3 h-1.5 shrink-0" aria-label="Lessons finished" />
          <ol className="-mx-1 mt-4">{lessons.map((l, i) => {
            const open = i === 0 || l.completed || lessons[i - 1]?.completed;
            const now = l.id === lesson.id;
            return <li key={l.id} className="relative"><RailLine first={i === 0} last={i === lessons.length - 1} left="left-[19px]" size="md" />
              <button disabled={!open || now} onClick={() => { setDrawer(false); onSelectLesson(l); }} aria-current={now ? 'true' : undefined} className={`relative flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left text-sm leading-snug transition ${now ? 'bg-brand-gold/10 font-medium text-brand-gold-text' : open ? 'text-brand-text-muted hover:bg-brand-text/5 hover:text-brand-text' : 'text-brand-text-muted/60'}`}>
              <RailDot mark={now ? 'current' : l.completed ? 'done' : 'todo'} on="panel" dim={!open} /><span className="min-w-0">{l.title}</span><span className="sr-only">{l.completed ? ', finished' : !open ? ', locked' : ''}</span></button></li>;
          })}</ol>
        </SheetContent>
      </Sheet>
    </div>
  );
};
