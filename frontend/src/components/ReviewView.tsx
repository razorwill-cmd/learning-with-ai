import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { messageOf } from '../lib/attempt';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { LoadingSpinner } from './LoadingSpinner';
import { PageHeader } from './Page';
import { FlashcardsPanel } from './FlashcardsPanel';
import { StreakTag } from './Streak';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';

type UnifiedItem =
  | { kind: 'quiz'; key: string; card: db.ReviewCard }
  | { kind: 'flashcard'; key: string; card: db.Flashcard };

const when = (at: number): string => {
  const now = Date.now();
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? 'later today' : days === 1 ? 'tomorrow' : `in ${days} days`;
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const ReviewView: React.FC<{ onChange: () => void; onBack: () => void }> = ({ onChange, onBack }) => {
  const [session, setSession] = useState<db.Review | null>(null);
  const [queue, setQueue] = useState<db.ReviewCard[]>([]);
  const [missed, setMissed] = useState<Set<string>>(new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  const [result, setResult] = useState<db.ReviewResult | null>(null);
  const [error, setError] = useState('');
  const [isBusy, setBusy] = useState(false);
  const [mode, setMode] = useState<'today' | 'quiz' | 'flashcards'>('today');
  const [dueFlashcards, setDueFlashcards] = useState<db.Flashcard[]>([]);
  const [totalFlashcards, setTotalFlashcards] = useState(0);
  const [unifiedQueue, setUnifiedQueue] = useState<UnifiedItem[]>([]);
  const [unifiedTotal, setUnifiedTotal] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const navigate = useNavigate();
  const nextRef = useRef<HTMLButtonElement>(null);
  // ?weak=1: practise just the weak spots (answers before they're due don't change the schedule).
  const weak = new URLSearchParams(useLocation().search).get('weak') === '1';
  const title = weak ? 'Practice weak spots' : 'Review';

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setError('');
    setSession(null);
    try {
      const [fresh, fc] = await Promise.all([
        db.getReview(weak),
        weak ? Promise.resolve({ cards: [] as db.Flashcard[] }) : db.getFlashcards().catch(() => ({ cards: [] as db.Flashcard[] })),
      ]);
      if (loadSeq.current !== seq) return;
      const now = Date.now();
      const dueFc = fc.cards.filter(c => c.dueAt <= now);
      setSession(fresh);
      setQueue(fresh.cards);
      setDueFlashcards(dueFc);
      setTotalFlashcards(fc.cards.length);
      const mixed: UnifiedItem[] = [];
      const maxLen = Math.max(fresh.cards.length, dueFc.length);
      for (let i = 0; i < maxLen; i++) {
        if (fresh.cards[i]) mixed.push({ kind: 'quiz', key: `q:${fresh.cards[i].moduleId}:${fresh.cards[i].position}`, card: fresh.cards[i] });
        if (dueFc[i]) mixed.push({ kind: 'flashcard', key: `f:${dueFc[i].id}`, card: dueFc[i] });
      }
      setUnifiedQueue(mixed);
      setUnifiedTotal(mixed.length);
      setMissed(new Set());
      setChosen(null);
      setResult(null);
      setFlipped(false);
    } catch (e) {
      if (loadSeq.current !== seq) return;
      setError(messageOf(e, 'Your review could not be loaded.'));
    }
  }, [weak]);
  useEffect(() => { load(); }, [load]);

  const activeUnified = !weak && mode === 'today';
  const unifiedItem = unifiedQueue[0];
  const card = activeUnified ? (unifiedItem?.kind === 'quiz' ? unifiedItem.card : undefined) : queue[0];
  const id = (c: db.ReviewCard) => `${c.moduleId}:${c.position}`;

  const answer = async (option: string) => {
    if (!card || isBusy || result) return;
    setBusy(true);
    setChosen(option);
    setError('');
    try {
      const r = await db.answerReview(card, option);
      setResult(r);
      if (!r.correct) setMissed(prev => new Set(prev).add(id(card)));
      onChange();
    } catch (e) {
      setChosen(null);
      setError(messageOf(e, 'Your answer could not be checked. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const answerFlashcard = async (fc: db.Flashcard, knew: boolean) => {
    if (isBusy) return;
    setBusy(true);
    setError('');
    try {
      await db.reviewFlashcard(fc.id, knew);
      setUnifiedQueue(prev => (knew ? prev.slice(1) : [...prev.slice(1), prev[0]]));
      setFlipped(false);
      onChange();
    } catch (e) {
      setError(messageOf(e, 'Your answer could not be saved.'));
    } finally {
      setBusy(false);
    }
  };

  // A missed question comes back at the end of the session until it is right.
  const next = () => {
    if (!result) return;
    if (activeUnified) {
      setUnifiedQueue(prev => (result.correct ? prev.slice(1) : [...prev.slice(1), prev[0]]));
    } else {
      setQueue(prev => (result.correct ? prev.slice(1) : [...prev.slice(1), prev[0]]));
    }
    setChosen(null);
    setResult(null);
  };
  const skip = () => {
    if (activeUnified) setUnifiedQueue(prev => prev.slice(1));
    else setQueue(prev => prev.slice(1));
    setError('');
    setFlipped(false);
  };

  useEffect(() => { if (result) nextRef.current?.focus(); }, [result]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('input, textarea, select'))) return;
      if (activeUnified && unifiedItem?.kind === 'flashcard') {
        if (e.code === 'Space' && !flipped) { e.preventDefault(); setFlipped(true); }
        else if (flipped && e.key === '1') { e.preventDefault(); answerFlashcard(unifiedItem.card, false); }
        else if (flipped && e.key === '2') { e.preventDefault(); answerFlashcard(unifiedItem.card, true); }
        return;
      }
      if (result && (e.code === 'Space' || e.key === 'Enter')) { e.preventDefault(); next(); return; }
      const option = card?.options[Number(e.key) - 1];
      if (option && !result) { e.preventDefault(); answer(option); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const modeTabs = !weak && (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div className="inline-flex gap-0.5 rounded-lg bg-brand-surface-light p-0.5">
        {([
          ['today', `Today's review${session ? ` (${session.cards.length + dueFlashcards.length})` : ''}`],
          ['quiz', 'Quiz questions'],
          ['flashcards', 'Flashcards'],
        ] as const).map(([m, label]) => (
          <button key={m} onClick={() => setMode(m)} className={`rounded-md px-3.5 py-1 text-sm transition ${mode === m ? 'border border-brand-border bg-brand-surface font-semibold text-brand-text shadow-sm' : 'border border-transparent text-brand-text-muted hover:text-brand-text'}`}>{label}</button>
        ))}
      </div>
      <StreakTag />
    </div>
  );

  if (!weak && mode === 'flashcards') {
    return (
      <div className="page">
        <PageHeader title="Review" onBack={onBack} />
        {modeTabs}
        <FlashcardsPanel />
      </div>
    );
  }

  if (!session) return <div className="page"><PageHeader title={title} onBack={onBack} />{modeTabs}{error ? <div className="space-y-4"><p className="notice-bad">{error}</p><button className="btn-primary" onClick={load}>Try again</button></div> : <LoadingSpinner />}</div>;

  if (activeUnified && unifiedItem?.kind === 'flashcard') {
    const fc = unifiedItem.card;
    const remaining = new Set(unifiedQueue.map(x => x.key)).size;
    const cleared = Math.max(0, unifiedTotal - remaining);
    return (
      <div className="page">
        <PageHeader title={title} intro={`${plural(remaining, 'item')} left in today's session`} onBack={onBack} />
        {modeTabs}
        <div className="card overflow-hidden">
          <div className="h-1.5 bg-brand-text/10" role="progressbar" aria-valuenow={cleared} aria-valuemin={0} aria-valuemax={Math.max(1, unifiedTotal)} aria-label="Review progress"><div className="h-full bg-brand-gold transition-all" style={{ width: `${(cleared / Math.max(1, unifiedTotal)) * 100}%` }} /></div>
          <div className="p-6 sm:p-9">
          <span className="inline-block rounded-full border border-brand-border bg-brand-text/[.04] px-2.5 py-0.5 text-xs text-brand-text-muted">Flashcard</span>
          <button onClick={() => setFlipped(f => !f)} className="mt-3 block w-full text-left focus:outline-none">
            <p className="text-xs uppercase tracking-wide text-brand-text-muted">{flipped ? 'Back (click to flip)' : 'Front (click or press Space to reveal)'}</p>
            <p className="mt-3 whitespace-pre-wrap text-2xl font-semibold leading-snug">{flipped ? fc.back : fc.front}</p>
          </button>
          {error && <p className="notice-bad mt-4" role="alert">{error}</p>}
          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-brand-border pt-5">
            <div className="flex flex-wrap items-center gap-3">
              {!flipped
                ? <button onClick={() => setFlipped(true)} className="btn-primary">Show answer</button>
                : <>
                    <button disabled={isBusy} onClick={() => answerFlashcard(fc, false)} className="btn-quiet">1 · Still learning</button>
                    <button disabled={isBusy} onClick={() => answerFlashcard(fc, true)} className="btn-primary">2 · Got it</button>
                  </>}
            </div>
            <span className="text-xs text-brand-text-muted">{flipped ? 'Keys: 1 or 2' : 'Key: Space'}</span>
          </div>
          </div>
        </div>
      </div>
    );
  }

  if (!card) {
    const done = activeUnified ? unifiedTotal : session.cards.length;
    const first = Math.max(0, done - missed.size);
    const hasAnything = session.total > 0 || totalFlashcards > 0;
    return (
      <div className="page">
        <PageHeader title={title} onBack={onBack} />
        {modeTabs}
        <div className="card p-8 sm:p-10">
          <h2 className="text-3xl font-semibold tracking-tight">{done ? 'Review finished' : hasAnything ? 'Nothing to review right now' : 'Your review starts with a quiz or flashcard'}</h2>
          <p className="mt-2 max-w-[60ch] text-brand-text-muted">
            {done ? `Great session — you cleared ${plural(done, 'item')} (${first} straight away).${weak ? ' Practice doesn’t change when Review brings these back.' : missed.size ? ` ${plural(missed.size, 'question')} you missed will come back tomorrow.` : ''}`
              : hasAnything ? `${plural(session.total, 'quiz question')} and ${plural(totalFlashcards, 'flashcard')} in your review.${session.nextAt ? ` Next quiz question due ${when(session.nextAt)}.` : ''}`
              : 'Take a module quiz or save a flashcard from a lesson and it will come back here just before you would forget it.'}
          </p>
          <div className="mt-7 flex flex-wrap gap-2">
            {done > 0 && session.due > session.cards.length && <button className="btn-primary" onClick={load}>Keep going ({session.due - session.cards.length} left)</button>}
            {weak
              ? <button className="btn-primary" onClick={() => navigate(paths.weakSpots)}>Back to weak spots</button>
              : <button className={done > 0 && session.due > session.cards.length ? 'btn-quiet' : 'btn-primary'} onClick={() => navigate(paths.home)}>Go to dashboard</button>}
          </div>
        </div>
      </div>
    );
  }

  const total = activeUnified ? unifiedTotal : session.cards.length;
  const remaining = activeUnified ? new Set(unifiedQueue.map(x => x.key)).size : new Set(queue.map(id)).size;
  const cleared = Math.max(0, total - remaining);
  return (
    <div className="page">
      <PageHeader title={title} intro={missed.has(id(card)) && !result ? 'Try this one again' : `${plural(remaining, activeUnified ? 'item' : 'question')} left`} onBack={onBack} />
      {modeTabs}
      <div className="card overflow-hidden">
        <div className="h-1.5 bg-brand-text/10" role="progressbar" aria-valuenow={cleared} aria-valuemin={0} aria-valuemax={Math.max(1, total)} aria-label="Review progress"><div className="h-full bg-brand-gold transition-all" style={{ width: `${(cleared / Math.max(1, total)) * 100}%` }} /></div>
        <div className="p-6 sm:p-9">
        {activeUnified && <span className="mb-2 inline-block rounded-full border border-brand-border bg-brand-text/[.04] px-2.5 py-0.5 text-xs text-brand-text-muted">Quiz</span>}
        <p className="text-sm text-brand-text-muted"><Link to={paths.plan(card.planId)} className="hover:text-brand-text hover:underline">{shortTitle(card.planTitle)}</Link>, {card.moduleTitle}</p>
        <h2 className="mt-2 max-w-[60ch] break-words text-2xl font-semibold leading-snug">{card.question}</h2>
        <div className="mt-6 grid gap-3 md:grid-cols-2">
          {card.options.map((option, i) => {
            const right = result && option === result.correctOption, wrong = result && option === chosen && !result.correct;
            return (
              <button key={i} disabled={Boolean(result) || isBusy} onClick={() => answer(option)} className={`flex min-w-0 items-start rounded-lg border p-4 text-left transition ${right ? 'border-brand-good bg-brand-good/20' : wrong ? 'border-brand-bad bg-brand-bad/20' : result ? 'border-brand-border opacity-60' : 'border-brand-border bg-brand-text/[.04] hover:border-brand-text/40 hover:bg-brand-text/[.07]'}`}>
                <span className="mr-3 grid h-7 w-7 flex-shrink-0 place-items-center rounded-full bg-brand-text/10 text-sm">{right ? <CheckIcon className="h-4 w-4" /> : wrong ? <XMarkIcon className="h-4 w-4" /> : i + 1}</span><span className="min-w-0 break-words">{option}</span>
              </button>
            );
          })}
        </div>
        {error && <div className="mt-5 flex flex-wrap items-center gap-3"><p className="notice-bad" role="alert">{error}</p><button className="btn-quiet" onClick={skip}>Skip this one</button></div>}
        {result && (
          <div className={`mt-5 rounded-xl p-5 ${result.correct ? 'bg-brand-good/10' : 'bg-brand-bad/10'}`} aria-live="polite">
            <p className={`flex items-center gap-2 font-medium ${result.correct ? 'text-brand-good' : 'text-brand-bad'}`}>{result.correct ? <CheckIcon className="h-5 w-5" /> : <XMarkIcon className="h-5 w-5" />}{result.correct ? `Correct. Back ${when(result.nextAt)}.` : 'Not quite. You will see it again shortly.'}</p>
            {result.explanation && <p className="mt-2 max-w-[75ch] break-words">{result.explanation}</p>}
          </div>
        )}
        <div className="mt-6 flex items-center justify-between gap-4"><p className="hidden text-sm text-brand-text-muted sm:block">{result ? 'Press Enter to continue' : `Press 1 to ${card.options.length} to answer`}</p>{result && <button ref={nextRef} className="btn-primary ml-auto px-7 py-3" onClick={next}>{queue.length === 1 && result.correct ? 'Finish' : 'Next'}</button>}</div>
        </div>
      </div>
    </div>
  );
};
