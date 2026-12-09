import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as db from '../services/db';
import { LoadingSpinner } from './LoadingSpinner';
import { TrashIcon } from './icons/TrashIcon';
import { SpeakerIcon } from './icons/SpeakerIcon';
import { VoiceInputButton } from './VoiceInputButton';
import { notify } from './Toast';
import { primeVoice, speakReply, stopSpeaking } from './VoiceInputButton';
import { Button } from '@/src/components/ui/button';
import { Textarea } from '@/src/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';
import { Badge } from '@/src/components/ui/badge';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';
import { Search } from 'lucide-react';

type StudyMode = 'due' | 'cram';
type DeckFilter = 'all' | 'due' | 'new' | 'learning' | 'mastered';

const stageMeta = (card: db.Flashcard) => {
  if (card.stage >= 3) return { label: 'Mastered', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' };
  if (card.stage >= 1) return { label: 'Learning', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' };
  return { label: 'New', cls: 'bg-brand-accent/15 text-brand-gold-text border-brand-accent/30' };
};

const dueLabel = (dueAt: number) => {
  const diff = dueAt - Date.now();
  if (diff <= 0) return 'Due now';
  const hrs = Math.ceil(diff / 3_600_000);
  if (hrs < 24) return `In ${hrs}h`;
  return `In ${Math.ceil(hrs / 24)}d`;
};

const speakText = (text: string) => {
  primeVoice();
  void speakReply(text);
};

export const FlashcardsPanel: React.FC = () => {
  const [cards, setCards] = useState<db.Flashcard[]>([]);
  const [loading, setLoading] = useState(true);
  const [studyMode, setStudyMode] = useState<StudyMode>('due');
  const [flipped, setFlipped] = useState(false);
  const [reversed, setReversed] = useState(false);
  const [shuffledOrder, setShuffledOrder] = useState<string[] | null>(null);
  const [cramIdx, setCramIdx] = useState(0);

  // Session stats
  const [sessionDone, setSessionDone] = useState(0);
  const [sessionRight, setSessionRight] = useState(0);
  const [streak, setStreak] = useState(0);

  // Add / Import UI
  const [showAdd, setShowAdd] = useState(false);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);

  // Deck filter & search
  const [deckFilter, setDeckFilter] = useState<DeckFilter>('all');
  const [query, setQuery] = useState('');

  const load = useCallback(async (keepFlip = false) => {
    try {
      const res = await db.getFlashcards();
      setCards(res.cards);
      if (!keepFlip) setFlipped(false);
    } catch {
      notify('Could not load flashcards.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => () => stopSpeaking(), []);

  const now = Date.now();
  const dueCards = useMemo(() => cards.filter(c => c.dueAt <= now), [cards, now]);
  const masteredCount = useMemo(() => cards.filter(c => c.stage >= 3).length, [cards]);
  const learningCount = useMemo(() => cards.filter(c => c.stage >= 1 && c.stage < 3).length, [cards]);

  const activeDeck = useMemo(() => {
    const base = studyMode === 'due' ? dueCards : cards;
    if (!shuffledOrder) return base;
    const rank = new Map(shuffledOrder.map((id, i) => [id, i]));
    return [...base].sort((a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999));
  }, [studyMode, dueCards, cards, shuffledOrder]);

  const current = studyMode === 'due' ? activeDeck[0] : activeDeck[cramIdx % Math.max(1, activeDeck.length)];
  const currentPos = studyMode === 'due' ? 1 : (cramIdx % Math.max(1, activeDeck.length)) + 1;

  const shuffleDeck = useCallback(() => {
    const ids = cards.map(c => c.id).sort(() => Math.random() - 0.5);
    setShuffledOrder(ids);
    setCramIdx(0);
    setFlipped(false);
    notify('Deck shuffled.');
  }, [cards]);

  const answer = useCallback(async (knew: boolean) => {
    if (!current) return;
    setSessionDone(n => n + 1);
    if (knew) {
      setSessionRight(n => n + 1);
      setStreak(s => s + 1);
    } else {
      setStreak(0);
    }

    if (studyMode === 'cram') {
      setFlipped(false);
      setCramIdx(i => i + 1);
      return;
    }

    try {
      await db.reviewFlashcard(current.id, knew);
      setFlipped(false);
      await load();
    } catch {
      notify('Could not save your answer.');
    }
  }, [current, studyMode, load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!current || showAdd || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('input, textarea, select'))) return;
      if (e.code === 'Space') { e.preventDefault(); setFlipped(f => !f); }
      else if (flipped && e.key === '1') { e.preventDefault(); answer(false); }
      else if (flipped && e.key === '2') { e.preventDefault(); answer(true); }
      else if (studyMode === 'cram' && e.key === 'ArrowRight') { e.preventDefault(); setFlipped(false); setCramIdx(i => i + 1); }
      else if (studyMode === 'cram' && e.key === 'ArrowLeft') { e.preventDefault(); setFlipped(false); setCramIdx(i => (i - 1 + activeDeck.length) % Math.max(1, activeDeck.length)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, showAdd, flipped, answer, studyMode, activeDeck.length]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    setSaving(true);
    try {
      await db.addFlashcard({ front: front.trim(), back: back.trim() });
      setFront('');
      setBack('');
      setShowAdd(false);
      notify('Flashcard added to your deck.');
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not add flashcard.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await db.removeFlashcard(id);
      setCards(prev => prev.filter(c => c.id !== id));
    } catch {
      notify('Could not remove flashcard.');
    }
  };

  const exportAnkiCsv = () => {
    const esc = (s: string) => `"${String(s || '').replace(/"/g, '""')}"`;
    const rows = cards.map(c => `${esc(c.front)},${esc(c.back)}`);
    const blob = new Blob([`\uFEFF${rows.join('\n')}\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'learning-with-ai-flashcards.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify(`Exported ${cards.length} flashcards for Anki.`);
  };

  const importCsv = async (file: File) => {
    setImporting(true);
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      let added = 0;
      for (const line of lines.slice(0, 100)) {
        // Basic CSV split supporting quoted commas
        const m = line.match(/^(?:"((?:[^"]|"")*)"|([^,]*)),\s*(?:"((?:[^"]|"")*)"|(.*))$/);
        if (!m) continue;
        const f = (m[1] ?? m[2] ?? '').replace(/""/g, '"').trim();
        const b = (m[3] ?? m[4] ?? '').replace(/""/g, '"').trim();
        if (!f || !b || (f.toLowerCase() === 'front' && b.toLowerCase() === 'back')) continue;
        await db.addFlashcard({ front: f.slice(0, 500), back: b.slice(0, 2000) });
        added++;
      }
      if (added > 0) {
        notify(`Imported ${added} flashcards.`);
        await load();
      } else {
        notify('No valid front,back rows found in CSV.');
      }
    } catch {
      notify('Could not import CSV.');
    } finally {
      setImporting(false);
    }
  };

  const filteredDeck = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter(c => {
      if (deckFilter === 'due' && c.dueAt > now) return false;
      if (deckFilter === 'new' && c.stage !== 0) return false;
      if (deckFilter === 'learning' && !(c.stage >= 1 && c.stage < 3)) return false;
      if (deckFilter === 'mastered' && c.stage < 3) return false;
      if (q && !`${c.front} ${c.back}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [cards, deckFilter, query, now]);

  if (loading) return <LoadingSpinner />;

  const frontText = current ? (reversed ? current.back : current.front) : '';
  const backText = current ? (reversed ? current.front : current.back) : '';
  const accuracy = sessionDone > 0 ? Math.round((sessionRight / sessionDone) * 100) : null;

  return (
    <div className="space-y-6">
      {/* 4-Stat Flashcard Mastery KPI Strip */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
          <dt className="text-xs text-brand-text-muted">Due now</dt>
          <dd className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-brand-text">{dueCards.length}</span>
            <span className="text-xs text-brand-text-muted">of {cards.length}</span>
          </dd>
        </div>
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
          <dt className="flex items-center gap-1.5 text-xs text-brand-text-muted">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> Mastered
          </dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight text-brand-text">{masteredCount}</dd>
        </div>
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
          <dt className="flex items-center gap-1.5 text-xs text-brand-text-muted">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> Learning
          </dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight text-brand-text">{learningCount}</dd>
        </div>
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
          <dt className="text-xs text-brand-text-muted">Session streak</dt>
          <dd className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-brand-gold-text">{streak}</span>
            {accuracy !== null && <span className="text-xs text-brand-text-muted">{accuracy}% acc</span>}
          </dd>
        </div>
      </dl>

      {/* Studio Mode & Deck Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup type="single" value={studyMode} variant="segmented" size="auto" className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-xs gap-0">
            <ToggleGroupItem value="due"
             
             
              onClick={() => { setStudyMode('due'); setFlipped(false); }}
              className="rounded-full px-3 py-1 font-medium"
            >
              Due queue ({dueCards.length})
            </ToggleGroupItem>
            <ToggleGroupItem value="cram"
             
             
              onClick={() => { setStudyMode('cram'); setCramIdx(0); setFlipped(false); }}
              className="rounded-full px-3 py-1 font-medium"
            >
              Cram all ({cards.length})
            </ToggleGroupItem>
          </ToggleGroup>

          {cards.length > 1 && (
            <>
              <Button variant="outline" className="px-3 py-1 text-xs" type="button" onClick={shuffleDeck}>
                Shuffle
              </Button>
              <Toggle pressed={reversed} size="auto"
               
                onClick={() => { setReversed(r => !r); setFlipped(false); }}
               
                className="rounded-full border px-3 py-1 text-xs border-brand-border text-brand-text-muted hover:text-brand-text data-[state=on]:border-brand-accent/60 data-[state=on]:bg-brand-accent/12 data-[state=on]:text-brand-gold-text"
              >
                {reversed ? 'Reversed (Back → Front)' : 'Swap sides'}
              </Toggle>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" className="cursor-pointer px-3 py-1.5 text-xs"><label>
            {importing ? 'Importing…' : 'Import CSV'}
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              disabled={importing}
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) void importCsv(f);
                e.target.value = '';
              }}
            />
          </label></Button>
          {cards.length > 0 && (
            <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={exportAnkiCsv}>
              Export Anki CSV
            </Button>
          )}
          <Button className="px-3.5 py-1.5 text-xs" type="button" onClick={() => setShowAdd(v => !v)}>
            {showAdd ? 'Cancel' : '+ New card'}
          </Button>
        </div>
      </div>

      {/* Add Card Form */}
      {showAdd && (
        <form onSubmit={create} className="card space-y-4 p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Create flashcard</h3>
            <VoiceInputButton
              label="Dictate front"
              onTranscript={s => setFront(prev => (prev.trim() ? `${prev.trim()} ${s}` : s))}
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-brand-text-muted">Front (question or concept)</label>
              <Textarea className="text-sm" value={front} onChange={e => setFront(e.target.value)} maxLength={500} rows={3} required placeholder="e.g. What is a learning rate?" />
            </div>
            <div>
              <label className="mb-1 block text-xs text-brand-text-muted">Back (answer or explanation)</label>
              <Textarea className="text-sm" value={back} onChange={e => setBack(e.target.value)} maxLength={2000} rows={3} required placeholder="How big each step is when updating weights during training." />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="px-4 py-1.5 text-xs" type="button" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button className="px-5 py-1.5 text-xs" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save flashcard'}</Button>
          </div>
        </form>
      )}

      {/* 3D Flip Card Stage */}
      {current ? (
        <div className="mx-auto max-w-2xl space-y-4">
          {/* Progress bar + card counter */}
          <div className="flex items-center gap-3 text-xs text-brand-text-muted">
            <span className="font-medium tabular-nums text-brand-text">
              {studyMode === 'due' ? `${dueCards.length} left in queue` : `Card ${currentPos} of ${activeDeck.length}`}
            </span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-brand-text/10">
              <div
                className="h-full rounded-full bg-brand-accent transition-all duration-300"
                style={{
                  width: `${
                    studyMode === 'due'
                      ? Math.min(100, Math.round((sessionDone / Math.max(1, sessionDone + dueCards.length)) * 100))
                      : Math.round((currentPos / Math.max(1, activeDeck.length)) * 100)
                  }%`,
                }}
              />
            </div>
            <Badge variant="outline" className={`text-[10px] font-semibold uppercase tracking-wide ${stageMeta(current).cls}`}>
              {stageMeta(current).label}
            </Badge>
          </div>

          {/* 3D Card */}
          <div className="fc-scene">
            <div
              role="button"
              tabIndex={0}
              onClick={() => setFlipped(f => !f)}
              onKeyDown={e => { if (e.key === 'Enter') setFlipped(f => !f); }}
              className={`fc-inner min-h-[260px] cursor-pointer select-none ${flipped ? 'is-flipped' : ''}`}
              aria-label={flipped ? 'Flashcard answer, click to flip to front' : 'Flashcard question, click to reveal answer'}
            >
              {/* Front Face */}
              <div className="fc-face card absolute inset-0 flex flex-col justify-between p-7 sm:p-9">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-accent">
                    {reversed ? 'Answer side · Prompt' : 'Question / Concept'}
                  </span>
                  <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="text-muted-foreground"
                    type="button"
                    onClick={e => { e.stopPropagation(); speakText(frontText); }}
                   
                    aria-label="Read card front aloud"
                  >
                    <SpeakerIcon className="h-4 w-4" />
                  </Button></TooltipTrigger><TooltipContent>Read aloud</TooltipContent></Tooltip>
                </div>
                <p className="my-auto py-4 text-center text-xl font-semibold leading-relaxed text-brand-text sm:text-2xl">
                  {frontText}
                </p>
                <p className="text-center text-xs text-brand-text-muted">Click card or press Space to flip</p>
              </div>

              {/* Back Face */}
              <div className="fc-face fc-back card absolute inset-0 flex flex-col justify-between border-brand-accent/45 bg-brand-well p-7 sm:p-9">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                    {reversed ? 'Original concept' : 'Answer'}
                  </span>
                  <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="text-muted-foreground"
                    type="button"
                    onClick={e => { e.stopPropagation(); speakText(backText); }}
                   
                    aria-label="Read card back aloud"
                  >
                    <SpeakerIcon className="h-4 w-4" />
                  </Button></TooltipTrigger><TooltipContent>Read aloud</TooltipContent></Tooltip>
                </div>
                <p className="my-auto whitespace-pre-wrap py-4 text-center text-lg leading-relaxed text-brand-text sm:text-xl">
                  {backText}
                </p>
                <p className="text-center text-xs text-brand-text-muted">Rate your recall below</p>
              </div>
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {!flipped ? (
              <Button className="w-full py-3 text-sm" type="button" onClick={() => setFlipped(true)}>
                Reveal answer (Space)
              </Button>
            ) : (
              <div className="grid w-full grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => answer(false)}
                  className="rounded-xl border border-brand-bad/40 bg-brand-bad/10 px-4 py-3 text-sm font-semibold text-brand-bad transition hover:bg-brand-bad/20"
                >
                  1 · Still learning
                </button>
                <button
                  type="button"
                  onClick={() => answer(true)}
                  className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm font-semibold text-emerald-400 transition hover:bg-emerald-500/25"
                >
                  2 · Got it
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="card mx-auto max-w-2xl p-8 text-center">
          <h2 className="text-xl font-semibold">
            {cards.length ? 'All caught up on due flashcards!' : 'Build your flashcard deck'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-brand-text-muted">
            {cards.length
              ? `You’ve reviewed every due card${accuracy !== null ? ` (${accuracy}% accuracy this session)` : ''}. Want to keep drilling anyway?`
              : 'Click any key concept inside a lesson, a concept in your Knowledge Map, or a Note to turn it into a flashcard — or add one above.'}
          </p>
          {cards.length > 0 && (
            <div className="mt-5 flex justify-center gap-2">
              <Button className="px-5 py-2 text-sm"
                type="button"
                onClick={() => { setStudyMode('cram'); setCramIdx(0); setFlipped(false); }}
              >
                Practice all {cards.length} cards (Cram mode)
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Searchable Deck Library */}
      {cards.length > 0 && (
        <section className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                ['all', `All (${cards.length})`],
                ['due', `Due (${dueCards.length})`],
                ['mastered', `Mastered (${masteredCount})`],
                ['learning', `Learning (${learningCount})`],
                ['new', 'New'],
              ] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setDeckFilter(k)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                    deckFilter === k
                      ? 'border-brand-accent bg-brand-accent/15 text-brand-text'
                      : 'border-brand-border text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <InputGroup className="h-8 w-full sm:w-56"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search flashcards…"
            /></InputGroup>
          </div>

          {filteredDeck.length === 0 ? (
            <p className="py-6 text-center text-sm text-brand-text-muted">No flashcards match this filter.</p>
          ) : (
            <ul className="divide-y divide-brand-border">
              {filteredDeck.map(c => {
                const meta = stageMeta(c);
                return (
                  <li key={c.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className={`text-[10px] font-semibold uppercase ${meta.cls}`}>
                          {meta.label}
                        </Badge>
                        <span className="text-[11px] text-brand-text-muted">{dueLabel(c.dueAt)}</span>
                      </div>
                      <p className="mt-1 font-medium text-brand-text">{c.front}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-brand-text-muted">{c.back}</p>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1">
                      <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="text-muted-foreground"
                        type="button"
                        onClick={() => speakText(`${c.front}. ${c.back}`)}
                        aria-label="Read flashcard aloud"
                       
                      >
                        <SpeakerIcon className="h-4 w-4" />
                      </Button></TooltipTrigger><TooltipContent>Read aloud</TooltipContent></Tooltip>
                      <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="text-muted-foreground hover:text-brand-bad"
                        type="button"
                        onClick={() => remove(c.id)}
                        aria-label="Delete flashcard"
                       
                      >
                        <TrashIcon className="h-4 w-4" />
                      </Button></TooltipTrigger><TooltipContent>Delete</TooltipContent></Tooltip>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
};
