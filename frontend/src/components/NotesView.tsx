import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { Dropdown } from './Dropdown';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { useLocation } from 'react-router-dom';
import { PageHeader } from './Page';
import { LearningPlan, Note } from '../types';
import { HighlightsPanel } from './HighlightsPanel';
import { TrashIcon } from './icons/TrashIcon';
import { PlusIcon } from './icons/PlusIcon';
import { VoiceInputButton } from './VoiceInputButton';
import { renderMarkdown } from '../lib/markdown';
import { notify } from './Toast';
import * as db from '../services/db';
import { Button } from '@/src/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';
import { Badge } from '@/src/components/ui/badge';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';
import { Search } from 'lucide-react';

interface NotesViewProps {
  notes: Note[];
  onAddNote: (title: string, content: string) => Promise<boolean>;
  onUpdateNote: (noteId: string, updates: Partial<Note>) => void;
  onDeleteNote: (noteId: string) => void;
  onBack: () => void;
  plans: LearningPlan[];
}

const TABS = [['notes', 'Notes'], ['highlights', 'Highlights']] as const;
type Tab = typeof TABS[number][0];
type EditorMode = 'write' | 'split' | 'preview';
type SortBy = 'newest' | 'title' | 'longest';

const PIN_KEY = 'lwa:pinned-notes';

const TEMPLATES: { label: string; title: string; content: string }[] = [
  { label: 'Blank note', title: 'Untitled note', content: '' },
  {
    label: 'Lesson summary',
    title: 'Lesson Summary',
    content: '## Key Ideas\n- \n- \n\n## In My Own Words\n\n\n## Questions to Revisit\n- [ ] \n',
  },
  {
    label: 'Cornell notes',
    title: 'Cornell Notes',
    content: '## Cues & Questions\n- \n\n## Detailed Notes\n\n\n## 2-Sentence Summary\n\n',
  },
  {
    label: 'Code snippet',
    title: 'Code Reference',
    content: '## What it does\n\n\n```\n// paste code here\n```\n\n## Gotchas\n- \n',
  },
];

const loadPinned = (): Set<string> => {
  try {
    const raw = JSON.parse(localStorage.getItem(PIN_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
};

const wordCount = (text: string) => {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
};

const stripMd = (s: string) =>
  s
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const NotesView: React.FC<NotesViewProps> = ({
  notes,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onBack,
  plans,
}) => {
  const location = useLocation();
  const want = new URLSearchParams(location.search).get('note');

  const [tab, setTab] = useState<Tab>('notes');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [pinned, setPinned] = useState<Set<string>>(() => loadPinned());
  const [selectedId, setSelectedId] = useState<string | null>(() => want || notes[0]?.id || null);
  const [mode, setMode] = useState<EditorMode>('write');
  const [creating, setCreating] = useState(false);
  const [savingCard, setSavingCard] = useState(false);

  // Draft state for currently open note
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const loadedIdRef = useRef<string | null>(null);

  // A link from search (?note=<id>) opens that note once per visit (not again on every save), then its entry in the
  // list is brought into view and given focus.
  const handledVisit = useRef<string | null>(null);
  const focusEntry = useRef<string | null>(null);
  useEffect(() => {
    if (want && handledVisit.current !== location.key && notes.some(n => n.id === want)) {
      handledVisit.current = location.key;
      setTab('notes');
      setSelectedId(want);
      focusEntry.current = want;
    }
  }, [want, notes, location.key]);
  useEffect(() => {
    const id = focusEntry.current;
    if (!id || tab !== 'notes' || selectedId !== id) return;
    const entry = document.getElementById(`note-${id}`)?.querySelector<HTMLElement>('[role=button]');
    if (!entry) return;
    focusEntry.current = null;
    entry.scrollIntoView({ block: 'nearest' });
    entry.focus();
  });

  // Keep a valid note selected when notes list changes (e.g. after create/delete)
  useEffect(() => {
    if (notes.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !notes.some(n => n.id === selectedId)) {
      const newest = [...notes].sort((a, b) => b.createdAt - a.createdAt)[0];
      setSelectedId(newest?.id || null);
    }
  }, [notes, selectedId]);

  const activeNote = useMemo(
    () => notes.find(n => n.id === selectedId) || null,
    [notes, selectedId],
  );

  // Flush any pending save before switching notes
  const flushSave = useCallback(
    (noteId: string | null, title: string, content: string) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (!noteId) return;
      const orig = notes.find(n => n.id === noteId);
      if (!orig) return;
      const nextTitle = title.trim() || 'Untitled note';
      if (nextTitle !== orig.title || content !== orig.content) {
        onUpdateNote(noteId, { title: nextTitle, content });
      }
      setSaveState('saved');
    },
    [notes, onUpdateNote],
  );

  // Load selected note into editor draft
  useEffect(() => {
    if (activeNote && loadedIdRef.current !== activeNote.id) {
      loadedIdRef.current = activeNote.id;
      setDraftTitle(activeNote.title);
      setDraftContent(activeNote.content);
      setSaveState('saved');
    } else if (!activeNote) {
      loadedIdRef.current = null;
      setDraftTitle('');
      setDraftContent('');
    }
  }, [activeNote]);

  // Debounced auto-save when editing
  const scheduleSave = (nextTitle: string, nextContent: string) => {
    if (!activeNote) return;
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const id = activeNote.id;
    saveTimerRef.current = window.setTimeout(() => {
      const cleanTitle = nextTitle.trim() || 'Untitled note';
      onUpdateNote(id, { title: cleanTitle, content: nextContent });
      setSaveState('saved');
      saveTimerRef.current = null;
    }, 550);
  };

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const selectNote = (id: string) => {
    if (id === selectedId) return;
    flushSave(selectedId, draftTitle, draftContent);
    setSelectedId(id);
  };

  const togglePin = (id: string) => {
    setPinned(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem(PIN_KEY, JSON.stringify([...next]));
      } catch { /* ignore */ }
      return next;
    });
  };

  const createNoteFromTemplate = async (tpl = TEMPLATES[0]) => {
    if (creating) return;
    flushSave(selectedId, draftTitle, draftContent);
    setCreating(true);
    const prevIds = new Set(notes.map(n => n.id));
    const ok = await onAddNote(tpl.title, tpl.content);
    setCreating(false);
    if (ok) {
      setTab('notes');
      setMode('write');
      // Next render with updated `notes` will auto-pick newest if we clear selectedId
      const newestOther = notes.find(n => !prevIds.has(n.id));
      setSelectedId(newestOther ? newestOther.id : null);
    }
  };

  // Markdown toolbar insertion helper
  const insertMd = (before: string, after = '', placeholder = 'text') => {
    const el = textareaRef.current;
    if (!el || !activeNote) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = draftContent.slice(start, end) || placeholder;
    const next = draftContent.slice(0, start) + before + selected + after + draftContent.slice(end);
    setDraftContent(next);
    scheduleSave(draftTitle, next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const exportMarkdown = () => {
    if (!activeNote) return;
    const body = `# ${draftTitle || activeNote.title}\n\n${draftContent}\n`;
    const blob = new Blob([body], { type: 'text/markdown;charset=utf-8' });
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = `${(draftTitle || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(u);
  };

  const copyMarkdown = async () => {
    if (!activeNote) return;
    try {
      await navigator.clipboard.writeText(`# ${draftTitle || activeNote.title}\n\n${draftContent}`);
      notify('Note copied as Markdown.');
    } catch {
      notify('Could not copy to clipboard.');
    }
  };

  const makeFlashcard = async () => {
    if (!activeNote || savingCard) return;
    const front = (draftTitle || activeNote.title).trim();
    const back = stripMd(draftContent).slice(0, 600);
    if (!back) {
      notify('Write a few lines in the note first to turn it into a flashcard.');
      return;
    }
    setSavingCard(true);
    try {
      await db.addFlashcard({ front, back });
      notify('Added note to your flashcards.');
    } catch (e: any) {
      notify(e?.message || 'Could not create flashcard.');
    } finally {
      setSavingCard(false);
    }
  };

  // The app's own dialog asks before anything is deleted (see useNotes), so one click here is enough.
  const handleDelete = () => {
    if (!activeNote) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    onDeleteNote(activeNote.id);
  };

  const q = query.trim().toLowerCase();
  const filteredNotes = useMemo(() => {
    const list = notes.filter(
      n => !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q),
    );
    return list.sort((a, b) => {
      const pa = pinned.has(a.id) ? 1 : 0;
      const pb = pinned.has(b.id) ? 1 : 0;
      if (pa !== pb) return pb - pa;
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'longest') return wordCount(b.content) - wordCount(a.content);
      return b.createdAt - a.createdAt;
    });
  }, [notes, q, pinned, sortBy]);

  const totalWords = useMemo(
    () => notes.reduce((sum, n) => sum + wordCount(n.content), 0),
    [notes],
  );
  const pinnedCount = useMemo(
    () => notes.filter(n => pinned.has(n.id)).length,
    [notes, pinned],
  );


  const activeWords = wordCount(draftContent);
  const readMins = Math.max(1, Math.ceil(activeWords / 200));

  return (
    <div className="page space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader
          title="Notes"
          intro="Your private Markdown notebook and lesson highlights."
          onBack={onBack}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={tab} onValueChange={v => setTab(v as typeof tab)}><TabsList aria-label="Notes and highlights" className="h-auto flex-wrap justify-start">
            {TABS.map(([k, label]) => (
              <TabsTrigger value={k}
                key={k}
                id={`notes-tab-${k}`}
                aria-controls={`notes-panel-${k}`}
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList></Tabs>
          {tab === 'notes' && (
            <Button className="px-4 py-2 text-sm"
              type="button"
              disabled={creating}
              onClick={() => createNoteFromTemplate(TEMPLATES[0])}
            >
              <PlusIcon className="h-4 w-4" />
              New note
            </Button>
          )}
        </div>
      </div>

      {/* 3-stat notebook KPI strip */}
      {tab === 'notes' && (
        <dl className="grid grid-cols-3 gap-3">
          <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
            <dt className="text-xs text-brand-text-muted">Notes</dt>
            <dd className="mt-1 text-xl font-semibold tracking-tight text-brand-text">{notes.length}</dd>
          </div>
          <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
            <dt className="text-xs text-brand-text-muted">Words written</dt>
            <dd className="mt-1 text-xl font-semibold tracking-tight text-brand-text">{totalWords.toLocaleString()}</dd>
          </div>
          <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
            <dt className="text-xs text-brand-text-muted">Pinned</dt>
            <dd className="mt-1 text-xl font-semibold tracking-tight text-brand-text">{pinnedCount}</dd>
          </div>
        </dl>
      )}

      <div role="tabpanel" id={`notes-panel-${tab}`} aria-labelledby={`notes-tab-${tab}`}>
        {tab === 'notes' ? (
          notes.length === 0 ? (
            <div className="card p-8 text-center">
              <h2 className="text-xl font-semibold">Start your study notebook</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-brand-text-muted">
                Capture takeaways in Markdown, dictate ideas with your voice, export to `.md`, or turn any note into a flashcard.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                {TEMPLATES.map(tpl => (
                  <Button variant="outline" className="px-4 py-2 text-sm"
                    key={tpl.label}
                    type="button"
                    disabled={creating}
                    onClick={() => createNoteFromTemplate(tpl)}
                  >
                    + {tpl.label}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
              {/* Left Sidebar: Search, Sort, Templates, Note List */}
              <aside className="card flex flex-col overflow-hidden lg:max-h-[72vh]">
                <div className="space-y-2 border-b border-brand-border p-3">
                  <InputGroup className="h-8 w-full"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Search notes…"
                  /></InputGroup>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <Dropdown
                      aria-label="Sort notes"
                      value={sortBy}
                      onChange={e => setSortBy(e.target.value as SortBy)}
                      className="rounded-md border border-brand-border bg-brand-surface px-2 py-1 text-xs text-brand-text"
                    >
                      <option value="newest">Newest first</option>
                      <option value="title">Title A–Z</option>
                      <option value="longest">Longest first</option>
                    </Dropdown>
                    <span className="text-brand-text-muted">{filteredNotes.length} shown</span>
                  </div>
                </div>

                {/* Quick template pills */}
                <div className="flex flex-wrap gap-1 border-b border-brand-border bg-brand-surface-light/30 px-3 py-2">
                  {TEMPLATES.slice(1).map(tpl => (
                    <button
                      key={tpl.label}
                      type="button"
                      disabled={creating}
                      onClick={() => createNoteFromTemplate(tpl)}
                      className="rounded-full border border-brand-border bg-brand-surface px-2 py-0.5 text-[11px] text-brand-text-muted transition hover:border-brand-accent/50 hover:text-brand-text"
                    >
                      + {tpl.label}
                    </button>
                  ))}
                </div>

                {/* Scrollable list */}
                <ul className="flex-1 divide-y divide-brand-border overflow-y-auto">
                  {filteredNotes.length === 0 ? (
                    <li className="p-5 text-center text-xs text-brand-text-muted">No notes match “{query}”.</li>
                  ) : (
                    filteredNotes.map(note => {
                      const isSel = note.id === activeNote?.id;
                      const isPin = pinned.has(note.id);
                      const preview = stripMd(note.content) || 'Empty note';
                      const wc = wordCount(note.content);
                      return (
                        <li key={note.id} id={`note-${note.id}`}>
                          <div
                            role="button"
                            tabIndex={0}
                            aria-current={isSel || undefined}
                            onClick={() => selectNote(note.id)}
                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectNote(note.id); } }}
                            className={`group flex cursor-pointer items-start justify-between gap-2 px-3.5 py-3 transition ${
                              isSel ? 'bg-brand-accent/12' : 'hover:bg-brand-surface-light/60'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                {isPin && <Tooltip><TooltipTrigger asChild><span className="text-[11px] text-brand-gold-text">★</span></TooltipTrigger><TooltipContent>Pinned</TooltipContent></Tooltip>}
                                <p className={`truncate text-sm font-medium ${isSel ? 'text-brand-text' : 'text-brand-text/90'}`}>
                                  {note.title || 'Untitled note'}
                                </p>
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-xs text-brand-text-muted">{preview}</p>
                              <p className="mt-1 text-[11px] text-brand-text-muted/75">
                                {new Date(note.createdAt).toLocaleDateString()} · {wc} {wc === 1 ? 'word' : 'words'}
                              </p>
                            </div>
                            <Tooltip><TooltipTrigger asChild><button
                              type="button"
                              onClick={e => { e.stopPropagation(); togglePin(note.id); }}
                              aria-label={isPin ? 'Unpin note' : 'Pin note'}
                             
                              className={`rounded p-1 text-xs transition ${
                                isPin ? 'text-brand-gold-text' : 'text-brand-text-muted opacity-0 hover:text-brand-text group-hover:opacity-100'
                              }`}
                            >
                              {isPin ? '★' : '☆'}
                            </button></TooltipTrigger><TooltipContent>{isPin ? 'Unpin' : 'Pin to top'}</TooltipContent></Tooltip>
                          </div>
                        </li>
                      );
                    })
                  )}
                </ul>
              </aside>

              {/* Right Editor Workspace */}
              <section className="card flex min-h-[540px] flex-col overflow-hidden lg:max-h-[72vh]">
                {activeNote ? (
                  <>
                    {/* Editor Header: Title + Status + Actions */}
                    <div className="border-b border-brand-border px-5 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={e => {
                            setDraftTitle(e.target.value);
                            scheduleSave(e.target.value, draftContent);
                          }}
                          onKeyDown={e => {
                            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                              e.preventDefault();
                              flushSave(activeNote.id, draftTitle, draftContent);
                            }
                          }}
                          placeholder="Note title…"
                          className="min-w-0 flex-1 bg-transparent text-xl font-semibold tracking-tight text-brand-text placeholder:text-brand-text-muted focus:outline-none"
                        />
                        <div className="flex items-center gap-1.5 text-xs">
                          <Badge variant="secondary" className={`text-[11px] ${saveState === 'saving' ? 'bg-brand-accent/15 text-brand-accent' : 'text-brand-text-muted'}`}>
                            {saveState === 'saving' ? 'Saving…' : 'Saved'}
                          </Badge>
                          <Tooltip><TooltipTrigger asChild><button
                            type="button"
                            onClick={() => togglePin(activeNote.id)}
                            className={`rounded-md border px-2 py-1 transition ${
                              pinned.has(activeNote.id)
                                ? 'border-brand-gold/50 bg-brand-gold/10 text-brand-gold-text'
                                : 'border-brand-border text-brand-text-muted hover:text-brand-text'
                            }`}
                           
                          >
                            {pinned.has(activeNote.id) ? '★ Pinned' : '☆ Pin'}
                          </button></TooltipTrigger><TooltipContent>{pinned.has(activeNote.id) ? 'Unpin note' : 'Pin note'}</TooltipContent></Tooltip>
                        </div>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-brand-text-muted">
                        <span>
                          {new Date(activeNote.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                          {' · '}
                          {activeWords} {activeWords === 1 ? 'word' : 'words'}
                          {' · '}
                          ~{readMins} min read
                        </span>

                        <ToggleGroup type="single" value={String(mode)} variant="segmented" size="auto" className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-[11px] gap-0">
                          {(['write', 'split', 'preview'] as EditorMode[]).map(m => (
                            <ToggleGroupItem value={String(m)}
                             
                              key={m}
                             
                              onClick={() => setMode(m)}
                              className="rounded-full px-2.5 py-0.5 capitalize"
                            >
                              {m}
                            </ToggleGroupItem>
                          ))}
                        </ToggleGroup>
                      </div>
                    </div>

                    {/* Formatting Toolbar (shown in Write & Split modes) */}
                    {mode !== 'preview' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border bg-brand-surface-light/30 px-4 py-1.5 text-xs">
                        <div className="flex flex-wrap items-center gap-1">
                          <Tooltip><TooltipTrigger asChild><button type="button" onClick={() => insertMd('**', '**', 'bold')} className="rounded px-2 py-1 font-bold text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">B</button></TooltipTrigger><TooltipContent>Bold</TooltipContent></Tooltip>
                          <Tooltip><TooltipTrigger asChild><button type="button" onClick={() => insertMd('*', '*', 'italic')} className="rounded px-2 py-1 italic text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">I</button></TooltipTrigger><TooltipContent>Italic</TooltipContent></Tooltip>
                          <Tooltip><TooltipTrigger asChild><button type="button" onClick={() => insertMd('\n## ', '', 'Heading')} className="rounded px-2 py-1 font-semibold text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">H2</button></TooltipTrigger><TooltipContent>Heading</TooltipContent></Tooltip>
                          <Tooltip><TooltipTrigger asChild><button type="button" onClick={() => insertMd('\n- ', '', 'Item')} className="rounded px-2 py-1 text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">• List</button></TooltipTrigger><TooltipContent>Bullet list</TooltipContent></Tooltip>
                          <Tooltip><TooltipTrigger asChild><button type="button" onClick={() => insertMd('\n- [ ] ', '', 'Task')} className="rounded px-2 py-1 text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">☑ Task</button></TooltipTrigger><TooltipContent>Checklist</TooltipContent></Tooltip>
                          <Tooltip><TooltipTrigger asChild><button type="button" onClick={() => insertMd('\n> ', '', 'Quote')} className="rounded px-2 py-1 text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">“ Quote</button></TooltipTrigger><TooltipContent>Quote</TooltipContent></Tooltip>
                          <Tooltip><TooltipTrigger asChild><button type="button" onClick={() => insertMd('\n```\n', '\n```\n', 'code')} className="rounded px-2 py-1 font-mono text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">{'</>'}</button></TooltipTrigger><TooltipContent>Code block</TooltipContent></Tooltip>
                        </div>

                        <VoiceInputButton
                          label="Dictate into note"
                          onTranscript={spoken => {
                            const next = draftContent.trim() ? `${draftContent.trimEnd()} ${spoken}` : spoken;
                            setDraftContent(next);
                            scheduleSave(draftTitle, next);
                          }}
                        />
                      </div>
                    )}

                    {/* Editor / Preview Body */}
                    <div className={`flex-1 overflow-y-auto ${mode === 'split' ? 'grid divide-y divide-brand-border md:grid-cols-2 md:divide-x md:divide-y-0' : 'flex flex-col'}`}>
                      {mode !== 'preview' && (
                        <textarea
                          ref={textareaRef}
                          value={draftContent}
                          onChange={e => {
                            setDraftContent(e.target.value);
                            scheduleSave(draftTitle, e.target.value);
                          }}
                          onKeyDown={e => {
                            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                              e.preventDefault();
                              flushSave(activeNote.id, draftTitle, draftContent);
                            }
                          }}
                          placeholder="Write in Markdown… headings, checklists, code blocks, or click the mic to dictate."
                          className="min-h-[300px] w-full flex-1 resize-none bg-transparent p-5 font-mono text-[13.5px] leading-relaxed text-brand-text placeholder:text-brand-text-muted/60 focus:outline-none"
                        />
                      )}
                      {mode !== 'write' && (
                        <div className="min-h-[300px] overflow-y-auto p-5">
                          {draftContent.trim() ? (
                            <div
                              className="prose max-w-none text-[15px] leading-relaxed"
                              dangerouslySetInnerHTML={{ __html: renderMarkdown(draftContent) }}
                            />
                          ) : (
                            <p className="text-sm text-brand-text-muted">Nothing to preview yet.</p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Footer Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-border px-5 py-3 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={copyMarkdown}>
                          Copy
                        </Button>
                        <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={exportMarkdown}>
                          Export .md
                        </Button>
                        <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" disabled={savingCard} onClick={makeFlashcard}>
                          {savingCard ? 'Saving…' : '+ Flashcard'}
                        </Button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleDelete}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-brand-text-muted transition hover:bg-brand-bad/10 hover:text-brand-bad"
                          aria-label="Delete note"
                        >
                          <TrashIcon className="h-4 w-4" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-1 items-center justify-center p-8 text-sm text-brand-text-muted">
                    Select a note on the left or create a new one.
                  </div>
                )}
              </section>
            </div>
          )
        ) : (
          <HighlightsPanel plans={plans} />
        )}
      </div>
    </div>
  );
};
