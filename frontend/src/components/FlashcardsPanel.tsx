import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as db from '../services/db';
import { TrashIcon } from './icons/TrashIcon';
import { SpeakerIcon } from './icons/SpeakerIcon';
import { VoiceInputButton } from './VoiceInputButton';
import { notify } from './Toast';
import { primeVoice, speakReply, stopSpeaking } from './VoiceInputButton';
import { plural } from '../lib/studyCalendar';
import { Button } from '@/src/components/ui/button';
import { Textarea } from '@/src/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';
import { Badge } from '@/src/components/ui/badge';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';
import { Search } from 'lucide-react';

type DeckFilter = 'all' | 'due' | 'new' | 'learning' | 'mastered';

const stageMeta = (card: db.Flashcard) => {
  if (card.stage >= 3) return { label: 'Mastered', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30' };
  if (card.stage >= 1) return { label: 'Learning', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30' };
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

import { csvCell, parseFlashcardCsv } from '../lib/csv';

// Your flashcards: add, import, export, find and delete them. They are reviewed with everything else in Review.
export const FlashcardsPanel: React.FC<{ onChange?: () => void }> = ({ onChange }) => {
  const [cards, setCards] = useState<db.Flashcard[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deckFilter, setDeckFilter] = useState<DeckFilter>('all');
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      setCards((await db.getFlashcards()).cards);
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

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    setSaving(true);
    try {
      await db.addFlashcard({ front: front.trim(), back: back.trim() });
      setFront('');
      setBack('');
      setShowAdd(false);
      notify('Flashcard added. It comes up in your next review.');
      await load();
      onChange?.();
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
      onChange?.();
    } catch {
      notify('Could not remove flashcard.');
    }
  };

  const exportAnkiCsv = () => {
    const esc = (s: string) => {
      const safe = csvCell(s);
      return safe.startsWith('"') ? safe : `"${safe.replace(/"/g, '""')}"`;
    };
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
    let added = 0;
    try {
      const parsed = parseFlashcardCsv(await file.text());
      if (parsed.error) {
        notify(parsed.error);
        return;
      }
      const total = parsed.cards.length;
      const limit = 100;
      for (const card of parsed.cards.slice(0, limit)) {
        await db.addFlashcard(card);
        added++;
      }
      if (!added) {
        notify('No valid front,back rows found in CSV.');
      } else if (total > limit) {
        notify(`Imported the first ${limit} of ${total} flashcards (100 per import).`);
      } else {
        notify(`Imported ${plural(added, 'flashcard')}.`);
      }
    } catch {
      notify(added ? `Import stopped after ${plural(added, 'flashcard')}. Those cards were saved.` : 'Could not import CSV.');
    } finally {
      if (added > 0) {
        await load();
        onChange?.();
      }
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

  return (
    <section aria-label="Your flashcards" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Your flashcards</h2>
          <p className="text-sm text-brand-text-muted">{loading ? 'Loading…' : cards.length ? `${plural(cards.length, 'card')}, ${dueCards.length} ready now.` : 'Make one from a lesson, a note or the Knowledge Map, or add one here.'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" className="cursor-pointer px-3 py-1.5 text-xs"><label>
            {importing ? 'Importing…' : 'Import CSV'}
            <input
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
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


      {cards.length > 0 && (
        <div className="card p-5">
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
                    <div className="min-w-0 flex-1 break-words">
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
        </div>
      )}
    </section>
  );
};
