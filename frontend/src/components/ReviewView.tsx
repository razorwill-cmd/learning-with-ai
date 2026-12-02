import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { messageOf } from '../lib/attempt';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { LoadingSpinner } from './LoadingSpinner';
import { PageHeader } from './Page';
import { FlashcardsPanel } from './FlashcardsPanel';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';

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
  const [mode, setMode] = useState<'quiz' | 'flashcards'>('quiz');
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
      const fresh = await db.getReview(weak);
      if (loadSeq.current !== seq) return;
      setSession(fresh);
      setQueue(fresh.cards);
      setMissed(new Set());
      setChosen(null);
      setResult(null);
    } catch (e) {
      if (loadSeq.current !== seq) return;
      setError(messageOf(e, 'Your review could not be loaded.'));
    }
  }, [weak]);
  useEffect(() => { load(); }, [load]);

  const card = queue[0];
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

  // A missed question comes back at the end of the session until it is right.
  const next = () => {
    if (!result) return;
    setQueue(prev => (result.correct ? prev.slice(1) : [...prev.slice(1), prev[0]]));
    setChosen(null);
    setResult(null);
  };
  const skip = () => { setQueue(prev => prev.slice(1)); setError(''); };

  useEffect(() => { if (result) nextRef.current?.focus(); }, [result]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('input, textarea, select'))) return;
      const option = card?.options[Number(e.key) - 1];
      if (option && !result) { e.preventDefault(); answer(option); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const modeTabs = !weak && (
    <div className="mb-5 inline-flex gap-0.5 rounded-lg bg-brand-surface-light p-0.5">
      <button onClick={() => setMode('quiz')} className={`rounded-md px-4 py-1 text-sm transition ${mode === 'quiz' ? 'border border-brand-border bg-brand-surface font-semibold text-brand-text shadow-sm' : 'border border-transparent text-brand-text-muted hover:text-brand-text'}`}>Quiz questions</button>
      <button onClick={() => setMode('flashcards')} className={`rounded-md px-4 py-1 text-sm transition ${mode === 'flashcards' ? 'border border-brand-border bg-brand-surface font-semibold text-brand-text shadow-sm' : 'border border-transparent text-brand-text-muted hover:text-brand-text'}`}>Flashcards</button>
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

  if (!card) {
    const done = session.cards.length;
    const first = done - missed.size;
    return (
      <div className="page">
        <PageHeader title={title} onBack={onBack} />
        {modeTabs}
        <div className="card p-8 sm:p-10">
          <h2 className="text-3xl font-semibold tracking-tight">{done ? 'Review finished' : session.total ? 'Nothing to review right now' : 'Your review starts with a quiz'}</h2>
          <p className="mt-2 max-w-[60ch] text-brand-text-muted">
            {done ? `You knew ${first} of ${done} straight away.${weak ? ' Practice doesn’t change when Review brings these back.' : missed.size ? ` ${plural(missed.size, 'question')} you missed will come back tomorrow.` : ''}`
              : session.total ? `${plural(session.total, 'question')} in your review. The next ${session.nextAt ? `one is due ${when(session.nextAt)}` : 'one is on its way'}.`
              : 'Take a module quiz and its questions come back here, just before you would forget them.'}
          </p>
          <div className="mt-7 flex flex-wrap gap-2">
            {done > 0 && session.due > done && <button className="btn-primary" onClick={load}>Keep going ({session.due - done} left)</button>}
            {weak
              ? <button className="btn-primary" onClick={() => navigate(paths.weakSpots)}>Back to weak spots</button>
              : <button className={done > 0 && session.due > done ? 'btn-quiet' : 'btn-primary'} onClick={() => navigate(paths.home)}>Go to dashboard</button>}
          </div>
        </div>
      </div>
    );
  }

  const total = session.cards.length;
  const cleared = total - new Set(queue.map(id)).size;
  return (
    <div className="page">
      <PageHeader title={title} intro={missed.has(id(card)) && !result ? 'Try this one again' : `${plural(new Set(queue.map(id)).size, 'question')} left`} onBack={onBack} />
      {modeTabs}
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-brand-text/10" role="progressbar" aria-valuenow={cleared} aria-valuemin={0} aria-valuemax={total} aria-label="Review progress"><div className="h-full rounded-full bg-brand-gold transition-all" style={{ width: `${(cleared / total) * 100}%` }} /></div>
      <div className="card p-6 sm:p-9">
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
  );
};
