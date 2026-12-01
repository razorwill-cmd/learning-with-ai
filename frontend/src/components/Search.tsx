import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LearningPlan, Lesson, Note } from '../types';
import { Entry, Hit, buildIndex, pieces, searchIndex, termsOf } from '../lib/search';
import { holdInert } from '../lib/inert';
import { shortTitle } from '../lib/progress';
import { SearchIcon } from './icons/SearchIcon';
import { XIcon } from './icons/XIcon';

interface SearchProps {
  plans: LearningPlan[];
  notes: Note[];
  onOpenCourse: (plan: LearningPlan) => void;
  onOpenLesson: (lesson: Lesson, plan: LearningPlan) => void;
  onOpenNote: (note: Note) => void;
}

const Marked: React.FC<{ text: string; terms: string[] }> = ({ text, terms }) => (
  <>{pieces(text, terms).map((p, i) => p.hit ? <mark key={i} className="rounded-sm bg-brand-gold/20 px-px text-brand-text">{p.text}</mark> : <React.Fragment key={i}>{p.text}</React.Fragment>)}</>
);

const GROUPS = [['courses', 'Courses', 'course'], ['lessons', 'Lessons', 'lesson'], ['notes', 'Notes', 'note']] as const;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

const Dialog: React.FC<{ plans: LearningPlan[]; notes: Note[]; onClose: () => void; onPick: (e: Entry) => void }> = ({ plans, notes, onClose, onPick }) => {
  // Built only while search is open, so navigating and finishing lessons never pay for it.
  const index = useMemo(() => buildIndex(plans, notes), [plans, notes]);
  const id = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const overlay = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // On phones the on-screen keyboard covers the bottom of the page: the sheet fits what's still visible.
  const [visible, setVisible] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => setVisible(vv.height);
    fit(); vv.addEventListener('resize', fit);
    return () => vv.removeEventListener('resize', fit);
  }, []);
  const results = useMemo(() => searchIndex(index, query), [index, query]);
  const terms = useMemo(() => termsOf(query), [query]);
  const choosable = useMemo(() => (results ? [...results.courses, ...results.lessons, ...results.notes].filter(h => !h.entry.lock) : []), [results]);
  useEffect(() => setActive(0), [query]);
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [active, results]);

  useEffect(() => {
    const release = overlay.current ? holdInert(overlay.current) : () => {};
    // Escape closes search and nothing else: caught first and kept from pages that also listen for it (the book).
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => { release(); window.removeEventListener('keydown', key, true); };
  }, [onClose]);

  const keys = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return; // Enter that confirms Chinese, Japanese or Korean input isn't a pick
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (choosable.length) setActive(a => (a + (e.key === 'ArrowDown' ? 1 : -1) + choosable.length) % choosable.length);
    } else if (e.key === 'Enter' && choosable[active]) { e.preventDefault(); onPick(choosable[active].entry); }
  };
  const optionId = (h: Hit) => `${id}-${h.entry.kind}-${h.entry.key}`;
  const current = choosable[active];
  const total = results ? results.courses.length + results.lessons.length + results.notes.length : 0;

  return createPortal(
    <div ref={overlay} className="fixed inset-0 z-[60] flex items-start justify-center bg-black/30 backdrop-blur-md sm:p-4 sm:pt-[12vh]" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Search" onMouseDown={e => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); }}
        style={visible ? { maxHeight: `min(85dvh, ${Math.floor(visible) - 16}px)` } : undefined}
        className="appear flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-b-[14px] border border-brand-border bg-brand-surface text-brand-text shadow-float sm:max-w-xl sm:rounded-[14px]">
        <div className="flex items-center gap-3 border-b border-brand-border px-4 py-3">
          <SearchIcon className="h-5 w-5 flex-shrink-0 text-brand-text-muted" />
          <input autoFocus type="search" role="combobox" aria-expanded={total > 0} aria-controls={`${id}-list`} aria-activedescendant={current ? optionId(current) : undefined} aria-autocomplete="list"
            aria-label="Search courses, lessons and notes" placeholder="Search courses, lessons and notes" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={keys}
            className="min-w-0 flex-1 bg-transparent py-1 text-base outline-none placeholder:text-brand-text-muted [&::-webkit-search-cancel-button]:hidden" spellCheck={false} autoComplete="off" />
          <button type="button" onClick={onClose} aria-label="Close search" className="grid h-7 w-7 flex-shrink-0 place-items-center rounded-full bg-brand-surface-light text-brand-text-muted hover:text-brand-text"><XIcon className="h-4 w-4" /></button>
        </div>
        {/* Read out to screen readers as the results change. */}
        <p role="status" className="sr-only">{!results ? '' : total ? `${count(total + results.more.courses + results.more.lessons + results.more.notes, 'result')}${results.more.courses + results.more.lessons + results.more.notes ? `, ${total} shown; add a word to narrow it down` : ''}` : 'No matches'}</p>
        {!results ? <p className="px-3 py-6 text-center text-sm text-brand-text-muted">Search your courses, lessons and notes.</p>
          : !total ? <p className="px-3 py-6 text-center text-sm text-brand-text-muted">No matches for “{query.trim()}”.</p>
          : <div ref={list} id={`${id}-list`} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-2">
            {GROUPS.map(([k, label, one]) => results[k].length > 0 && (
              <div key={k} role="group" aria-labelledby={`${id}-${k}`} data-group={label} className="py-1">
                <h3 role="presentation" id={`${id}-${k}`} className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-brand-text-muted">{label}</h3>
                <ul role="presentation">
                  {results[k].map(h => {
                    const e = h.entry, on = h === current;
                    // A course whose match is only in the part of its title the short form leaves out shows it all.
                    const shown = e.kind === 'course' && terms.every(t => shortTitle(e.title).toLowerCase().includes(t)) ? shortTitle(e.title) : e.title;
                    return (
                      <li key={e.key} id={optionId(h)} role="option" aria-selected={on} aria-disabled={e.lock ? true : undefined}
                        onClick={e.lock ? undefined : () => onPick(e)} onMouseMove={e.lock ? undefined : () => setActive(choosable.indexOf(h))}
                        className={`rounded-lg px-3 py-2 ${e.lock ? '' : 'cursor-pointer'} ${on ? 'bg-brand-text/[.07] ring-2 ring-inset ring-brand-gold-text' : ''}`}>
                        <span className={`block truncate font-medium ${e.lock ? 'text-brand-text-muted' : ''}`}><Marked text={shown} terms={terms} /></span>
                        <span className="mt-0.5 block truncate text-sm text-brand-text-muted">{e.sub}{e.lock && <> · {e.lock}</>}</span>
                        {h.snippet && <span className="mt-1 line-clamp-2 block break-words text-sm text-brand-text-muted"><Marked text={h.snippet} terms={terms} /></span>}
                      </li>
                    );
                  })}
                </ul>
                {results.more[k] > 0 && <p role="presentation" className="px-3 pt-1 text-xs text-brand-text-muted">{count(results.more[k], `more ${one}`)}, add a word to narrow it down</p>}
              </div>
            ))}
          </div>}
      </div>
    </div>,
    document.body,
  );
};

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

// The top bar's Search button, and Ctrl+K (⌘K on a Mac) anywhere in the signed-in app. Focus goes back to
// where it was when search closes without opening anything.
export const Search: React.FC<SearchProps> = ({ plans, notes, onOpenCourse, onOpenLesson, onOpenNote }) => {
  const [open, setOpen] = useState(false);
  const isOpen = useRef(false);
  const opener = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const show = useCallback((from: HTMLElement | null) => { back.current = from; isOpen.current = true; setOpen(true); }, []);
  const close = useCallback((restore = true) => {
    isOpen.current = false; setOpen(false);
    if (!restore) return;
    const to = back.current && back.current !== document.body && document.contains(back.current) ? back.current : opener.current;
    requestAnimationFrame(() => to?.focus());
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey; // Ctrl+K stays the system's on a Mac
      // The letter K on Latin layouts (Dvorak and Colemak put it elsewhere); the K key's position on others (Cyrillic, Greek).
      const isK = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() === 'k' : e.code === 'KeyK';
      if (!mod || e.altKey || e.shiftKey || e.repeat || !isK) return;
      if (!isOpen.current && opener.current?.closest('[inert]')) return; // another pop-up holds the page
      e.preventDefault();
      if (isOpen.current) close(); else show(document.activeElement as HTMLElement | null);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [close, show]);

  const pick = (e: Entry) => {
    close(false);
    if (e.kind === 'course' && e.plan) onOpenCourse(e.plan);
    else if (e.kind === 'lesson' && e.lesson && e.plan) onOpenLesson(e.lesson, e.plan);
    else if (e.kind === 'note' && e.note) onOpenNote(e.note);
  };
  const onClose = useCallback(() => close(), [close]);

  return (
    <>
      <button ref={opener} type="button" onClick={() => show(null)} aria-label="Search" aria-haspopup="dialog" aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'} title={`Search (${isMac ? '⌘K' : 'Ctrl+K'})`}
        className="icon-btn md:flex md:w-auto md:items-center md:gap-2 md:px-3 md:text-sm">
        <SearchIcon className="h-5 w-5 md:h-4 md:w-4" /><span className="hidden md:inline">Search</span>
        <kbd className="hidden rounded border border-brand-border px-1.5 font-sans text-xs text-brand-text-muted lg:inline">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      {open && <Dialog plans={plans} notes={notes} onClose={onClose} onPick={pick} />}
    </>
  );
};
