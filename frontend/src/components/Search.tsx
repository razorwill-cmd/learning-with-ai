import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReturnFocus } from '@/src/hooks/use-return-focus';
import { Search as SearchIcon } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/src/components/ui/dialog';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/src/components/ui/command';
import { LearningPlan, Lesson, Note } from '../types';
import { Entry, buildIndex, pieces, searchIndex, termsOf } from '../lib/search';
import { shortTitle } from '../lib/progress';
import { Kbd } from '@/src/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

interface SearchProps {
  plans: LearningPlan[];
  notes: Note[];
  onOpen?: () => void;
  onOpenCourse: (plan: LearningPlan) => void;
  onOpenLesson: (lesson: Lesson, plan: LearningPlan) => void;
  onOpenNote: (note: Note) => void;
}

const Marked: React.FC<{ text: string; terms: string[] }> = ({ text, terms }) => (
  <>{pieces(text, terms).map((p, i) => p.hit ? <mark key={i} className="rounded-sm bg-primary/15 px-px text-foreground">{p.text}</mark> : <React.Fragment key={i}>{p.text}</React.Fragment>)}</>
);

const GROUPS = [['courses', 'Courses', 'course'], ['lessons', 'Lessons', 'lesson'], ['notes', 'Notes', 'note']] as const;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

const Finder: React.FC<{ plans: LearningPlan[]; notes: Note[]; onClose: () => void; onPick: (e: Entry) => void }> = ({ plans, notes, onClose, onPick }) => {
  // Built only while search is open, so navigating and finishing lessons never pay for it.
  const index = useMemo(() => buildIndex(plans, notes), [plans, notes]);
  const [query, setQuery] = useState('');
  const returnFocus = useReturnFocus();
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

  useEffect(() => {
    // Escape closes search and nothing else: caught first and kept from pages that also listen for it (the book).
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);

  const total = results ? results.courses.length + results.lessons.length + results.notes.length : 0;
  const more = results ? results.more.courses + results.more.lessons + results.more.notes : 0;

  // shadcn/ui's command palette: a Dialog holding a Command (cmdk). The app ranks the results itself, so cmdk's own
  // filter is off; cmdk gives the arrow keys, Enter, and the highlighted row.
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent aria-describedby={undefined} showCloseButton={false} onCloseAutoFocus={returnFocus} className="top-[12vh] max-w-xl translate-y-0 gap-0 overflow-hidden p-0"
        style={visible ? { maxHeight: `min(85dvh, ${Math.floor(visible) - 16}px)` } : undefined}>
        <DialogTitle className="sr-only">Search</DialogTitle>
        <Command shouldFilter={false} loop label="Search" className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]]:px-2 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 [&_[cmdk-input]]:h-12">
          <CommandInput value={query} onValueChange={setQuery} placeholder="Search courses, lessons and notes" aria-label="Search courses, lessons and notes" spellCheck={false} autoComplete="off" />
          {/* Read out to screen readers as the results change. */}
          <p role="status" className="sr-only">{!results ? '' : total ? `${count(total + more, 'result')}${more ? `, ${total} shown; add a word to narrow it down` : ''}` : 'No matches'}</p>
          <CommandList className="max-h-[min(60dvh,440px)]">
            {!results ? <p className="py-6 text-center text-sm text-muted-foreground">Search your courses, lessons and notes.</p>
              : !total ? <p className="py-6 text-center text-sm text-muted-foreground">No matches for “{query.trim()}”.</p>
              : GROUPS.map(([k, label, one]) => results[k].length > 0 && (
                <CommandGroup key={k} heading={label} data-group={label}>
                  {results[k].map(h => {
                    const e = h.entry;
                    // A course whose match is only in the part of its title the short form leaves out shows it all.
                    const shown = e.kind === 'course' && terms.every(t => shortTitle(e.title).toLowerCase().includes(t)) ? shortTitle(e.title) : e.title;
                    return (
                      <CommandItem key={e.key} value={`${e.kind}:${e.key}`} disabled={Boolean(e.lock)} onSelect={() => onPick(e)} className="flex-col items-start gap-0.5 px-2 py-2">
                        <span className={`block w-full truncate font-medium ${e.lock ? 'text-muted-foreground' : ''}`}><Marked text={shown} terms={terms} /></span>
                        <span className="block w-full truncate text-xs text-muted-foreground">{e.sub}{e.lock && <> · {e.lock}</>}</span>
                        {h.snippet && <span className="line-clamp-2 block w-full break-words text-xs text-muted-foreground"><Marked text={h.snippet} terms={terms} /></span>}
                      </CommandItem>
                    );
                  })}
                  {results.more[k] > 0 && <p className="px-2 pb-1 pt-1 text-xs text-muted-foreground">{count(results.more[k], `more ${one}`)}, add a word to narrow it down</p>}
                </CommandGroup>
              ))}
          </CommandList>
          <div className="flex items-center gap-4 border-t px-3 py-2 text-xs text-muted-foreground">
            <span className="hidden items-center gap-1 sm:flex"><Kbd>↑</Kbd><Kbd>↓</Kbd> move</span>
            <span className="hidden items-center gap-1 sm:flex"><Kbd>Enter</Kbd> open</span>
            <button type="button" onClick={onClose} className="ml-auto flex items-center gap-1 rounded-sm hover:text-foreground"><Kbd>Esc</Kbd> close</button>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
};


const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

// The top bar's Search button, and Ctrl+K (⌘K on a Mac) anywhere in the signed-in app. Focus goes back to
// where it was when search closes without opening anything.
export const Search: React.FC<SearchProps> = React.memo(({ plans, notes, onOpen, onOpenCourse, onOpenLesson, onOpenNote }) => {
  const [open, setOpen] = useState(false);
  const isOpen = useRef(false);
  const opener = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const show = useCallback((from: HTMLElement | null) => { back.current = from; isOpen.current = true; setOpen(true); onOpen?.(); }, [onOpen]);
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
      if (!isOpen.current && opener.current?.closest('[inert], [aria-hidden="true"]')) return; // another pop-up holds the page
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
      <Tooltip><TooltipTrigger asChild><button ref={opener} type="button" onClick={() => show(null)} aria-label="Search" aria-haspopup="dialog" aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
        className="inline-flex h-9 w-9 items-center justify-center gap-2 rounded-md border border-input bg-muted/50 text-sm font-normal text-muted-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground md:w-44 md:justify-start md:px-3 lg:w-56">
        <SearchIcon className="h-4 w-4 shrink-0" /><span className="hidden md:inline">Search…</span>
        <Kbd className="ml-auto hidden lg:inline-flex">{isMac ? '⌘K' : 'Ctrl K'}</Kbd>
      </button></TooltipTrigger><TooltipContent>{`Search (${isMac ? '⌘K' : 'Ctrl+K'})`}</TooltipContent></Tooltip>
      {open && <Finder plans={plans} notes={notes} onClose={onClose} onPick={pick} />}
    </>
  );
});
