import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppUser, FormattedCodePart, LearningPlan } from '../types';
import { renderMarkdown } from '../lib/markdown';
import { CodeBlock } from './CodeBlock';
import { Diagram, LessonImage } from './LessonMedia';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { CheckIcon } from './icons/CheckIcon';
import { scrollBehavior } from '../lib/motion';
import { PrinterIcon } from './icons/PrinterIcon';
import { DownloadIcon } from './icons/DownloadIcon';
import { notify } from './Toast';

const md = (t: string) => ({ __html: renderMarkdown(t) });

const Done = () => (
  <>
    <CheckIcon className="ml-1.5 inline h-4 w-4 align-[-2px] text-brand-gold-text print:hidden" />
    <span className="sr-only">, finished</span>
  </>
);

const firstParagraph = (raw: string) => {
  const clean = raw
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .find(p => p && !p.startsWith('#'));
  return clean ? (clean.length > 360 ? `${clean.slice(0, 357)}…` : clean) : '';
};

const Part: React.FC<{ part: FormattedCodePart; condensed: boolean }> = ({ part, condensed }) => {
  switch (part.type) {
    case 'explanation': {
      const content = condensed ? firstParagraph(part.content || '') : part.content || '';
      if (!part.header && !content) return null;
      return (
        <section>
          {part.header && (
            <h3 className={`mb-1.5 font-semibold ${condensed ? 'mt-4 text-base' : 'mt-6 text-xl'}`}>
              {part.header}
            </h3>
          )}
          {content && (
            <div
              className={`prose max-w-none ${condensed ? 'text-sm leading-relaxed' : 'text-[15px] leading-[1.7]'}`}
              dangerouslySetInnerHTML={md(content)}
            />
          )}
        </section>
      );
    }
    case 'code':
      return <CodeBlock code={part.content || ''} lang={part.language} />;
    case 'diagram':
      return condensed ? null : (
        <div className="my-4">
          <Diagram code={part.content || ''} caption={part.caption} />
        </div>
      );
    case 'image':
      return !condensed && part.image ? (
        <div className="my-4">
          <LessonImage image={part.image} eager />
        </div>
      ) : null;
    case 'video':
      return !condensed && part.video ? (
        <p className="my-4 rounded-2xl border border-brand-border p-4 text-[15px]">
          <span className="font-semibold">Video: </span>
          {part.video.title}
          {part.video.channel && ` (${part.video.channel})`}
          <br />
          <span className="text-brand-text-muted">youtube.com/watch?v={part.video.id}</span>
          {part.content && (
            <>
              <br />
              {part.content}
            </>
          )}
        </p>
      ) : null;
    default:
      return null;
  }
};

export const CourseBook: React.FC<{ plan: LearningPlan; user: AppUser; onBack: () => void }> = ({
  plan,
  user,
  onBack,
}) => {
  const [mode, setMode] = useState<'book' | 'cheatsheet'>('book');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const before = document.title;
    document.title = mode === 'cheatsheet' ? `${plan.title} — Cheat Sheet` : plan.title;
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', esc);
    return () => {
      document.title = before;
      window.removeEventListener('keydown', esc);
    };
  }, [plan.title, mode, onBack]);

  const written = plan.modules.flatMap(m => m.lessons.filter(l => l.contentParts?.length));
  const all = plan.modules.flatMap(m => m.lessons);
  const quizzes = plan.modules.filter(m => m.quiz?.length);
  const number = useMemo(() => {
    let n = 0;
    return new Map(all.map(l => [l.id, ++n]));
  }, [all]);

  const q = search.trim().toLowerCase();
  const matchesLesson = (title: string, desc?: string, parts?: FormattedCodePart[]) => {
    if (!q) return true;
    if (title.toLowerCase().includes(q) || (desc || '').toLowerCase().includes(q)) return true;
    return Boolean(
      parts?.some(
        p =>
          (p.header || '').toLowerCase().includes(q) ||
          (p.content || '').toLowerCase().includes(q),
      ),
    );
  };

  const exportMarkdown = () => {
    const condensed = mode === 'cheatsheet';
    const lines: string[] = [
      `# ${plan.title}${condensed ? ' — Quick-Reference Cheat Sheet' : ''}`,
      '',
      `Prepared for ${user.name} · ${new Date().toLocaleDateString()}`,
      '',
    ];
    plan.modules.forEach((m, mi) => {
      const mLessons = m.lessons.filter(l => l.contentParts?.length);
      if (!mLessons.length) return;
      lines.push(`## Module ${mi + 1}: ${m.title}`, '');
      if (m.description) lines.push(m.description, '');
      mLessons.forEach(l => {
        lines.push(`### ${number.get(l.id)}. ${l.title}`, '');
        if (l.description) lines.push(`> ${l.description}`, '');
        for (const p of l.contentParts || []) {
          if (p.type === 'explanation') {
            if (p.header) lines.push(`#### ${p.header}`, '');
            const text = condensed ? firstParagraph(p.content || '') : p.content || '';
            if (text) lines.push(text, '');
          } else if (p.type === 'code' && p.content) {
            lines.push(`\`\`\`${p.language || ''}`, p.content, '```', '');
          }
        }
      });
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = plan.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'course';
    a.href = url;
    a.download = `${slug}${condensed ? '-cheatsheet' : '-book'}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(condensed ? 'Exported Cheat Sheet (.md).' : 'Exported Course Book (.md).');
  };

  const go = (id: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const to = document.getElementById(id);
    const book = e.currentTarget.closest<HTMLElement>('.book');
    const bar = book?.querySelector<HTMLElement>('.book-toolbar');
    if (!to || !book) return;
    const top =
      book.scrollTop +
      to.getBoundingClientRect().top -
      book.getBoundingClientRect().top -
      (bar?.offsetHeight || 0) -
      12;
    book.scrollTo({ top, behavior: scrollBehavior() });
    to.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  };

  const link = 'underline decoration-brand-border underline-offset-4 hover:decoration-current print:no-underline';
  const condensed = mode === 'cheatsheet';

  return createPortal(
    <div className="book paper fixed inset-0 z-50 overflow-auto bg-white">
      <div className="book-toolbar sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2.5 border-b border-brand-border bg-white/95 px-4 py-3 backdrop-blur print:hidden sm:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={onBack} className="btn-quiet px-3 py-1.5 text-xs">
            <ArrowLeftIcon className="h-4 w-4" />
            Back
          </button>
          <div className="inline-flex rounded-full border border-brand-border bg-brand-surface-light p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode('book')}
              className={`rounded-full px-3 py-1 font-medium transition ${
                mode === 'book' ? 'bg-brand-gold text-brand-ink shadow-sm' : 'text-brand-text-muted hover:text-brand-text'
              }`}
            >
              Full Book
            </button>
            <button
              type="button"
              onClick={() => setMode('cheatsheet')}
              className={`rounded-full px-3 py-1 font-medium transition ${
                mode === 'cheatsheet' ? 'bg-brand-gold text-brand-ink shadow-sm' : 'text-brand-text-muted hover:text-brand-text'
              }`}
            >
              Cheat Sheet
            </button>
          </div>
        </div>

        <input
          type="search"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search inside book…"
          className="field-sm w-44 py-1 text-xs sm:w-56"
        />

        <div className="flex items-center gap-2">
          <button type="button" onClick={exportMarkdown} className="btn-quiet px-3 py-1.5 text-xs">
            <DownloadIcon className="h-3.5 w-3.5" />
            Export .md
          </button>
          <button type="button" onClick={() => window.print()} className="btn-primary px-3.5 py-1.5 text-xs">
            <PrinterIcon className="h-3.5 w-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      <div className="mx-auto grid max-w-6xl gap-8 px-4 pb-24 pt-6 sm:px-8 lg:grid-cols-[240px_minmax(0,1fr)] print:block">
        {/* Sticky Table of Contents Sidebar (desktop, hidden on print) */}
        <aside className="hidden lg:block print:hidden">
          <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pr-2 text-xs">
            <p className="font-semibold uppercase tracking-wider text-brand-text-muted">Contents</p>
            <p className="mt-1 text-[11px] text-brand-text-muted">
              {written.length} of {all.length} lessons written
            </p>
            <ol className="mt-3 space-y-3">
              {plan.modules.map((m, i) => (
                <li key={m.id}>
                  <p className="font-semibold text-brand-text">
                    {i + 1}. {m.title}
                  </p>
                  <ul className="mt-1 space-y-1 pl-3">
                    {m.lessons.map(l => (
                      <li key={l.id}>
                        {l.contentParts?.length ? (
                          <a
                            href={`#book-${l.id}`}
                            onClick={go(`book-${l.id}`)}
                            className="block truncate text-brand-text-muted hover:text-brand-gold-text"
                          >
                            {number.get(l.id)}. {l.title}
                          </a>
                        ) : (
                          <span className="block truncate text-brand-text-muted/50">
                            {number.get(l.id)}. {l.title}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
              {!condensed && quizzes.length > 0 && (
                <li>
                  <a href="#book-practice" onClick={go('book-practice')} className="font-semibold text-brand-gold-text hover:underline">
                    Practice questions &amp; answers
                  </a>
                </li>
              )}
            </ol>
          </div>
        </aside>

        {/* Main Paper Article */}
        <article className="mx-auto w-full max-w-[760px]">
          <header className={`flex flex-col justify-center ${condensed ? 'py-8' : 'min-h-[70vh] py-14'}`}>
            <p className="text-sm font-semibold uppercase tracking-widest text-brand-gold-text">
              {condensed ? 'Quick-Reference Cheat Sheet' : 'Course book'}
            </p>
            <h1 className="mt-3 text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{plan.title}</h1>
            <p className="mt-5 text-base text-brand-text-muted sm:text-lg">
              {plan.modules.length} modules · {all.length} lessons
              {plan.material ? ` · built from ${plan.material}` : ''}
            </p>
            <p className="mt-10 text-sm text-brand-text-muted">
              Prepared for {user.name} ·{' '}
              {new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })} · Learning with AI
            </p>
          </header>

          {!condensed && !q && (
            <nav className="book-page py-8 lg:hidden print:block" aria-label="Contents">
              <h2 className="text-3xl font-semibold">Contents</h2>
              <ol className="mt-6 space-y-5">
                {plan.modules.map((m, i) => (
                  <li key={m.id}>
                    <p className="font-semibold">Module {i + 1}: {m.title}</p>
                    <ol className="mt-2 space-y-1 pl-5">
                      {m.lessons.map(l => (
                        <li key={l.id} className={l.contentParts?.length ? '' : 'text-brand-text-muted'}>
                          {l.contentParts?.length ? (
                            <a href={`#book-${l.id}`} onClick={go(`book-${l.id}`)} className={link}>
                              {number.get(l.id)}. {l.title}
                              {l.completed && <Done />}
                            </a>
                          ) : (
                            <>
                              {number.get(l.id)}. {l.title} (not written yet)
                              {l.completed && <Done />}
                            </>
                          )}
                        </li>
                      ))}
                    </ol>
                  </li>
                ))}
                {quizzes.length > 0 && (
                  <li>
                    <p className="font-semibold">
                      <a href="#book-practice" onClick={go('book-practice')} className={link}>
                        Practice questions and answers
                      </a>
                    </p>
                  </li>
                )}
              </ol>
            </nav>
          )}

          {plan.modules.map((m, i) => {
            const visibleLessons = m.lessons.filter(
              l => l.contentParts?.length && matchesLesson(l.title, l.description, l.contentParts),
            );
            if (!visibleLessons.length) return null;
            return (
              <section key={m.id}>
                <div className={`book-page ${condensed ? 'border-t border-brand-border py-6' : 'py-10'}`}>
                  <p className="text-xs font-semibold uppercase tracking-widest text-brand-gold-text">
                    Module {i + 1}
                  </p>
                  <h2 className={`mt-1 font-semibold leading-tight ${condensed ? 'text-2xl' : 'text-4xl'}`}>
                    {m.title}
                  </h2>
                  {m.description && <p className="mt-2 text-sm text-brand-text-muted sm:text-base">{m.description}</p>}
                </div>
                {visibleLessons.map(l => (
                  <section
                    key={l.id}
                    id={`book-${l.id}`}
                    className={`book-page ${condensed ? 'border-b border-brand-border/50 py-5' : 'py-8'}`}
                  >
                    <p className="text-xs text-brand-text-muted">Lesson {number.get(l.id)}</p>
                    <h2
                      tabIndex={-1}
                      className={`mt-1 font-semibold leading-tight outline-none ${condensed ? 'text-xl' : 'text-3xl'}`}
                    >
                      {l.title}
                    </h2>
                    {l.description && <p className="mt-2 text-sm text-brand-text-muted">{l.description}</p>}
                    <div className="mt-3">
                      {l.contentParts!.map((p, k) => (
                        <Part key={k} part={p} condensed={condensed} />
                      ))}
                    </div>
                    {!condensed && l.sources?.length ? (
                      <div className="mt-8 border-t border-brand-border pt-4 text-sm">
                        <p className="font-semibold">Sources</p>
                        <ol className="mt-2 list-decimal space-y-1 pl-5 text-brand-text-muted">
                          {l.sources.map((s, k) => (
                            <li key={k} className="[overflow-wrap:anywhere]">
                              {s.title}. {s.url}
                            </li>
                          ))}
                        </ol>
                      </div>
                    ) : null}
                  </section>
                ))}
              </section>
            );
          })}

          {!condensed && !q && quizzes.length > 0 && (
            <section id="book-practice" className="book-page py-10">
              <h2 tabIndex={-1} className="text-3xl font-semibold outline-none">
                Practice questions and answers
              </h2>
              {quizzes.map(m => (
                <div key={m.id} className="mt-8">
                  <h3 className="text-xl font-semibold">{m.title}</h3>
                  <ol className="mt-4 list-decimal space-y-5 pl-5">
                    {m.quiz!.map((item, k) => (
                      <li key={k}>
                        <p className="font-medium">{item.question}</p>
                        <ul className="mt-1 space-y-0.5">
                          {item.options.map((o, j) => (
                            <li key={j} className={j === item.correctOptionIndex ? 'font-semibold' : 'text-brand-text-muted'}>
                              {String.fromCharCode(65 + j)}. {o}
                              {j === item.correctOptionIndex ? ' ✓' : ''}
                            </li>
                          ))}
                        </ul>
                        {item.explanation && <p className="mt-1 text-sm text-brand-text-muted">{item.explanation}</p>}
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </section>
          )}
        </article>
      </div>
    </div>,
    document.body,
  );
};
