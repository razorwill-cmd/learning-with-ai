import React, { useCallback, useEffect, useRef, useState } from 'react';
import { InlineCode } from './InlineCode';
import { Badge } from '@/src/components/ui/badge';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { messageOf } from '../lib/attempt';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { LoadingSpinner } from './LoadingSpinner';
import { PageHeader } from './Page';
import { FlashcardsPanel } from './FlashcardsPanel';
import { RemediationCard } from './RemediationCard';
import { StreakTag } from './Streak';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';
import { SpeakerIcon } from './icons/SpeakerIcon';
import { primeVoice, speakReply, stopSpeaking } from './VoiceInputButton';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

type UnifiedItem =
  | { kind: 'quiz'; key: string; card: db.ReviewCard }
  | { kind: 'flashcard'; key: string; card: db.Flashcard };

const when = (at: number): string => {
  const now = Date.now();
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? 'later today' : days === 1 ? 'tomorrow' : `in ${days} days`;
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const speakText = (text: string) => {
  primeVoice();
  void speakReply(text);
};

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

  // Live session performance metrics
  const [answeredCount, setAnsweredCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [runStreak, setRunStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);

  const navigate = useNavigate();
  const nextRef = useRef<HTMLButtonElement>(null);
  // ?weak=1: practise just the weak spots (answers before they're due don't change the schedule).
  // With &module=ID too, just that module's.
  const query = new URLSearchParams(useLocation().search);
  const weak = query.get('weak') === '1';
  const moduleId = weak ? query.get('module') ?? '' : '';
  const title = weak ? 'Practice weak spots' : 'Review';

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setError('');
    setSession(null);
    try {
      const [fresh, fc] = await Promise.all([
        db.getReview(weak, moduleId),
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
      setAnsweredCount(0);
      setCorrectCount(0);
      setRunStreak(0);
      setBestStreak(0);
    } catch (e) {
      if (loadSeq.current !== seq) return;
      setError(messageOf(e, 'Your review could not be loaded.'));
    }
  }, [weak, moduleId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => () => stopSpeaking(), []);

  const activeUnified = !weak && mode === 'today';
  const unifiedItem = unifiedQueue[0];
  const card = activeUnified ? (unifiedItem?.kind === 'quiz' ? unifiedItem.card : undefined) : queue[0];
  const id = (c: db.ReviewCard) => `${c.moduleId}:${c.position}`;

  const recordOutcome = (ok: boolean) => {
    setAnsweredCount(n => n + 1);
    if (ok) {
      setCorrectCount(n => n + 1);
      setRunStreak(s => {
        const nextS = s + 1;
        setBestStreak(b => Math.max(b, nextS));
        return nextS;
      });
    } else {
      setRunStreak(0);
    }
  };

  const answer = async (option: string) => {
    if (!card || isBusy || result) return;
    setBusy(true);
    setChosen(option);
    setError('');
    try {
      const r = await db.answerReview(card, option);
      setResult(r);
      recordOutcome(r.correct);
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
      recordOutcome(knew);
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
    setChosen(null);
    setResult(null);
    setFlipped(false);
  };

  useEffect(() => { if (result) nextRef.current?.focus(); }, [result]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('input, textarea, select'))) return;
      if (activeUnified && unifiedItem?.kind === 'flashcard') {
        if (e.code === 'Space') { e.preventDefault(); setFlipped(f => !f); }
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
      <ToggleGroup type="single" value={String(mode)} variant="segmented" size="auto" className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-xs gap-0">
        {([
          ['today', `Today's review${session ? ` (${session.cards.length + dueFlashcards.length})` : ''}`],
          ['quiz', `Quiz questions${session ? ` (${session.cards.length})` : ''}`],
          ['flashcards', `Flashcards (${totalFlashcards})`],
        ] as const).map(([m, label]) => (
          <ToggleGroupItem value={String(m)}
           
            key={m}
           
            onClick={() => setMode(m)}
            className="rounded-full px-3.5 py-1 font-medium"
          >
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className="flex items-center gap-2">
        <StreakTag />
        <Button asChild variant="outline" className="px-3 py-1 text-xs"><Link to={paths.analytics}>
          Analytics
        </Link></Button>
      </div>
    </div>
  );

  if (!weak && mode === 'flashcards') {
    return (
      <div className="page">
        <PageHeader title="Review" intro="Spaced-repetition quizzes and 3D flashcards in one place." onBack={onBack} />
        {modeTabs}
        <FlashcardsPanel />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="page">
        <PageHeader title={title} onBack={onBack} />
        {modeTabs}
        {error ? (
          <div className="space-y-4">
            <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
            <Button onClick={load}>Try again</Button>
          </div>
        ) : (
          <LoadingSpinner />
        )}
      </div>
    );
  }

  const total = activeUnified ? unifiedTotal : session.cards.length;
  const remaining = activeUnified
    ? new Set(unifiedQueue.map(x => x.key)).size
    : new Set(queue.map(id)).size;
  const cleared = Math.max(0, total - remaining);
  const accuracy = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : null;
  const estMinutes = Math.max(1, Math.ceil((remaining * 20) / 60));

  const kpiStrip = (
    <dl className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
        <dt className="text-xs text-brand-text-muted">Remaining</dt>
        <dd className="mt-1 flex items-baseline gap-2">
          <span className="text-2xl font-semibold tracking-tight text-brand-text">{remaining}</span>
          {remaining > 0 && <span className="text-xs text-brand-text-muted">~{estMinutes} min</span>}
        </dd>
      </div>
      <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
        <dt className="text-xs text-brand-text-muted">Session accuracy</dt>
        <dd className="mt-1 text-2xl font-semibold tracking-tight text-brand-text">
          {accuracy === null ? '—' : `${accuracy}%`}
        </dd>
      </div>
      <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
        <dt className="text-xs text-brand-text-muted">Hot streak</dt>
        <dd className="mt-1 flex items-baseline gap-2">
          <span className="text-2xl font-semibold tracking-tight text-brand-gold-text">{runStreak}</span>
          {bestStreak > 0 && <span className="text-xs text-brand-text-muted">best {bestStreak}</span>}
        </dd>
      </div>
      <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
        <dt className="text-xs text-brand-text-muted">Review bank</dt>
        <dd className="mt-1 text-sm font-medium text-brand-text">
          {session.total} quiz · {totalFlashcards} cards
        </dd>
      </div>
    </dl>
  );

  // Unified Flashcard turn (3D Flip Card)
  if (activeUnified && unifiedItem?.kind === 'flashcard') {
    const fc = unifiedItem.card;
    return (
      <div className="page">
        <PageHeader title={title} intro="Spaced-repetition quizzes and flashcards interleaved for maximum retention." onBack={onBack} />
        {modeTabs}
        {kpiStrip}

        <div className="mx-auto max-w-2xl space-y-4">
          <div className="flex items-center gap-3 text-xs text-brand-text-muted">
            <span className="font-medium tabular-nums text-brand-text">{cleared} / {total} cleared</span>
            <Progress value={(cleared / Math.max(1, total)) * 100} className="h-1.5 flex-1" aria-label="Review progress" />
            <Badge variant="secondary" className="border border-brand-accent/40 bg-brand-accent/12 text-[10px] font-semibold uppercase tracking-wide text-brand-gold-text">
              Flashcard
            </Badge>
          </div>

          <div className="fc-scene">
            <div
              role="button"
              tabIndex={0}
              onClick={() => setFlipped(f => !f)}
              onKeyDown={e => { if (e.key === 'Enter') setFlipped(f => !f); }}
              className={`fc-inner min-h-[260px] cursor-pointer select-none ${flipped ? 'is-flipped' : ''}`}
              aria-label={flipped ? 'Flashcard answer, click to flip to front' : 'Flashcard question, click to reveal answer'}
            >
              <div className="fc-face card absolute inset-0 flex flex-col justify-between p-7 sm:p-9">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-accent">Front · Recall prompt</span>
                  <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="text-muted-foreground" type="button" onClick={e => { e.stopPropagation(); speakText(fc.front); }} aria-label="Read flashcard front aloud">
                    <SpeakerIcon className="h-4 w-4" />
                  </Button></TooltipTrigger><TooltipContent>Read aloud</TooltipContent></Tooltip>
                </div>
                <p className="my-auto py-4 text-center text-xl font-semibold leading-relaxed text-brand-text sm:text-2xl">{fc.front}</p>
                <p className="text-center text-xs text-brand-text-muted">Click card or press Space to flip</p>
              </div>

              <div className="fc-face fc-back card absolute inset-0 flex flex-col justify-between border-brand-accent/45 bg-brand-well p-7 sm:p-9">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">Back · Answer</span>
                  <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="text-muted-foreground" type="button" onClick={e => { e.stopPropagation(); speakText(fc.back); }} aria-label="Read flashcard back aloud">
                    <SpeakerIcon className="h-4 w-4" />
                  </Button></TooltipTrigger><TooltipContent>Read aloud</TooltipContent></Tooltip>
                </div>
                <p className="my-auto whitespace-pre-wrap py-4 text-center text-lg leading-relaxed text-brand-text sm:text-xl">{fc.back}</p>
                <p className="text-center text-xs text-brand-text-muted">Rate your recall below</p>
              </div>
            </div>
          </div>

          {error && <Alert variant="destructive"  role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}

          <div className="pt-1">
            {!flipped ? (
              <Button className="w-full py-3 text-sm" type="button" onClick={() => setFlipped(true)}>
                Reveal answer (Space)
              </Button>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => answerFlashcard(fc, false)}
                  className="rounded-xl border border-brand-bad/40 bg-brand-bad/10 px-4 py-3 text-sm font-semibold text-brand-bad transition hover:bg-brand-bad/20"
                >
                  1 · Still learning
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => answerFlashcard(fc, true)}
                  className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm font-semibold text-emerald-400 transition hover:bg-emerald-500/25"
                >
                  2 · Got it
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Session Complete / Empty Queue State
  if (!card) {
    const done = activeUnified ? unifiedTotal : session.cards.length;
    const first = Math.max(0, done - missed.size);
    const hasAnything = session.total > 0 || totalFlashcards > 0;
    return (
      <div className="page">
        <PageHeader title={title} intro="Spaced-repetition review keeps knowledge sharp right before you would forget it." onBack={onBack} />
        {modeTabs}
        {kpiStrip}

        <div className="card mx-auto max-w-2xl p-8 text-center sm:p-10">
          <span className="inline-flex rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-400">
            {done ? 'Session complete' : hasAnything ? 'All caught up' : 'Ready when you are'}
          </span>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight">
            {done ? 'Nice work — review cleared!' : hasAnything ? 'Nothing due right now' : 'Your review starts with a lesson, quiz or flashcard'}
          </h2>
          <p className="mx-auto mt-2 max-w-[54ch] text-sm text-brand-text-muted">
            {done
              ? `You cleared ${plural(done, 'item')} (${first} right on the first try).${weak ? ' Practice doesn’t change when Review brings these back.' : missed.size ? ` ${plural(missed.size, 'question')} you missed will return tomorrow.` : ''}`
              : hasAnything
                ? `${plural(session.total, 'quiz question')} and ${plural(totalFlashcards, 'flashcard')} are tracked in your review bank.${session.nextAt ? ` Next quiz question due ${when(session.nextAt)}.` : ''}${!weak && session.weak ? ` ${plural(session.weak, 'question')} you missed ${session.weak === 1 ? 'is' : 'are'} still a weak spot until answered right twice when ${session.weak === 1 ? 'it comes' : 'they come'} back.` : ''}`
                : 'Finish a lesson, take a module quiz or save a flashcard and it will come back here automatically.'}
          </p>

          {done > 0 && (
            <dl className="mx-auto mt-6 grid max-w-md grid-cols-3 gap-3">
              <div className="rounded-xl border border-brand-border bg-brand-text/[.03] px-3 py-2.5">
                <dt className="text-[11px] text-brand-text-muted">Cleared</dt>
                <dd className="mt-0.5 text-lg font-semibold text-brand-text">{done}</dd>
              </div>
              <div className="rounded-xl border border-brand-border bg-brand-text/[.03] px-3 py-2.5">
                <dt className="text-[11px] text-brand-text-muted">Accuracy</dt>
                <dd className="mt-0.5 text-lg font-semibold text-emerald-400">{accuracy ?? 100}%</dd>
              </div>
              <div className="rounded-xl border border-brand-border bg-brand-text/[.03] px-3 py-2.5">
                <dt className="text-[11px] text-brand-text-muted">Best streak</dt>
                <dd className="mt-0.5 text-lg font-semibold text-brand-gold-text">{bestStreak}</dd>
              </div>
            </dl>
          )}

          <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
            {done > 0 && session.due > session.cards.length && (
              <Button className="px-5 py-2.5 text-sm" onClick={load}>
                Keep going ({session.due - session.cards.length} left)
              </Button>
            )}
            {!weak && !done && (session.weak ?? 0) > 0 && (
              <Button asChild variant="outline" className="px-4 py-2 text-sm"><Link to={paths.practiceWeak}>
                Practice {plural(session.weak ?? 0, 'weak spot')}
              </Link></Button>
            )}
            {totalFlashcards > 0 && !weak && (
              <Button variant="outline" className="px-4 py-2 text-sm" onClick={() => setMode('flashcards')}>
                Open 3D Flashcards
              </Button>
            )}
            <Button asChild variant="outline" className="px-4 py-2 text-sm"><Link to={paths.analytics}>
              View Analytics
            </Link></Button>
            {weak ? (
              <Button className="px-5 py-2 text-sm" onClick={() => navigate(paths.weakSpots)}>
                Back to weak spots
              </Button>
            ) : (
              <Button variant={done > 0 && session.due > session.cards.length ? 'outline' : 'default'} className={done > 0 && session.due > session.cards.length ? 'px-4 py-2 text-sm' : 'px-5 py-2 text-sm'}
                onClick={() => navigate(paths.home)}
              >
                Dashboard
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Active Quiz Question Card
  const isRetry = missed.has(id(card)) && !result;
  return (
    <div className="page">
      <PageHeader
        title={title}
        intro={weak ? (moduleId ? `The questions you missed in “${card.moduleTitle}”.` : 'Drill missed quiz questions until they stick.') : 'Spaced-repetition quizzes and flashcards interleaved for maximum retention.'}
        onBack={onBack}
      />
      {modeTabs}
      {kpiStrip}

      <div className="mx-auto max-w-3xl space-y-3">
        {/* Progress header */}
        <div className="flex items-center gap-3 text-xs text-brand-text-muted">
          <span className="font-medium tabular-nums text-brand-text">{cleared} / {total} cleared</span>
          <Progress value={(cleared / Math.max(1, total)) * 100} className="h-1.5 flex-1" aria-label="Review progress" />
          {isRetry && (
            <Badge variant="secondary" className="bg-amber-500/15 px-2.5 text-[10px] font-semibold uppercase tracking-wide text-amber-400">
              Retry
            </Badge>
          )}
        </div>

        <div className="card overflow-hidden p-6 sm:p-8">
          {/* Course breadcrumb + Audio button */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-brand-text-muted">
              {activeUnified && (
                <Badge variant="outline" className="bg-brand-text/[.04] px-2.5 text-[10px] font-semibold uppercase tracking-wide">
                  Quiz
                </Badge>
              )}
              <Link to={paths.plan(card.planId)} className="font-medium hover:text-brand-text hover:underline">
                {shortTitle(card.planTitle)}
              </Link>
              <span>·</span>
              <span>{card.moduleTitle}</span>
            </div>
            <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="text-muted-foreground flex-shrink-0"
              type="button"
              onClick={() => speakText(card.question)}
             
              aria-label="Read question aloud"
            >
              <SpeakerIcon className="h-4 w-4" />
            </Button></TooltipTrigger><TooltipContent>Read question aloud</TooltipContent></Tooltip>
          </div>

          <h2 className="mt-3 max-w-[62ch] break-words text-xl font-semibold leading-snug sm:text-2xl">
            <InlineCode text={card.question} />
          </h2>

          <div className="mt-6 grid gap-3 md:grid-cols-2">
            {card.options.map((option, i) => {
              const right = result && option === result.correctOption;
              const wrong = result && option === chosen && !result.correct;
              return (
                <button
                  key={i}
                  disabled={Boolean(result) || isBusy}
                  onClick={() => answer(option)}
                  className={`flex min-w-0 items-start rounded-xl border p-4 text-left text-sm transition ${
                    right
                      ? 'border-brand-good bg-brand-good/15'
                      : wrong
                        ? 'border-brand-bad bg-brand-bad/15'
                        : result
                          ? 'border-brand-border opacity-55'
                          : 'border-brand-border bg-brand-text/[.03] hover:border-brand-accent/60 hover:bg-brand-surface-light'
                  }`}
                >
                  <span className={`mr-3 grid h-7 w-7 flex-shrink-0 place-items-center rounded-full text-xs font-semibold ${
                    right ? 'bg-brand-good text-white' : wrong ? 'bg-brand-bad text-white' : 'bg-brand-text/10 text-brand-text'
                  }`}>
                    {right ? <CheckIcon className="h-4 w-4" /> : wrong ? <XMarkIcon className="h-4 w-4" /> : i + 1}
                  </span>
                  <span className="min-w-0 break-words pt-0.5 leading-snug"><InlineCode text={option} /></span>
                </button>
              );
            })}
          </div>

          {error && (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Alert variant="destructive"  role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
              <Button variant="outline" onClick={skip}>Skip this one</Button>
            </div>
          )}

          {result && (
            <div className={`mt-5 rounded-xl border p-5 ${result.correct ? 'border-brand-good/30 bg-brand-good/10' : 'border-brand-bad/30 bg-brand-bad/10'}`} aria-live="polite">
              <p className={`flex items-center gap-2 text-sm font-semibold ${result.correct ? 'text-brand-good' : 'text-brand-bad'}`}>
                {result.correct ? <CheckIcon className="h-5 w-5" /> : <XMarkIcon className="h-5 w-5" />}
                {result.correct ? `Correct! Coming back ${when(result.nextAt)}.` : 'Not quite — we’ll bring this one back shortly.'}
              </p>
              {result.explanation && <p className="mt-2 max-w-[75ch] break-words text-sm leading-relaxed text-brand-text/90"><InlineCode text={result.explanation} /></p>}

              {!result.correct && (
                <RemediationCard
                  planTitle={card.planTitle}
                  moduleTitle={card.moduleTitle}
                  question={card.question}
                  wrongAnswer={chosen || undefined}
                  rightAnswer={result.correctOption}
                  explanation={result.explanation}
                  buttonLabel="Teach me differently before moving on"
                />
              )}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-brand-border pt-4">
            <p className="text-xs text-brand-text-muted">
              {result ? 'Press Enter to continue' : `Keys: 1–${card.options.length} to answer`}
            </p>
            <div className="flex items-center gap-2">
              {!result && (
                <Button variant="outline" className="px-3 py-2 text-xs" type="button" onClick={skip}>
                  Skip
                </Button>
              )}
              {result && (
                <Button className="px-7 py-2.5 text-sm" ref={nextRef} onClick={next}>
                  {remaining === 1 && result.correct ? 'Finish session' : 'Next →'}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
