import React, { useEffect, useRef, useState } from 'react';
import { Sheet, SheetContent, SheetTitle } from '@/src/components/ui/sheet';
import { FormattedCodePart as ContentPart } from '../types';
import { LightBulbIcon } from './icons/LightBulbIcon';
import { ListIcon } from './icons/ListIcon';
import { PencilIcon } from './icons/PencilIcon';
import { XIcon } from './icons/XIcon';
import { RailDot, RailLine } from './Rail';
import { scrollBehavior } from '../lib/motion';
import { Button } from '@/src/components/ui/button';
import { ArrowUp, ClipboardCheck, ListTree, Search } from 'lucide-react';
import { Input } from './ui/input';
import { Progress } from '@/src/components/ui/progress';

// Practice and example headings belong to the section before them.
const PRACTICE = /^(pause and think|try it( yourself)?|worked example|check your understanding|quick check|your turn)\b/i;
// Only a prefix followed by a colon or dash is replaced by the icon: "Try it now" keeps its words.
const PREFIX = new RegExp(PRACTICE.source + String.raw`\s*[:.\-–—]\s*`, 'i');
const THINK = /^(pause and think|check your understanding|quick check)/i;

interface Practice { i: number; prefix: string; rest: string; think: boolean }
interface Section { i: number; title: string; practice: Practice[] }

// The prefix ("Worked example:") becomes an icon on screen; screen readers still hear it.
const practiceOf = (i: number, title: string): Practice => {
  const prefix = title.match(PREFIX)?.[0] || '', rest = title.slice(prefix.length).trim();
  return rest ? { i, prefix, rest, think: THINK.test(title) } : { i, prefix: '', rest: title, think: THINK.test(title) };
};

export const sectionsOf = (parts: ContentPart[]): Section[] => {
  const out: Section[] = [];
  parts.forEach((p, i) => {
    // Only explanation parts show their heading and can be jumped to.
    const title = p?.type === 'explanation' && typeof p.header === 'string' ? p.header.trim() : '';
    if (!title) return;
    if (PRACTICE.test(title) && out.length) out[out.length - 1].practice.push(practiceOf(i, title));
    else out.push({ i, title, practice: [] });
  });
  return out;
};

export interface Contents { sections: Section[]; reading: number | null; at: number; jump: (i: number) => void }

// The lesson's sections and the entry being read: while Listen reads aloud, the one holding the passage being read
// (the voice moves on before the page scrolls); otherwise the last heading above the top third of the screen.
// "Read" means scrolled (or listened) past; nothing is saved.
export const useContents = (parts: ContentPart[], lessonId: string): Contents => {
  const sections = sectionsOf(parts);
  const ids = sections.flatMap(s => [s.i, ...s.practice.map(p => p.i)]);
  const [reading, setReading] = useState<number | null>(null);
  useEffect(() => {
    if (sections.length < 2) return;
    const startOf = (i: number) => document.getElementById(`part-${i}`);
    const voiced = (): number | null => {
      const el = document.querySelector('[data-reading]');
      if (!el) return null;
      let at = ids[0];
      for (const i of ids) { const start = startOf(i); if (start && (start === el || start.contains(el) || start.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) at = i; }
      return at;
    };
    const update = () => {
      const heard = voiced();
      if (heard !== null) { setReading(heard); return; }
      let at = ids[0];
      for (const i of ids) { const el = startOf(i); if (el && el.getBoundingClientRect().top < window.innerHeight / 3) at = i; }
      setReading(at);
    };
    update();
    document.addEventListener('scroll', update, { capture: true, passive: true });
    window.addEventListener('resize', update);
    const voice = new MutationObserver(update); // Listen marks the passage it is reading with data-reading
    voice.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-reading'] });
    return () => { document.removeEventListener('scroll', update, { capture: true }); window.removeEventListener('resize', update); voice.disconnect(); };
  }, [lessonId, ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = Math.max(0, sections.findIndex(s => s.i === reading || s.practice.some(p => p.i === reading)));
  const jump = (i: number) => document.getElementById(`part-${i}`)?.scrollIntoView({ behavior: scrollBehavior() });
  return { sections, reading, at, jump };
};

const activities = (n: number) => `, ${n} ${n === 1 ? 'activity' : 'activities'}`;

// "On this page" with "N of M" and a thin bar.
const Header: React.FC<{ c: Contents }> = ({ c }) => (
  <div className="min-w-0 flex-1">
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="flex items-center gap-2 font-semibold"><ListTree className="size-4 text-brand-gold-text" />On this page</h2>
      <p className="shrink-0 text-sm font-semibold tabular-nums text-brand-gold-text"><span className="sr-only">Section </span>{c.at + 1} of {c.sections.length}</p>
    </div>
    <Progress value={((c.at + 1) / c.sections.length) * 100} className="mt-3 h-1.5" aria-hidden="true" />
  </div>
);

// The sections on a rail, with the practice items of the section being read. The entry being read stays in view,
// and the edges fade only when the list has more than it can show.
const Entries: React.FC<{ c: Contents; on: 'page' | 'panel'; onPick: (i: number) => void; className?: string }> = ({ c, on, onPick, className = '' }) => {
  const { sections, reading, at } = c;
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const matches = (title: string) => title.toLowerCase().includes(query);
  const [scrolls, setScrolls] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const ul = list.current;
    if (!ul) return;
    const fit = () => setScrolls(ul.scrollHeight > ul.clientHeight + 1);
    fit();
    const item = ul.querySelector<HTMLElement>(`[data-toc="${reading}"]`);
    if (item) {
      const r = item.getBoundingClientRect(), l = ul.getBoundingClientRect();
      if (r.top < l.top || r.bottom > l.bottom) ul.scrollTo({ top: ul.scrollTop + r.top - l.top - ul.clientHeight / 3 });
    }
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [reading, query, sections.length]);
  return (
    <>
    {sections.length >= 6 && <div className="relative mt-4 shrink-0">
      <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-brand-text-muted" />
      <Input type="search" value={search} aria-label="Find a section" placeholder="Find a section"
        className="pl-9" onChange={e => setSearch(e.target.value)} />
    </div>}
    <ul ref={list} className={`-mr-2 min-h-0 overflow-y-auto pr-2 ${scrolls ? 'py-2 [mask-image:linear-gradient(to_bottom,transparent,black_10px,black_calc(100%-14px),transparent)]' : ''} ${className}`}>
      {query && !sections.some(s => matches(s.title) || s.practice.some(p => matches(p.prefix + p.rest))) &&
        <li role="status" className="py-3 text-sm text-brand-text-muted">No matching sections or activities</li>}
      {sections.map((s, n) => {
        const practice = query ? s.practice.filter(p => matches(p.prefix + p.rest)) : s.practice;
        if (query && !matches(s.title) && !practice.length) return null;
        const done = n < at, current = n === at;
        return (
          <li key={s.i} className="relative">
            {!query && <RailLine first={n === 0} last={n === sections.length - 1} left="left-[13px]" size="sm" />}
            <button data-toc={s.i} aria-current={s.i === reading ? 'location' : undefined} onClick={() => { setSearch(''); onPick(s.i); }}
              className={`relative flex w-full items-start gap-2.5 rounded-lg py-1.5 pl-1.5 pr-2 text-left text-sm leading-snug ${current ? 'bg-brand-gold/10 font-semibold text-brand-gold-text' : 'text-brand-text-muted hover:bg-brand-text/5 hover:text-brand-text'}`}>
              <RailDot mark={done ? 'done' : current ? 'current' : 'todo'} on={on} />
              <span className="line-clamp-2 min-w-0 flex-1">{s.title}</span>
              {!current && s.practice.length > 0 && <span aria-hidden="true" className="mt-px flex flex-shrink-0 items-center gap-0.5 text-xs font-normal text-brand-text-muted"><PencilIcon className="h-3.5 w-3.5" />{s.practice.length}</span>}
              <span className="sr-only">{done ? ', read' : ''}{!current && s.practice.length ? activities(s.practice.length) : ''}</span>
            </button>
            {(current || query) && practice.length > 0 && (
              <ul className="mb-1 mt-0.5 space-y-0.5">
                {practice.map(p => {
                  const Icon = p.think ? LightBulbIcon : PencilIcon;
                  return (
                    <li key={p.i}>
                      <button data-toc={p.i} aria-current={p.i === reading ? 'location' : undefined} onClick={() => { setSearch(''); onPick(p.i); }}
                        className={`flex w-full items-start gap-2 rounded-md py-1 pl-[30px] pr-2 text-left text-[13px] leading-snug ${p.i === reading ? 'text-brand-text' : 'text-brand-text-muted hover:bg-brand-text/5 hover:text-brand-text'}`}>
                        <Icon className="mt-px h-4 w-4 flex-shrink-0 text-brand-gold-text" />
                        <span className="line-clamp-2 min-w-0"><span className="sr-only">{p.prefix}</span>{p.rest}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
    </>
  );
};

interface Props { parts: ContentPart[]; lessonId: string }

// The sidebar, on screens 1024 px and wider.
export const LessonContents: React.FC<Props> = ({ parts, lessonId }) => {
  const c = useContents(parts, lessonId);
  return c.sections.length < 2 ? null : (
  <aside className="card lesson-index hidden lg:flex">
    <nav className="flex min-h-0 flex-col" aria-label="On this page">
      <div className="shrink-0"><Header c={c} /></div>
      <Entries c={c} on="panel" onPick={i => {
        c.jump(i);
        document.getElementById(`part-${i}`)?.querySelector('h2')?.focus({ preventScroll: true });
      }} className="mt-3" />
    </nav>
    <div className="lesson-shortcuts">
      <Button variant="ghost" size="sm" onClick={() => {
        const check = document.getElementById('lesson-check');
        check?.scrollIntoView({ behavior: scrollBehavior() });
        check?.focus({ preventScroll: true });
      }}><ClipboardCheck />Check yourself</Button>
      <Button variant="ghost" size="sm" onClick={e => {
        const page = e.currentTarget.closest('.page');
        page?.scrollTo({ top: 0, behavior: scrollBehavior() });
        page?.querySelector('h1')?.focus({ preventScroll: true });
      }}><ArrowUp />Top</Button>
    </div>
  </aside>
  );
};

// Narrower screens: a button for the lesson's bottom bar that opens the same contents in a sheet. The sheet is
// modal like the lessons drawer: the page behind can't be reached, and Escape, a tap outside or Close shuts it and
// gives focus back to the button. Picking an entry takes focus to that section instead, so reading goes on there.
export const ContentsSheet: React.FC<Props & { open: boolean; setOpen: (open: boolean) => void }> = ({ parts, lessonId, open, setOpen }) => {
  const c = useContents(parts, lessonId);
  const button = useRef<HTMLButtonElement>(null), close = useRef<HTMLButtonElement>(null);
  const picked = useRef<number | null>(null);
  const few = c.sections.length < 2;
  useEffect(() => {
    if (!open) return;
    const back = button.current;
    // Widening past 1024 px hides the button and shows the sidebar: the sheet goes too.
    const wide = window.matchMedia('(min-width: 1024px)');
    const onWide = () => { if (wide.matches) setOpen(false); };
    wide.addEventListener('change', onWide);
    return () => {
      wide.removeEventListener('change', onWide);
      const to = picked.current === null ? null : document.getElementById(`part-${picked.current}`)?.querySelector<HTMLElement>('h2');
      picked.current = null;
      (to || (back?.getClientRects().length ? back : null))?.focus({ preventScroll: true });
    };
  }, [open, setOpen]);
  useEffect(() => { if (few) setOpen(false); }, [few, setOpen]); // the lesson changed under it (a rewrite, the other version)
  if (few) return null;
  const count = `${c.at + 1} of ${c.sections.length}`;
  return (
    <>
      <Button variant="outline" className="flex-shrink-0 px-2.5 py-1.5 tabular-nums sm:px-3 lg:hidden" ref={button} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`On this page, section ${count}`}>
        <ListIcon className="h-4 w-4" /><span aria-hidden="true" className="sm:hidden">{c.at + 1}/{c.sections.length}</span><span aria-hidden="true" className="hidden sm:inline">{count}</span>
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" aria-describedby={undefined} onOpenAutoFocus={e => { e.preventDefault(); close.current?.focus(); }} onCloseAutoFocus={e => e.preventDefault()}
          className="flex max-h-[80dvh] flex-col gap-0 rounded-t-lg px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 sm:bottom-4 sm:mx-auto sm:max-w-md sm:rounded-lg sm:border [&>button:first-child]:hidden">
          <SheetTitle className="sr-only">On this page</SheetTitle>
            <div className="flex flex-shrink-0 items-start gap-3">
              <Header c={c} />
              <Button variant="ghost" size="icon" className="text-muted-foreground -mr-2 -mt-1.5 flex-shrink-0" ref={close} type="button" onClick={() => setOpen(false)} aria-label="Close contents"><XIcon className="h-5 w-5" /></Button>
            </div>
            <Entries c={c} on="panel" onPick={i => { picked.current = i; setOpen(false); c.jump(i); }} className="mt-3" />
        </SheetContent>
      </Sheet>
    </>
  );
};
