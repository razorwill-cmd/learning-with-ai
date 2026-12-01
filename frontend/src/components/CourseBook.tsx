import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AppUser, FormattedCodePart, LearningPlan } from '../types';
import { renderMarkdown } from '../lib/markdown';
import { CodeBlock } from './CodeBlock';
import { Diagram, LessonImage } from './LessonMedia';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { CheckIcon } from './icons/CheckIcon';
import { scrollBehavior } from '../lib/motion';
import { PrinterIcon } from './icons/PrinterIcon';

const md = (t: string) => ({ __html: renderMarkdown(t) });

// A finished lesson's tick in the contents (not printed), said as "finished".
const Done = () => <><CheckIcon className="ml-1.5 inline h-4 w-4 align-[-2px] text-brand-gold-text print:hidden" /><span className="sr-only">, finished</span></>;

// One lesson part, as it should look on paper: no run buttons, videos become links.
const Part: React.FC<{ part: FormattedCodePart }> = ({ part }) => {
  switch (part.type) {
    case 'explanation': return <section>{part.header && <h3 className="mb-2 mt-6 text-xl font-semibold">{part.header}</h3>}<div className="prose max-w-none text-[15px] leading-[1.7]" dangerouslySetInnerHTML={md(part.content || '')} /></section>;
    case 'code': return <CodeBlock code={part.content || ''} lang={part.language} />;
    case 'diagram': return <div className="my-4"><Diagram code={part.content || ''} caption={part.caption} /></div>;
    case 'image': return part.image ? <div className="my-4"><LessonImage image={part.image} eager /></div> : null;
    case 'video': return part.video ? <p className="my-4 rounded-2xl border border-brand-border p-4 text-[15px]"><span className="font-semibold">Video: </span>{part.video.title}{part.video.channel && ` (${part.video.channel})`}<br /><span className="text-brand-text-muted">youtube.com/watch?v={part.video.id}</span>{part.content && <><br />{part.content}</>}</p> : null;
    default: return null;
  }
};

// The whole course as a book: cover, contents, every written lesson, and quiz answers at the end.
// Shown over the app on white "paper"; printing (or "Save as PDF") prints only the book.
export const CourseBook: React.FC<{ plan: LearningPlan; user: AppUser; onBack: () => void }> = ({ plan, user, onBack }) => {
  useEffect(() => {
    const before = document.title;
    document.title = plan.title; // the suggested PDF file name
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack(); };
    window.addEventListener('keydown', esc);
    return () => { document.title = before; window.removeEventListener('keydown', esc); };
  }, [plan.title, onBack]);

  const written = plan.modules.flatMap(m => m.lessons.filter(l => l.contentParts?.length));
  const all = plan.modules.flatMap(m => m.lessons);
  const quizzes = plan.modules.filter(m => m.quiz?.length);
  let n = 0;
  const number = new Map(all.map(l => [l.id, ++n]));
  // Contents entries jump to their page of the book, just below the sticky toolbar (which wraps to more rows on a
  // phone), and keyboard focus goes with them.
  const go = (id: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const to = document.getElementById(id), book = e.currentTarget.closest<HTMLElement>('.book'), bar = book?.querySelector<HTMLElement>('.book-toolbar');
    if (!to || !book) return;
    const top = book.scrollTop + to.getBoundingClientRect().top - book.getBoundingClientRect().top - (bar?.offsetHeight || 0) - 8;
    book.scrollTo({ top, behavior: scrollBehavior() });
    to.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  };
  const link = 'underline decoration-brand-border underline-offset-4 hover:decoration-current print:no-underline';

  return createPortal(
    <div className="book paper fixed inset-0 z-50 overflow-auto bg-white">
      <div className="book-toolbar sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-brand-border bg-white/95 px-4 py-3 backdrop-blur sm:px-8">
        <button onClick={onBack} className="btn-quiet"><ArrowLeftIcon className="h-4 w-4" />Back to the course</button>
        <p className="text-sm text-brand-text-muted">{written.length} of {all.length} lessons written{written.length < all.length ? '. Lessons not written yet are left out.' : ''}</p>
        <button onClick={() => window.print()} className="btn-primary"><PrinterIcon className="h-4 w-4" />Print or save as PDF</button>
      </div>

      <article className="mx-auto max-w-[760px] px-6 pb-24 sm:px-10">
        <header className="flex min-h-[80vh] flex-col justify-center py-16">
          <p className="text-sm font-semibold uppercase tracking-widest text-brand-gold-text">Course book</p>
          <h1 className="mt-4 text-5xl font-semibold leading-tight tracking-tight">{plan.title}</h1>
          <p className="mt-6 text-lg text-brand-text-muted">{plan.modules.length} modules · {all.length} lessons{plan.material ? ` · built from ${plan.material}` : ''}</p>
          <p className="mt-16 text-brand-text-muted">Prepared for {user.name}<br />{new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })} · Learning with AI</p>
        </header>

        <nav className="book-page py-10" aria-label="Contents">
          <h2 className="text-3xl font-semibold">Contents</h2>
          <ol className="mt-6 space-y-5">{plan.modules.map((m, i) => (
            <li key={m.id}><p className="font-semibold">Module {i + 1}: {m.title}</p>
              <ol className="mt-2 space-y-1 pl-5">{m.lessons.map(l => <li key={l.id} className={l.contentParts?.length ? '' : 'text-brand-text-muted'}>
                {l.contentParts?.length
                  ? <a href={`#book-${l.id}`} onClick={go(`book-${l.id}`)} className={link}>{number.get(l.id)}. {l.title}{l.completed && <Done />}</a>
                  : <>{number.get(l.id)}. {l.title} (not written yet){l.completed && <Done />}</>}
              </li>)}</ol>
            </li>))}
            {quizzes.length > 0 && <li><p className="font-semibold"><a href="#book-practice" onClick={go('book-practice')} className={link}>Practice questions and answers</a></p></li>}
          </ol>
        </nav>

        {plan.modules.map((m, i) => m.lessons.some(l => l.contentParts?.length) && (
          <section key={m.id}>
            <div className="book-page py-10"><p className="text-sm font-semibold uppercase tracking-widest text-brand-gold-text">Module {i + 1}</p><h2 className="mt-2 text-4xl font-semibold leading-tight">{m.title}</h2>{m.description && <p className="mt-4 text-lg text-brand-text-muted">{m.description}</p>}</div>
            {m.lessons.filter(l => l.contentParts?.length).map(l => (
              <section key={l.id} id={`book-${l.id}`} className="book-page py-8">
                <p className="text-sm text-brand-text-muted">Lesson {number.get(l.id)}</p>
                <h2 tabIndex={-1} className="mt-1 text-3xl font-semibold leading-tight outline-none">{l.title}</h2>
                {l.description && <p className="mt-3 text-brand-text-muted">{l.description}</p>}
                <div className="mt-4">{l.contentParts!.map((p, k) => <Part key={k} part={p} />)}</div>
                {l.sources?.length ? <div className="mt-8 border-t border-brand-border pt-4 text-sm"><p className="font-semibold">Sources</p><ol className="mt-2 list-decimal space-y-1 pl-5 text-brand-text-muted">{l.sources.map((s, k) => <li key={k} className="[overflow-wrap:anywhere]">{s.title}. {s.url}</li>)}</ol></div> : null}
              </section>
            ))}
          </section>
        ))}

        {quizzes.length > 0 && (
          <section id="book-practice" className="book-page py-10">
            <h2 tabIndex={-1} className="text-3xl font-semibold outline-none">Practice questions and answers</h2>
            {quizzes.map(m => (
              <div key={m.id} className="mt-8"><h3 className="text-xl font-semibold">{m.title}</h3>
                <ol className="mt-4 list-decimal space-y-5 pl-5">{m.quiz!.map((q, k) => (
                  <li key={k}><p className="font-medium">{q.question}</p>
                    <ul className="mt-1 space-y-0.5">{q.options.map((o, j) => <li key={j} className={j === q.correctOptionIndex ? 'font-semibold' : 'text-brand-text-muted'}>{String.fromCharCode(65 + j)}. {o}{j === q.correctOptionIndex ? ' ✓' : ''}</li>)}</ul>
                    {q.explanation && <p className="mt-1 text-sm text-brand-text-muted">{q.explanation}</p>}
                  </li>))}</ol>
              </div>))}
          </section>
        )}
      </article>
    </div>,
    document.body,
  );
};
