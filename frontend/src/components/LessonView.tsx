
import React, { useState, useEffect, useRef } from 'react';
import { SourceList } from './SourceList';
import { CheckIcon } from './icons/CheckIcon';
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
  onGenerateExercises: (lesson: Lesson, plan: LearningPlan) => void;
  model: string;
}

export // Practice and example headings are shown smaller, under the section they belong to.
const PRACTICE = /^(pause and think|try it( yourself)?|worked example|check your understanding|quick check|your turn)\b/i;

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
  onGenerateExercises,
  model,
}) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const [isCompleting, setIsCompleting] = useState(false);
  const pdfExportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Scroll to top when lesson changes
    contentRef.current?.scrollTo(0, 0);
  }, [lesson]);
  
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
      alert("Sorry, there was an error generating the PDF.");
    }
  };


  const currentModule = plan.modules.find(m => m.lessons?.some(l => l.id === lesson.id));
  const isLastLessonInModule = currentModule?.lessons?.[currentModule.lessons.length - 1]?.id === lesson.id;
  const completionButtonText = isLastLessonInModule ? "Finish and take the quiz" : "Finish and continue";

  const renderKnowledgeCheck = () => {
    const hasExercises = lesson.exercises && lesson.exercises.length > 0;
    if (hasExercises) {
        return (
            <div className="mt-10 pt-6 border-t border-brand-border">
                <h3 className="text-2xl font-medium text-brand-text mb-6">Knowledge Check</h3>
                <div className="space-y-8">
                    {lesson.exercises!.map((exercise, index) => (
                        <InteractiveExercise key={`${lesson.id}-${index}`} part={exercise} model={model} />
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div className="mt-10 pt-6 border-t border-brand-border text-center">
             <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-gold/15 text-brand-gold"><ClipboardCheckIcon className="h-7 w-7" /></span>
            <h3 className="text-2xl font-medium text-brand-text mt-4 mb-2">Ready to test your knowledge?</h3>
            <p className="text-brand-text-muted mb-6 max-w-lg mx-auto">Generate interactive exercises to check your understanding of the lesson content.</p>
            <button 
                onClick={() => onGenerateExercises(lesson, plan)}
                className="btn-primary"
            >
                Generate Knowledge Check
            </button>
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

  const toc = (lesson.contentParts || []).map((p, i) => ({ i, title: p.header })).filter(p => p.title);
  // The section being read: the last heading above the top third of the screen. Its entry stays in view in the list.
  const [reading, setReading] = useState<number | null>(null);
  const tocList = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const ids = toc.map(x => x.i);
    if (ids.length < 2) return;
    const update = () => {
      let at = ids[0];
      for (const i of ids) { const el = document.getElementById(`part-${i}`); if (el && el.getBoundingClientRect().top < window.innerHeight / 3) at = i; }
      setReading(at);
    };
    update();
    document.addEventListener('scroll', update, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', update, { capture: true });
  }, [lesson.id, toc.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const list = tocList.current, item = list?.querySelector<HTMLElement>(`[data-toc="${reading}"]`);
    if (!list || !item) return;
    const top = item.offsetTop - list.offsetTop, bottom = top + item.offsetHeight;
    if (top < list.scrollTop || bottom > list.scrollTop + list.clientHeight) list.scrollTo({ top: top - list.clientHeight / 3 });
  }, [reading]);
  const lessons = currentModule?.lessons || [];
  const complete = async () => { setIsCompleting(true); try { await onCompleteLesson(lesson); } finally { setIsCompleting(false); } };
  const finish = lesson.contentParts && lesson.contentParts.length > 0 && !lesson.completed
    ? <button disabled={isCompleting || Boolean(waitingFor)} onClick={complete} className="btn-primary w-full py-3" aria-live="polite">{waitingFor || completionButtonText}</button> : null;

  return (
    <div ref={contentRef} className="page">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_270px] xl:grid-cols-[290px_minmax(0,1fr)_270px]">
        <aside className="card sticky top-0 hidden max-h-[calc(100dvh-100px)] overflow-y-auto p-4 xl:block" aria-label="Lessons in this module">
          <button onClick={onBackToPlan} className="flex items-center gap-2 text-left text-sm text-brand-text-muted hover:text-brand-text"><ArrowLeftIcon className="h-4 w-4" />{shortTitle(plan.title)}</button>
          <p className="mt-4 font-medium leading-snug">{currentModule?.title}</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-brand-amber/20"><div className="striped h-full rounded-full bg-brand-amber" style={{ width: `${lessons.length ? (lessons.filter(l => l.completed).length / lessons.length) * 100 : 0}%` }} /></div>
          <ol className="-mx-1 mt-4 space-y-1">{lessons.map((l, i) => {
            const open = i === 0 || l.completed || lessons[i - 1]?.completed;
            const now = l.id === lesson.id;
            return <li key={l.id}><button disabled={!open || now} onClick={() => onSelectLesson(l)} aria-current={now ? 'true' : undefined} className={`flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left text-sm leading-snug transition ${now ? 'bg-brand-text/10 font-medium' : open ? 'text-brand-text-muted hover:bg-brand-text/5 hover:text-brand-text' : 'text-brand-text-muted opacity-50'}`}>
              <span className={`mt-px grid h-[18px] w-[18px] flex-shrink-0 place-items-center rounded-full border ${l.completed ? 'border-brand-gold text-brand-gold' : now ? 'border-brand-gold' : 'border-brand-border'}`}>{l.completed ? <CheckIcon className="h-3 w-3" /> : now ? <span className="h-2 w-2 rounded-full bg-brand-gold" /> : null}</span>{l.title}</button></li>;
          })}</ol>
        </aside>

        <div className="min-w-0">
          <button onClick={onBackToPlan} className="mb-3 flex items-center gap-2 text-sm text-brand-text-muted hover:text-brand-text xl:hidden"><ArrowLeftIcon className="h-4 w-4" />{shortTitle(plan.title)}</button>
          <article ref={pdfExportRef} className="card p-6 sm:p-9">
            <h1 className="text-3xl font-medium leading-tight tracking-tight sm:text-4xl">{lesson.title}</h1>
            <p className="mt-2 text-lg text-brand-text-muted">{lesson.description}</p>
            <hr className="my-7 border-brand-border" />
            {renderContent()}
          </article>
          <section className="card mt-4 p-6 sm:px-9" aria-label="Sources">
            <h2 className="text-sm text-brand-text-muted">Sources</h2>
            {lesson.sources?.length ? <><div className="mt-3"><SourceList sources={lesson.sources} /></div>{lesson.checkedAt && <p className="mt-3 text-xs text-brand-text-muted">Checked {new Date(lesson.checkedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</p>}</> : <p className="mt-2 text-sm">Written from the AI's own knowledge, without checking the web. Details may be out of date.</p>}
            {isOwner && <div className="mt-5 flex flex-wrap gap-2"><button onClick={onUpdate} className="btn-quiet px-4 py-2">{lesson.sources?.length ? 'Check again' : 'Check against the web'}</button>{lesson.canRestore && <button onClick={onRestore} className="btn px-4 py-2 text-brand-text-muted hover:text-brand-text">Switch to the other version</button>}</div>}
          </section>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-100px)]" aria-label="About this lesson">
          {finish && <div className="card flex-shrink-0 p-4">{finish}<p className="mt-3 text-center text-sm text-brand-text-muted">Lesson {lessons.findIndex(l => l.id === lesson.id) + 1} of {lessons.length}</p></div>}
          <div className="flex flex-col gap-4 lg:min-h-0">
          {lesson.concepts && lesson.concepts.length > 0 && <div className="card flex-shrink-0 p-4"><h2 className="text-sm text-brand-text-muted">Key concepts</h2><ul className="mt-3 flex flex-wrap gap-1.5">{lesson.concepts.map(c => <li key={c} className="rounded-full bg-brand-text/10 px-3 py-1 text-sm">{c}</li>)}</ul></div>}
          {toc.length > 1 && <nav className="card hidden min-h-[160px] flex-col p-4 lg:flex lg:min-h-0" aria-label="On this page"><h2 className="flex-shrink-0 text-sm text-brand-text-muted">On this page</h2><ul ref={tocList} className="-mr-2 mt-2 min-h-0 overflow-y-auto border-l border-brand-border py-2 pr-2 [mask-image:linear-gradient(to_bottom,transparent,black_10px,black_calc(100%-14px),transparent)]">{toc.map(x => { const practice = PRACTICE.test(x.title || ''); return <li key={x.i} className={practice ? '' : 'mt-2 first:mt-0'}><button data-toc={x.i} aria-current={x.i === reading ? 'location' : undefined} onClick={() => document.getElementById(`part-${x.i}`)?.scrollIntoView({ behavior: 'smooth' })} className={`-ml-px block w-full border-l py-1 text-left leading-snug hover:border-brand-gold hover:text-brand-text ${practice ? 'pl-6 text-[13px]' : 'pl-3 text-sm'} ${x.i === reading ? 'border-brand-gold text-brand-text' : practice ? 'border-transparent text-brand-text-muted/75' : 'border-transparent text-brand-text-muted'}`}>{x.title}</button></li>; })}</ul></nav>}
          </div>
          <div className="card flex flex-shrink-0 gap-2 p-3"><button onClick={handlePrintToPdf} className="btn-quiet flex-1 px-3"><PrinterIcon className="h-4 w-4" />PDF</button><button onClick={handleExportMarkdown} className="btn-quiet flex-1 px-3"><DownloadIcon className="h-4 w-4" />Markdown</button></div>
        </aside>
      </div>
    </div>
  );
};
