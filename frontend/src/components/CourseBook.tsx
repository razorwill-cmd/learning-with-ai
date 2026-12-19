import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { createPortal } from 'react-dom';
import { AppUser, FormattedCodePart, LearningPlan } from '../types';
import { TextbookProse } from './TextbookProse';
import { CodeBlock } from './CodeBlock';
import { Diagram, LessonImage } from './LessonMedia';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { CheckIcon } from './icons/CheckIcon';
import { scrollBehavior } from '../lib/motion';
import { PrinterIcon } from './icons/PrinterIcon';
import { DownloadIcon } from './icons/DownloadIcon';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';
import { Search } from 'lucide-react';


type PaperTheme = 'white' | 'sepia' | 'night';
type FontScale = 'sm' | 'md' | 'lg';
type TypeFace = 'sans' | 'serif';

const PAPER_STYLES: Record<PaperTheme, { root: string; bar: string; card: string; subtle: string; vars?: React.CSSProperties }> = {
  white: {
    root: 'bg-white text-neutral-900',
    bar: 'bg-white/95 border-neutral-200',
    card: 'bg-neutral-50 border-neutral-200',
    subtle: 'text-neutral-500',
  },
  sepia: {
    root: 'bg-[#f6f0e2] text-[#2b241c]',
    bar: 'bg-[#f6f0e2]/95 border-[#dfd4bc]',
    card: 'bg-[#efe7d4]/80 border-[#dfd4bc]',
    subtle: 'text-[#6e6252]',
    vars: {
      ['--bg' as any]: '246 240 226',
      ['--well' as any]: '239 231 212',
      ['--surface' as any]: '246 240 226',
      ['--surface-2' as any]: '231 221 198',
      ['--key' as any]: '253 250 243',
      ['--border' as any]: '215 203 178',
      ['--text' as any]: '43 36 28',
      ['--muted' as any]: '108 96 80',
    },
  },
  night: {
    root: 'bg-[#17181c] text-[#ececf0]',
    bar: 'bg-[#17181c]/95 border-[#2c2e36]',
    card: 'bg-[#202228] border-[#2e3039]',
    subtle: 'text-[#9a9da8]',
    vars: {
      colorScheme: 'dark',
      ['--bg' as any]: '23 24 28',
      ['--well' as any]: '32 34 40',
      ['--surface' as any]: '32 34 40',
      ['--surface-2' as any]: '44 47 56',
      ['--key' as any]: '78 82 94',
      ['--border' as any]: '52 56 68',
      ['--text' as any]: '236 236 240',
      ['--muted' as any]: '154 157 168',
    },
  },
};

const FONT_SIZE_CLASS: Record<FontScale, { prose: string; condensed: string }> = {
  sm: { prose: 'text-[14px] leading-[1.68]', condensed: 'text-[13px] leading-relaxed' },
  md: { prose: 'text-[15.5px] leading-[1.78]', condensed: 'text-sm leading-relaxed' },
  lg: { prose: 'text-[17.5px] leading-[1.85]', condensed: 'text-[15px] leading-relaxed' },
};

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

const countWords = (parts?: FormattedCodePart[]) =>
  (parts || []).reduce((sum, p) => sum + (p.content ? p.content.trim().split(/\s+/).filter(Boolean).length : 0), 0);

const readMins = (words: number) => Math.max(1, Math.round(words / 220));

const Part: React.FC<{ part: FormattedCodePart; textbookPlanId?: string; condensed: boolean; fontScale: FontScale }> = ({
  part,
  textbookPlanId,
  condensed,
  fontScale,
}) => {
  const sizeCls = condensed ? FONT_SIZE_CLASS[fontScale].condensed : FONT_SIZE_CLASS[fontScale].prose;
  switch (part.type) {
    case 'explanation': {
      const content = condensed ? firstParagraph(part.content || '') : part.content || '';
      if (!part.header && !content) return null;
      return (
        <section>
          {part.header && (
            <h3 className={`mb-2 font-semibold tracking-tight ${condensed ? 'mt-4 text-base' : 'mt-7 text-xl'}`}>
              {part.header}
            </h3>
          )}
          {content && (
            <TextbookProse text={content} planId={textbookPlanId} className={`prose max-w-none ${sizeCls}`} />
          )}
        </section>
      );
    }
    case 'code':
      return <CodeBlock code={part.content || ''} lang={part.language} />;
    case 'diagram':
      return condensed ? null : (
        <div className="my-5">
          <Diagram code={part.content || ''} caption={part.caption} />
        </div>
      );
    case 'image':
      return !condensed && part.image ? (
        <div className="my-5">
          <LessonImage image={part.image} eager />
        </div>
      ) : null;
    case 'video':
      return !condensed && part.video ? (
        <div className="my-5 rounded-xl border border-brand-border bg-brand-well p-4 text-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">Video reference</p>
          <p className="mt-1 font-semibold">
            {part.video.title}
            {part.video.channel && <span className="font-normal text-brand-text-muted"> · {part.video.channel}</span>}
          </p>
          <p className="mt-0.5 font-mono text-xs text-brand-text-muted">youtube.com/watch?v={part.video.id}</p>
          {part.content && <p className="mt-2 text-brand-text-muted">{part.content}</p>}
        </div>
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
  const [paperTheme, setPaperTheme] = useState<PaperTheme>('white');
  const [fontScale, setFontScale] = useState<FontScale>('md');
  const [typeFace, setTypeFace] = useState<TypeFace>('sans');
  const [search, setSearch] = useState('');
  const [progress, setProgress] = useState(0);
  const [activeLessonId, setActiveLessonId] = useState<string>('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.title;
    document.title = mode === 'cheatsheet' ? `${plan.title} — Cheat Sheet` : plan.title;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Leave Escape to nested dialogs (e.g. TextbookProse PDF modal) when one is open.
      if (document.querySelector('[role="dialog"]')) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
        setSearch('');
        el.blur();
        return;
      }
      onBack();
    };
    window.addEventListener('keydown', esc);
    return () => {
      document.title = before;
      window.removeEventListener('keydown', esc);
    };
  }, [plan.title, mode, onBack]);

  const all = useMemo(() => plan.modules.flatMap(m => m.lessons), [plan.modules]);
  const written = useMemo(() => all.filter(l => l.contentParts?.length), [all]);
  const completedCount = useMemo(() => all.filter(l => l.completed).length, [all]);
  const totalWords = useMemo(() => written.reduce((s, l) => s + countWords(l.contentParts), 0), [written]);
  const totalReadMins = useMemo(() => readMins(totalWords), [totalWords]);
  const quizzes = useMemo(() => plan.modules.filter(m => m.quiz?.length), [plan.modules]);
  const number = useMemo(() => {
    let n = 0;
    return new Map(all.map(l => [l.id, ++n]));
  }, [all]);

  const nextUnread = useMemo(
    () => written.find(l => !l.completed) || written[0] || null,
    [written],
  );

  // Scroll progress + active lesson scrollspy
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const max = Math.max(1, el.scrollHeight - el.clientHeight);
        setProgress(Math.min(100, Math.max(0, Math.round((el.scrollTop / max) * 100))));

        const topOffset = el.getBoundingClientRect().top + 110;
        let current = '';
        for (const l of written) {
          const node = document.getElementById(`book-${l.id}`);
          if (node && node.getBoundingClientRect().top <= topOffset) current = l.id;
        }
        setActiveLessonId(current);
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [written, mode, search]);

  const q = search.trim().toLowerCase();
  const matchesLesson = React.useCallback((title: string, desc?: string, parts?: FormattedCodePart[]) => {
    if (!q) return true;
    if (title.toLowerCase().includes(q) || (desc || '').toLowerCase().includes(q)) return true;
    return Boolean(
      parts?.some(
        p =>
          (p.header || '').toLowerCase().includes(q) ||
          (p.content || '').toLowerCase().includes(q),
      ),
    );
  }, [q]);

  const matchedLessonCount = useMemo(
    () => written.filter(l => matchesLesson(l.title, l.description, l.contentParts)).length,
    [written, matchesLesson],
  );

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

  const scrollToId = (id: string) => {
    const to = document.getElementById(id);
    const book = scrollRef.current;
    const bar = book?.querySelector<HTMLElement>('.book-toolbar');
    if (!to || !book) return;
    const top =
      book.scrollTop +
      to.getBoundingClientRect().top -
      book.getBoundingClientRect().top -
      (bar?.offsetHeight || 0) -
      16;
    book.scrollTo({ top, behavior: scrollBehavior() });
    to.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  };

  const go = (id: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    scrollToId(id);
  };

  const link = 'underline decoration-brand-border underline-offset-4 hover:decoration-current print:no-underline';
  const condensed = mode === 'cheatsheet';
  const themeCfg = PAPER_STYLES[paperTheme];
  const completionPct = all.length ? Math.round((completedCount / all.length) * 100) : 0;

  return createPortal(
    <div
      ref={scrollRef}
      data-paper={paperTheme}
      style={themeCfg.vars}
      className={`book paper fixed inset-0 z-50 overflow-auto transition-colors duration-200 ${themeCfg.root} print:!bg-white print:!text-neutral-900`}
    >
      {/* Sticky Top Reader Toolbar */}
      <div className={`book-toolbar sticky top-0 z-20 border-b backdrop-blur-md print:hidden ${themeCfg.bar}`}>
        {/* Reading Progress Rail */}
        <Progress value={progress} className="h-[2.5px]" aria-hidden="true" />

        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-8">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" className="px-3 py-1.5 text-xs" onClick={onBack}>
              <ArrowLeftIcon className="h-4 w-4" />
              Back
            </Button>

            <ToggleGroup type="single" value={mode} variant="segmented" size="auto" className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-xs gap-0">
              <ToggleGroupItem value="book"
               
               
                onClick={() => setMode('book')}
                className="rounded-full px-3 py-1 font-medium"
              >
                Full Book
              </ToggleGroupItem>
              <ToggleGroupItem value="cheatsheet"
               
               
                onClick={() => setMode('cheatsheet')}
                className="rounded-full px-3 py-1 font-medium"
              >
                Cheat Sheet
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          {/* Search + Reading Comfort Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="h-8 w-40 sm:w-52"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search" className="text-xs"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search book…"
              />{q && <InputGroupAddon align="inline-end" className="text-[10px]">{matchedLessonCount}</InputGroupAddon>}</InputGroup>

            {/* Paper Theme Switcher */}
            <div className="hidden items-center gap-1 rounded-full border border-brand-border bg-brand-well px-1.5 py-1 sm:inline-flex" role="group" aria-label="Paper tone">
              {([
                { id: 'white', label: 'White', dot: 'bg-white border-neutral-300' },
                { id: 'sepia', label: 'Sepia', dot: 'bg-[#efe4cc] border-[#c8b896]' },
                { id: 'night', label: 'Night', dot: 'bg-[#1f2128] border-neutral-600' },
              ] as const).map(t => (
                <Tooltip key={t.id}><TooltipTrigger asChild><button
                 
                  type="button"
                 
                  onClick={() => setPaperTheme(t.id)}
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                    paperTheme === t.id ? 'bg-brand-surface text-brand-text shadow-sm' : 'text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full border ${t.dot}`} aria-hidden="true" />
                  <span className="hidden md:inline">{t.label}</span>
                </button></TooltipTrigger><TooltipContent>{`${t.label} paper`}</TooltipContent></Tooltip>
              ))}
            </div>

            {/* Typography Controls */}
            <div className="hidden items-center gap-0.5 rounded-full border border-brand-border bg-brand-well p-0.5 text-[11px] sm:inline-flex" role="group" aria-label="Typography">
              {(['sm', 'md', 'lg'] as FontScale[]).map((s, idx) => (
                <Tooltip key={s}><TooltipTrigger asChild><button
                 
                  type="button"
                  onClick={() => setFontScale(s)}
                 
                  className={`rounded-full px-2 py-0.5 font-semibold transition ${
                    fontScale === s ? 'bg-brand-surface text-brand-text shadow-sm' : 'text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  {idx === 0 ? 'A−' : idx === 1 ? 'A' : 'A+'}
                </button></TooltipTrigger><TooltipContent>{s === 'sm' ? 'Compact text' : s === 'md' ? 'Standard text' : 'Large text'}</TooltipContent></Tooltip>
              ))}
              <span className="mx-0.5 h-3 w-px bg-brand-border" aria-hidden="true" />
              <Tooltip><TooltipTrigger asChild><button
                type="button"
                onClick={() => setTypeFace(f => (f === 'sans' ? 'serif' : 'sans'))}
               
                className="rounded-full px-2 py-0.5 font-medium text-brand-text-muted transition hover:text-brand-text"
              >
                {typeFace === 'serif' ? 'Serif' : 'Sans'}
              </button></TooltipTrigger><TooltipContent>Toggle serif / sans font</TooltipContent></Tooltip>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={exportMarkdown}>
              <DownloadIcon className="h-3.5 w-3.5" />
              Export .md
            </Button>
            <Button className="px-3.5 py-1.5 text-xs" type="button" onClick={() => window.print()}>
              <PrinterIcon className="h-3.5 w-3.5" />
              Print / PDF
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-24 pt-6 sm:px-8 lg:grid-cols-[260px_minmax(0,1fr)] print:block">
        {/* Sticky Table of Contents Sidebar (desktop, hidden on print) */}
        <aside className="hidden lg:block print:hidden">
          <div className="sticky top-20 flex max-h-[calc(100vh-6rem)] flex-col overflow-hidden text-xs">
            <div className={`rounded-xl border p-3.5 ${themeCfg.card}`}>
              <div className="flex items-center justify-between">
                <p className="font-semibold uppercase tracking-wider text-brand-text-muted">Contents</p>
                <span className="tabular-nums text-[11px] font-semibold text-brand-gold-text">{progress}% read</span>
              </div>
              <Progress value={completionPct} className="mt-2 h-1.5" />
              <p className="mt-1.5 text-[11px] text-brand-text-muted">
                {written.length}/{all.length} written · {completedCount} finished · ~{totalReadMins} min
              </p>
            </div>

            <nav className="mt-4 flex-1 overflow-y-auto pr-2" aria-label="Book table of contents">
              <ol className="space-y-4">
                {plan.modules.map((m, i) => {
                  const mDone = m.lessons.filter(l => l.completed).length;
                  return (
                    <li key={m.id}>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="font-semibold text-brand-text">
                          <span className="mr-1 font-mono text-[10px] text-brand-text-muted">{String(i + 1).padStart(2, '0')}</span>
                          {m.title}
                        </p>
                        <span className="flex-shrink-0 text-[10px] tabular-nums text-brand-text-muted">
                          {mDone}/{m.lessons.length}
                        </span>
                      </div>
                      <ul className="mt-1.5 space-y-0.5 border-l border-brand-border/70 pl-2.5">
                        {m.lessons.map(l => {
                          const isActive = activeLessonId === l.id;
                          return (
                            <li key={l.id}>
                              {l.contentParts?.length ? (
                                <a
                                  href={`#book-${l.id}`}
                                  onClick={go(`book-${l.id}`)}
                                  className={`flex items-center justify-between gap-1.5 rounded-md px-2 py-1 transition ${
                                    isActive
                                      ? 'bg-brand-gold/15 font-semibold text-brand-gold-text'
                                      : 'text-brand-text-muted hover:bg-brand-well hover:text-brand-text'
                                  }`}
                                >
                                  <span className="truncate">
                                    {number.get(l.id)}. {l.title}
                                  </span>
                                  {l.completed && <CheckIcon className="h-3 w-3 flex-shrink-0 text-brand-gold-text" />}
                                </a>
                              ) : (
                                <span className="block truncate px-2 py-1 text-brand-text-muted/45">
                                  {number.get(l.id)}. {l.title}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  );
                })}
                {!condensed && quizzes.length > 0 && (
                  <li className="border-t border-brand-border pt-3">
                    <a
                      href="#book-practice"
                      onClick={go('book-practice')}
                      className="block rounded-md px-2 py-1 font-semibold text-brand-gold-text hover:bg-brand-gold/10"
                    >
                      Practice questions &amp; answers →
                    </a>
                  </li>
                )}
              </ol>
            </nav>

            {progress > 12 && (
              <button
                type="button"
                onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: scrollBehavior() })}
                className="mt-3 rounded-lg border border-brand-border px-3 py-1.5 text-[11px] font-medium text-brand-text-muted transition hover:text-brand-text"
              >
                ↑ Back to cover
              </button>
            )}
          </div>
        </aside>

        {/* Main Book Column */}
        <article
          className={`mx-auto w-full max-w-[760px] ${typeFace === 'serif' ? 'font-serif' : ''}`}
        >
          {/* Editorial Book Cover Header */}
          <header
            className={`relative flex flex-col justify-center ${
              condensed ? 'border-b border-brand-border pb-8 pt-6' : 'min-h-[62vh] border-b border-brand-border py-12'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="border border-brand-gold/40 bg-brand-gold/10 px-3 text-[11px] font-semibold uppercase tracking-widest text-brand-gold-text">
                {condensed ? 'Quick-Reference Cheat Sheet' : 'Course Book · Edition'}
              </Badge>
              {plan.material && (
                <span className="text-xs text-brand-text-muted">Built from {plan.material}</span>
              )}
            </div>

            <h1 className="mt-4 text-4xl font-semibold leading-[1.12] tracking-tight sm:text-5xl">
              {plan.title}
            </h1>

            <div className="mt-6 h-1 w-16 rounded-full bg-brand-gold/80" aria-hidden="true" />

            {/* 4-Stat Metadata Strip */}
            <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Modules', value: String(plan.modules.length) },
                { label: 'Lessons written', value: `${written.length} / ${all.length}` },
                { label: 'Est. reading time', value: totalWords ? `~${totalReadMins} min` : '—' },
                { label: 'Completed', value: `${completionPct}%` },
              ].map(stat => (
                <div key={stat.label} className={`rounded-xl border px-3.5 py-3 ${themeCfg.card}`}>
                  <dt className={`text-[10px] font-semibold uppercase tracking-wider ${themeCfg.subtle}`}>
                    {stat.label}
                  </dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">{stat.value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
              <p className={`text-sm ${themeCfg.subtle}`}>
                Prepared for <span className="font-medium text-brand-text">{user.name}</span> ·{' '}
                {new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })} · Learning with AI
              </p>
              {nextUnread && !q && (
                <Button className="px-4 py-2 text-xs print:hidden"
                  type="button"
                  onClick={() => scrollToId(`book-${nextUnread.id}`)}
                >
                  {completedCount > 0 && completedCount < written.length
                    ? `Continue: Lesson ${number.get(nextUnread.id)} →`
                    : 'Start reading →'}
                </Button>
              )}
            </div>
          </header>

          {/* Search status banner */}
          {q && (
            <div className={`mt-6 flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs print:hidden ${themeCfg.card}`}>
              <span>
                Showing <strong>{matchedLessonCount}</strong> matching {matchedLessonCount === 1 ? 'lesson' : 'lessons'} for{' '}
                <span className="font-mono font-semibold">“{search.trim()}”</span>
              </span>
              <button type="button" onClick={() => setSearch('')} className="font-semibold text-brand-gold-text hover:underline">
                Clear search
              </button>
            </div>
          )}

          {!condensed && !q && (
            <nav className="book-page py-8 lg:hidden print:block" aria-label="Contents">
              <h2 className="text-3xl font-semibold">Contents</h2>
              <ol className="mt-6 space-y-5">
                {plan.modules.map((m, i) => (
                  <li key={m.id}>
                    <p className="font-semibold">
                      Module {i + 1}: {m.title}
                    </p>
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

          {q && matchedLessonCount === 0 && (
            <div className={`mt-10 rounded-2xl border p-10 text-center ${themeCfg.card}`}>
              <p className="text-lg font-semibold">No lessons match “{search.trim()}”</p>
              <p className="mt-1 text-sm text-brand-text-muted">Try a different keyword or clear the search filter.</p>
            </div>
          )}

          {plan.modules.map((m, i) => {
            const visibleLessons = m.lessons.filter(
              l => l.contentParts?.length && matchesLesson(l.title, l.description, l.contentParts),
            );
            if (!visibleLessons.length) return null;
            return (
              <section key={m.id}>
                {/* Chapter Opener */}
                <div
                  className={`book-page ${
                    condensed ? 'border-t border-brand-border py-6' : 'mt-12 border-t-2 border-brand-border pt-10 pb-6'
                  }`}
                >
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-2xl font-bold text-brand-gold-text/80 sm:text-3xl">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <p className="text-xs font-semibold uppercase tracking-widest text-brand-gold-text">
                      Module {i + 1}
                    </p>
                  </div>
                  <h2 className={`mt-2 font-semibold leading-tight tracking-tight ${condensed ? 'text-2xl' : 'text-3xl sm:text-4xl'}`}>
                    {m.title}
                  </h2>
                  {m.description && (
                    <p className={`mt-2.5 text-sm leading-relaxed sm:text-base ${themeCfg.subtle}`}>{m.description}</p>
                  )}
                </div>

                {visibleLessons.map(l => {
                  const words = countWords(l.contentParts);
                  const mins = readMins(words);
                  return (
                    <section
                      key={l.id}
                      id={`book-${l.id}`}
                      className={`book-page ${condensed ? 'border-b border-brand-border/50 py-5' : 'border-b border-brand-border/40 py-9'}`}
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs text-brand-text-muted">
                        <span className="font-mono font-semibold uppercase tracking-wider text-brand-gold-text">
                          Lesson {number.get(l.id)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>~{mins} min read</span>
                        {l.completed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-medium text-brand-good print:hidden">
                              <CheckIcon className="h-3.5 w-3.5" />
                              Completed
                            </span>
                          </>
                        )}
                      </div>

                      <h2
                        tabIndex={-1}
                        className={`mt-1.5 font-semibold leading-tight tracking-tight outline-none ${
                          condensed ? 'text-xl' : 'text-2xl sm:text-3xl'
                        }`}
                      >
                        {l.title}
                      </h2>

                      {l.description && (
                        <p className={`mt-2 text-sm leading-relaxed ${themeCfg.subtle}`}>{l.description}</p>
                      )}

                      {l.concepts && l.concepts.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {l.concepts.slice(0, 6).map((c, ci) => (
                            <Badge variant="outline"
                              key={ci}
                              className={`text-[11px] font-medium ${themeCfg.card} ${themeCfg.subtle}`}
                            >
                              {c}
                            </Badge>
                          ))}
                        </div>
                      )}

                      <div className="mt-4">
                        {l.contentParts!.map((p, k) => (
                          <Part key={k} textbookPlanId={plan.hasMaterialPages ? plan.id : undefined} part={p} condensed={condensed} fontScale={fontScale} />
                        ))}
                      </div>

                      {!condensed && l.sources?.length ? (
                        <div className={`mt-8 rounded-xl border p-4 text-sm ${themeCfg.card}`}>
                          <p className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
                            References &amp; Sources
                          </p>
                          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs text-brand-text-muted">
                            {l.sources.map((s, k) => (
                              <li key={k} className="[overflow-wrap:anywhere]">
                                <span className="font-medium text-brand-text">{s.title}</span> —{' '}
                                {/^https?:\/\//i.test(s.url) ? (
                                  <a href={s.url} target="_blank" rel="noopener noreferrer" className={link}>
                                    {s.url}
                                  </a>
                                ) : (
                                  <span>{s.url}</span>
                                )}
                              </li>
                            ))}
                          </ol>
                        </div>
                      ) : null}
                    </section>
                  );
                })}
              </section>
            );
          })}

          {!condensed && !q && quizzes.length > 0 && (
            <section id="book-practice" className="book-page mt-12 border-t-2 border-brand-border py-10">
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-gold-text">Appendix</p>
              <h2 tabIndex={-1} className="mt-1 text-3xl font-semibold outline-none">
                Practice questions &amp; answers
              </h2>
              {quizzes.map(m => (
                <div key={m.id} className="mt-8">
                  <h3 className="text-xl font-semibold">{m.title}</h3>
                  <ol className="mt-4 space-y-4">
                    {m.quiz!.map((item, k) => (
                      <li key={k} className={`rounded-xl border p-4 ${themeCfg.card}`}>
                        <p className="font-medium">
                          <span className="mr-1.5 font-mono text-xs text-brand-gold-text">{k + 1}.</span>
                          {item.question}
                        </p>
                        <ul className="mt-2.5 space-y-1 text-sm">
                          {item.options.map((o, j) => (
                            <li
                              key={j}
                              className={
                                j === item.correctOptionIndex
                                  ? 'font-semibold text-brand-good'
                                  : 'text-brand-text-muted'
                              }
                            >
                              {String.fromCharCode(65 + j)}. {o}
                              {j === item.correctOptionIndex ? ' ✓' : ''}
                            </li>
                          ))}
                        </ul>
                        {item.explanation && (
                          <p className="mt-2.5 border-t border-brand-border/60 pt-2 text-xs leading-relaxed text-brand-text-muted">
                            {item.explanation}
                          </p>
                        )}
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
