import React, { useCallback, useEffect, useState } from 'react';
import * as db from '../services/db';
import { LoadingSpinner } from './LoadingSpinner';
import { TrashIcon } from './icons/TrashIcon';
import { notify } from './Toast';

export const FlashcardsPanel: React.FC = () => {
  const [cards, setCards] = useState<db.Flashcard[]>([]);
  const [loading, setLoading] = useState(true);
  const [flipped, setFlipped] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await db.getFlashcards();
      setCards(res.cards);
      setFlipped(false);
    } catch {
      notify('Could not load flashcards.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const now = Date.now();
  const dueCards = cards.filter(c => c.dueAt <= now);
  const current = dueCards[0];

  const answer = useCallback(async (knew: boolean) => {
    if (!current) return;
    try {
      await db.reviewFlashcard(current.id, knew);
      await load();
    } catch {
      notify('Could not save your answer.');
    }
  }, [current, load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!current || showAdd || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('input, textarea, select'))) return;
      if (e.code === 'Space' && !flipped) { e.preventDefault(); setFlipped(true); }
      else if (flipped && e.key === '1') { e.preventDefault(); answer(false); }
      else if (flipped && e.key === '2') { e.preventDefault(); answer(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, showAdd, flipped, answer]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    setSaving(true);
    try {
      await db.addFlashcard({ front: front.trim(), back: back.trim() });
      setFront(''); setBack(''); setShowAdd(false);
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

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-brand-text-muted">{dueCards.length} due · {cards.length} total</p>
        <div className="flex flex-wrap items-center gap-2">
          {cards.length > 0 && (
            <button type="button" onClick={exportAnkiCsv} className="btn-quiet">Export CSV (Anki)</button>
          )}
          <button onClick={() => setShowAdd(v => !v)} className="btn-quiet">{showAdd ? 'Cancel' : '+ Add flashcard'}</button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={create} className="card space-y-3 p-5">
          <div>
            <label className="mb-1 block text-xs text-brand-text-muted">Front (question or concept)</label>
            <input value={front} onChange={e => setFront(e.target.value)} maxLength={500} required className="field" placeholder="e.g. What is a learning rate?" />
          </div>
          <div>
            <label className="mb-1 block text-xs text-brand-text-muted">Back (answer or note)</label>
            <textarea value={back} onChange={e => setBack(e.target.value)} maxLength={2000} rows={3} required className="field" placeholder="How big each step is when updating weights during training." />
          </div>
          <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving…' : 'Save flashcard'}</button>
        </form>
      )}

      {current ? (
        <div className="card p-7 sm:p-10">
          <button onClick={() => setFlipped(f => !f)} className="w-full text-left focus:outline-none">
            <p className="text-xs uppercase tracking-wide text-brand-text-muted">{flipped ? 'Back (click to flip)' : 'Front (click to reveal answer)'}</p>
            <p className="mt-3 whitespace-pre-wrap text-xl font-medium leading-relaxed">{flipped ? current.back : current.front}</p>
          </button>
          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-brand-border pt-5">
            <div className="flex flex-wrap items-center gap-3">
              {!flipped
                ? <button onClick={() => setFlipped(true)} className="btn-primary">Show answer</button>
                : <>
                    <button onClick={() => answer(false)} className="btn-quiet">1 · Still learning</button>
                    <button onClick={() => answer(true)} className="btn-primary">2 · Got it</button>
                  </>}
            </div>
            <span className="text-xs text-brand-text-muted">{flipped ? 'Keys: 1 or 2' : 'Key: Space'}</span>
          </div>
        </div>
      ) : (
        <div className="card p-8">
          <h2 className="text-xl font-semibold">{cards.length ? 'All caught up on flashcards' : 'No flashcards yet'}</h2>
          <p className="mt-2 text-sm text-brand-text-muted">
            {cards.length ? 'Your flashcards will come back automatically as they become due.' : 'Click any key concept inside a lesson to turn it into a flashcard, or add one above.'}
          </p>
        </div>
      )}

      {cards.length > 0 && (
        <div className="card p-5">
          <h3 className="mb-3 text-sm font-medium text-brand-text-muted">All flashcards ({cards.length})</h3>
          <ul className="divide-y divide-brand-border">
            {cards.map(c => (
              <li key={c.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-brand-text">{c.front}</p>
                  <p className="mt-0.5 line-clamp-2 text-brand-text-muted">{c.back}</p>
                </div>
                <button onClick={() => remove(c.id)} className="icon-btn flex-shrink-0 hover:text-brand-bad" aria-label="Delete flashcard"><TrashIcon className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
