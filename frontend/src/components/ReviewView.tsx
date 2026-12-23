import { chooseNext } from '../lib/adaptive';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CircleAlert, Pause, Layers, ListChecks, CheckCircle2 } from 'lucide-react';
import * as db from '../services/db';
import { messageOf } from '../lib/attempt';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { plural, reviewMinutes } from '../lib/studyCalendar';
import { mix, beginRound, recordAnswer, leaveItems, selectItems, type Item, type Round } from '../lib/reviewRound';
import { QUICK, ReviewArtwork, RoundPicker, RoundRecap } from './ReviewPanels';
import { Modal } from './Modal';
import { InlineCode } from './InlineCode';
import { LoadingSpinner } from './LoadingSpinner';
import { PageHeader } from './Page';
import { FlashcardsPanel } from './FlashcardsPanel';
import { RemediationCard } from './RemediationCard';
import { StreakTag } from './Streak';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';
import { SpeakerIcon } from './icons/SpeakerIcon';
import { primeVoice, speakReply, stopSpeaking } from './VoiceInputButton';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

const when = (at: number): string => {
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? 'later today' : days === 1 ? 'tomorrow' : `in ${days} days`;
};
const speakText = (text: string) => { primeVoice(); void speakReply(text); };

// Back goes where Review belongs (Home, or Weak spots when practising them), not to the page opened before it.
export const ReviewView: React.FC<{ onChange: () => void }> = ({ onChange }) => {
  const search = useLocation().search;
  return <ReviewSession key={search} query={new URLSearchParams(search)} onChange={onChange} />;
};

function ReviewSession({ query, onChange }: { query: URLSearchParams; onChange: () => void }) {
  // ?weak=1: practise just the weak spots (answers before they're due don't change the schedule); &module=ID, one module's.
  const adaptive = query.get('adaptive') === '1';
  const [reason, setReason] = useState('');
  const weak = query.get('weak') === '1';
  const moduleId = weak ? query.get('module') ?? '' : '';
  const navigate = useNavigate();

  const [session, setSession] = useState<db.Review | null>(null);
  const [ready, setReady] = useState<Item[]>([]);
  const [source, setSource] = useState('');
  const [paused, setPaused] = useState(false);
  const [nextFlashcard, setNextFlashcard] = useState<number>();
  const [flashcardCount, setFlashcardCount] = useState(0);
  const [round, setRound] = useState<Round | null>(null);
  const [finished, setFinished] = useState<Round | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [result, setResult] = useState<db.ReviewResult | null>(null);
  const [guessed, setGuessed] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const nextRef = useRef<HTMLButtonElement>(null);

  const page = useRef<HTMLDivElement>(null);
  const start = useCallback((items: Item[], limit = 0, scope = '') => {
    if (!items.length) return;
    page.current?.scrollTo(0, 0);
    const picked = adaptive ? chooseNext(items, Date.now()) : null;
    const ordered = picked?.ordered || items;
    setReason(picked?.reason || '');
    setRound(beginRound(ordered, limit, scope));
    setFinished(null);
    setChosen(null);
    setResult(null);
    setGuessed(false);
    setFlipped(false);
    setError('');
  }, [adaptive]);

  const loadSeq = useRef(0);
  // Refresh after a round or a deck edit without automatically starting another round.
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async (refresh = false) => {
    const seq = ++loadSeq.current;
    setSource('');
    setError('');
    setRefreshing(refresh);
    if (!refresh) setSession(null);
    setReady([]);
    try {
      const [fresh, fc] = await Promise.all([
        db.getReview(weak, moduleId),
        weak ? { cards: [], due: 0 } : db.getFlashcards(),
      ]);
      if (loadSeq.current !== seq) return;
      // The server lists cards by due date and counts them using its own clock.
      const items = mix(fresh.cards, fc.cards.slice(0, fc.due));
      setSession(fresh);
      setReady(items);
      setFlashcardCount(fc.cards.length);
      setNextFlashcard(fc.cards[fc.due]?.dueAt);
      if (!refresh) {
        setFinished(null);
        if (items.length && (weak || items.length <= QUICK)) start(items);
        else setRound(null);
      }
    } catch (e) {
      if (loadSeq.current !== seq) return;
      setError(messageOf(e, 'Your review could not be loaded.'));
    } finally {
      if (loadSeq.current === seq) setRefreshing(false);
    }
  }, [weak, moduleId, start]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => () => stopSpeaking(), []);

  const item = round?.queue[0];
  const card = item?.kind === 'quiz' ? item.card : undefined;
  const canGuess = item && card && result?.correct && !weak && !round?.missed.has(item.key);

  const finish = (completed: Round) => {
    stopSpeaking();
    setPaused(false);
    setFinished(completed);
    setRound(null);
    page.current?.scrollTo(0, 0);
    load(true);
  };
  const chooseRound = () => {
    stopSpeaking();
    setRound(null);
    setFinished(null);
    setPaused(false);
    setError('');
    page.current?.scrollTo(0, 0);
  };

  // The item leaves the round when answered right, and goes to the end when missed. Its last answer says when it is back.
  const move = (right: boolean, nextAt?: number) => {
    if (!round || !item) return;
    setError('');
    stopSpeaking();
    const updated = recordAnswer(round, right, guessed, result, nextAt);
    if (adaptive) {
      const picked = chooseNext(updated.queue, Date.now(), {
        moduleId: card?.moduleId, missed: updated.missed, right: right && !guessed, retryKey: right ? undefined : item.key,
      });
      updated.queue = picked.ordered;
      setReason(picked.reason);
    }
    setChosen(null);
    setResult(null);
    setGuessed(false);
    setFlipped(false);
    page.current?.scrollTo(0, 0);
    if (updated.queue.length) setRound(updated);
    else finish(updated);
  };

  const answer = async (option: string) => {
    if (!card || busy || result) return;
    setBusy(true);
    setChosen(option);
    setError('');
    try {
      setResult(await db.answerReview(card, option));
      onChange();
    } catch (e) {
      setChosen(null);
      setError(messageOf(e, 'Your answer could not be checked. Please try again.'));
    } finally {
      setBusy(false);
    }
  };
  const guess = async () => {
    if (!canGuess || guessed || busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await db.guessedReview(card);
      setResult({ ...result, nextAt: r.nextAt });
      setGuessed(true);
    } catch (e) {
      setError(messageOf(e, 'That could not be saved.'));
    } finally {
      setBusy(false);
    }
  };
  // A flashcard missed earlier in the round is only checked again: its schedule was set by the miss.
  const rateFlashcard = async (knew: boolean) => {
    if (!round || item?.kind !== 'flashcard' || busy) return;
    if (round.missed.has(item.key)) { move(knew); return; }
    setBusy(true);
    setError('');
    try {
      const saved = await db.reviewFlashcard(item.card.id, knew);
      onChange();
      move(knew, saved.dueAt);
    } catch (e) {
      setError(messageOf(e, 'Your answer could not be saved.'));
    } finally {
      setBusy(false);
    }
  };
  const next = () => { if (result && !busy) move(result.correct, result.nextAt); };
  const skip = () => {
    if (!round || !item || busy) return;
    setError('');
    stopSpeaking();
    const updated = leaveItems(round, 1);
    if (adaptive) {
      const picked = chooseNext(updated.queue, Date.now(), { right: true, missed: updated.missed });
      updated.queue = picked.ordered;
      setReason(picked.reason);
    }
    setChosen(null);
    setResult(null);
    setGuessed(false);
    setFlipped(false);
    page.current?.scrollTo(0, 0);
    if (updated.queue.length) setRound(updated);
    else finish(updated);
  };

  useEffect(() => { if (result) nextRef.current?.focus(); }, [result]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!item || busy || paused || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey ||
          (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable], [role="dialog"]'))) return;
      if ((e.code === 'Space' || e.key === 'Enter') && e.target instanceof Element && e.target.closest('button, a')) return;
      if (item.kind === 'flashcard') {
        if (e.code === 'Space') { e.preventDefault(); setFlipped(f => !f); }
        else if (flipped && e.key === '1') { e.preventDefault(); rateFlashcard(false); }
        else if (flipped && e.key === '2') { e.preventDefault(); rateFlashcard(true); }
        return;
      }
      if (result) {
        if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); next(); }
        else if (e.key.toLowerCase() === 'g' && canGuess) { e.preventDefault(); guess(); }
        return;
      }
      const option = card?.options[Number(e.key) - 1];
      if (option) { e.preventDefault(); answer(option); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const title = adaptive ? 'Adaptive practice' : weak ? 'Practice weak spots' : 'Review';
  const switchMode = () => {
    const params = new URLSearchParams(query);
    if (adaptive) params.delete('adaptive');
    else params.set('adaptive', '1');
    navigate({ pathname: paths.review, search: params.toString() });
  };
  const header = (intro?: string) => (
    <PageHeader title={title} intro={intro} onBack={() => navigate(weak ? paths.weakSpots : paths.home)}>
      {!weak && <StreakTag />}
      {ready.length > 0 && !busy && !refreshing && !finished && !result && !flipped &&
        (!round || (!round.limit && !round.source && !round.skipped && !round.missed.size && round.size === round.queue.length)) &&
        <Button variant="outline" size="sm" onClick={switchMode}>{adaptive ? 'Standard order' : 'Adaptive practice'}</Button>}
    </PageHeader>
  );
  const flashcards = !weak && <div className="review-deck"><FlashcardsPanel onChange={() => { onChange(); void load(true); }} /></div>;

  if (!session) {
    return (
      <div ref={page} className="page review-page">
        {header()}
        {error ? (
          <div className="space-y-4">
            <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
            <Button onClick={() => load()}>Try again</Button>
          </div>
        ) : <LoadingSpinner />}
      </div>
    );
  }

  const weakCount = session.weak ?? 0;
  const weakLink = !weak && weakCount > 0 && (
    <Button asChild variant="outline"><Link to={paths.practiceWeak}>Practice {plural(weakCount, 'weak spot')}</Link></Button>
  );

  // In a round.
  if (round && item) {
    const left = round.queue.length;
    const done = round.size - left;
    const retry = round.missed.has(item.key) && !result;
    const attempted = round.size - round.queue.filter(x => !round.missed.has(x.key)).length;
    const flashLeft = round.queue.filter(x => x.kind === 'flashcard').length;
    const progress = (<div className="review-progress card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="review-kicker">{card ? <ListChecks /> : <Layers />}{card ? 'Question' : 'Flashcard'} · {plural(left, 'item')} left</p>
        {!result && <Button size="sm" variant="outline" disabled={busy} onClick={() => { stopSpeaking(); setPaused(true); }}>
          <Pause />Pause
        </Button>}
      </div>
      {paused && <Modal label="Round paused" className="max-w-md p-5" onClose={() => setPaused(false)}>
        <h2 className="text-xl font-semibold">Round paused</h2>
        <p className="my-3 text-sm text-brand-text-muted">{plural(attempted, 'item')} answered. Your answers are saved. Unanswered items stay in Review.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setPaused(false)}>Resume</Button>
          {attempted > 0 ? <Button variant="outline" onClick={() => finish(leaveItems(round, left))}>End round</Button>
            : !weak && <Button variant="outline" onClick={chooseRound}>Choose another round</Button>}
        </div>
      </Modal>}
      {adaptive && <p role="status" className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm">{reason}</p>}
      <div className="flex items-center gap-3 text-xs text-brand-text-muted">
        <span className="font-medium tabular-nums text-brand-text">{done} of {round.size}{round.missed.size ? ` · ${round.missed.size} missed` : ''}</span>
        <Progress value={(done / Math.max(1, round.size)) * 100} className="h-1.5 flex-1" aria-label="Round progress" />
        {retry && <Badge variant="secondary" className="bg-amber-500/15 px-2.5 text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">Retry</Badge>}
      </div>
      <div className="flex flex-wrap justify-between gap-1 text-xs text-brand-text-muted">
        <span>{plural(left - flashLeft, 'question')} · {plural(flashLeft, 'flashcard')}</span>
        <span>About {reviewMinutes(left)} min left</span>
      </div>
    </div>);

    if (item.kind === 'flashcard') {
      const fc = item.card;
      const face = (side: 'Front' | 'Back', text: string, hint: string, extra = '') => (
        <div key={fc.id + side} inert={flipped !== (side === 'Back')} className={`fc-face card absolute inset-0 flex flex-col justify-between overflow-y-auto p-6 sm:p-8 ${extra}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-brand-text-muted">Flashcard · {side}</span>
            <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="text-muted-foreground" type="button" aria-label={`Read the ${side.toLowerCase()} aloud`} onClick={e => { e.stopPropagation(); speakText(text); }}>
              <SpeakerIcon className="h-4 w-4" />
            </Button></TooltipTrigger><TooltipContent>Read aloud</TooltipContent></Tooltip>
          </div>
          <p className="my-auto whitespace-pre-wrap break-words py-4 text-center text-lg font-semibold leading-relaxed sm:text-xl">{text}</p>
          <p className="text-center text-xs text-brand-text-muted">{hint}</p>
        </div>
      );
      return (
        <div ref={page} className="page review-page">
          {header()}
          <div className="review-round space-y-4">
            {progress}
            <div className="fc-scene review-scene">
              <div role="button" tabIndex={0} onClick={() => setFlipped(f => !f)} onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget && !e.repeat) setFlipped(f => !f); }}
                className={`fc-inner min-h-[240px] cursor-pointer select-none ${flipped ? 'is-flipped' : ''}`}
                aria-label={flipped ? 'Flashcard answer. Select to see the front' : 'Flashcard. Select to see the answer'}>
                {face('Front', fc.front, 'Think of the answer, then turn the card over')}
                {face('Back', fc.back, 'Did you know it?', 'fc-back bg-brand-well')}
              </div>
            </div>
            {error && <>
              <Alert variant="destructive" role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
              <Button variant="outline" disabled={busy} onClick={skip}>Skip this one</Button>
            </>}
            {!flipped ? (
              <Button className="w-full py-3" type="button" onClick={() => setFlipped(true)}>Show the answer</Button>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <Button variant="outline" className="py-3" type="button" disabled={busy} onClick={() => rateFlashcard(false)}>Not yet</Button>
                <Button className="py-3" type="button" disabled={busy} onClick={() => rateFlashcard(true)}>I knew it</Button>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <p className="hidden text-xs text-brand-text-muted sm:block">Space to flip · 1 Not yet · 2 I knew it</p>
              {!error && <Button variant="ghost" disabled={busy} onClick={skip}>Skip</Button>}
            </div>
          </div>
        </div>
      );
    }

    const q = card!;
    return (
      <div ref={page} className="page review-page">
        {header(weak && moduleId ? `The questions you missed in “${q.moduleTitle}”.` : undefined)}
        <div className="review-round space-y-4">
          {progress}
          <div className="card review-question overflow-hidden p-5 sm:p-8">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-xs text-brand-text-muted">
                <Link to={paths.plan(q.planId)} className="font-medium hover:text-brand-text hover:underline">{shortTitle(q.planTitle)}</Link>
                <span> · {q.moduleTitle}</span>
              </p>
              <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="-mt-2 flex-shrink-0 text-muted-foreground" type="button" onClick={() => speakText(q.question)} aria-label="Read question aloud">
                <SpeakerIcon className="h-4 w-4" />
              </Button></TooltipTrigger><TooltipContent>Read question aloud</TooltipContent></Tooltip>
            </div>
            <h2 className="mt-2 max-w-[62ch] break-words text-xl font-semibold leading-snug sm:text-2xl"><InlineCode text={q.question} /></h2>
            <div className="review-options mt-5 grid gap-3 md:grid-cols-2">
              {q.options.map((option, i) => {
                const right = result && option === result.correctOption;
                const wrong = result && option === chosen && !result.correct;
                return (
                  <button key={i} disabled={Boolean(result) || busy} onClick={() => answer(option)}
                    className={`flex min-w-0 items-start rounded-xl border p-4 text-left text-sm transition ${
                      right ? 'border-brand-good bg-brand-good/15' : wrong ? 'border-brand-bad bg-brand-bad/15' : result ? 'border-brand-border opacity-55' : 'border-brand-border bg-brand-text/[.03] hover:border-brand-accent/60 hover:bg-brand-surface-light'
                    }`}>
                    <span className={`mr-3 grid h-7 w-7 flex-shrink-0 place-items-center rounded-full text-xs font-semibold ${right ? 'bg-brand-good text-white' : wrong ? 'bg-brand-bad text-white' : 'bg-brand-text/10 text-brand-text'}`}>
                      {right ? <CheckIcon className="h-4 w-4" /> : wrong ? <XMarkIcon className="h-4 w-4" /> : i + 1}
                    </span>
                    <span className="min-w-0 break-words pt-0.5 leading-snug"><InlineCode text={option} /></span>
                  </button>
                );
              })}
            </div>
            {error && (
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Alert variant="destructive" role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
                {!result && <Button variant="outline" onClick={skip}>Skip this one</Button>}
              </div>
            )}
            {result && (
              <div className={`mt-5 rounded-xl border p-4 sm:p-5 ${result.correct ? 'border-brand-good/30 bg-brand-good/10' : 'border-brand-bad/30 bg-brand-bad/10'}`} aria-live="polite">
                <p className={`flex items-center gap-2 text-sm font-semibold ${result.correct ? 'text-brand-good' : 'text-brand-bad'}`}>
                  {result.correct ? <CheckIcon className="h-5 w-5" /> : <XMarkIcon className="h-5 w-5" />}
                  {result.correct ? `Correct. Coming back ${when(result.nextAt)}.` : 'Not quite. It comes back at the end of this round.'}
                </p>
                {result.explanation && <p className="mt-2 max-w-[75ch] break-words text-sm leading-relaxed text-brand-text/90"><InlineCode text={result.explanation} /></p>}
                {!result.correct && (
                  <RemediationCard planTitle={q.planTitle} moduleTitle={q.moduleTitle} question={q.question} wrongAnswer={chosen || undefined}
                    rightAnswer={result.correctOption} explanation={result.explanation} buttonLabel="Teach me differently before moving on" />
                )}
              </div>
            )}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-brand-border pt-4">
              <p className="hidden text-xs text-brand-text-muted sm:block">
                {result ? `Enter to go on${canGuess && !guessed ? ' · G if you guessed' : ''}` : `Keys: 1–${q.options.length} to answer`}
              </p>
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                {!result && !error && <Button variant="ghost" type="button" disabled={busy} onClick={skip}>Skip</Button>}
                {canGuess && (
                  <Button variant="outline" type="button" disabled={guessed || busy} onClick={guess}>{guessed ? 'Back tomorrow' : 'Right, but I guessed'}</Button>
                )}
                {result && <Button className="px-6" ref={nextRef} disabled={busy} onClick={next}>{left === 1 && result.correct ? 'Finish' : 'Next'}</Button>}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const refreshStatus = refreshing ? <p role="status">Checking what’s ready…</p> : error && (
    <div className="space-y-3">
      <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
      <Button onClick={() => load(true)}>Try again</Button>
    </div>
  );

  // A round just finished.
  if (finished) {
    const first = Math.max(0, finished.size - finished.missed.size);
    const groups = new Map<string, number>();
    for (const at of [...finished.back.values()].sort((a, b) => a - b)) groups.set(when(at), (groups.get(when(at)) ?? 0) + 1);
    const remaining = selectItems(ready, finished.source);
    const more = remaining.length;
    return (
      <div ref={page} className="page review-page">
        {header()}
        <section aria-label="Round done" className="card review-summary p-5 text-center sm:p-8">
          <CheckCircle2 className="mx-auto mb-3 size-10 text-brand-gold-text" />
          <h2 className="text-2xl font-semibold tracking-tight">{finished.size ? 'Round done' : 'Nothing answered'}</h2>
          {finished.size > 0 && <p className="mt-2 text-brand-text-muted">{first} of {finished.size} right first time.{weak ? ' Practising early doesn’t change when Review brings these back.' : ''}</p>}
          <RoundRecap round={finished} />
          {adaptive && finished.size > 0 && <div className="mt-4 rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">
            <h3 className="font-semibold">Recommended next step</h3>
            <p className="mt-1">{finished.missed.size ? 'Revisit the ideas that needed a retry before starting new material.' :
              finished.recall.size ? 'Look over the answers you guessed before continuing your course.' :
              'You got every attempted item right on the first try. Continue your course or start another round.'}</p>
            <Button asChild size="sm" variant="link"><Link to={finished.missed.size ? paths.weakSpots : paths.home}>
              {finished.missed.size ? 'Check weak spots' : 'Continue learning'}
            </Link></Button>
          </div>}
          {groups.size > 0 && !weak && (
            <ul className="mx-auto mt-5 flex max-w-md flex-wrap justify-center gap-2 text-sm" aria-label="Coming back">
              {[...groups].map(([w, n]) => <li key={w} className="rounded-full border border-brand-border px-3 py-1">{plural(n, 'item')} {w}</li>)}
            </ul>
          )}
          {refreshStatus}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            {more > 0 && !weak ? (
              <Button onClick={() => start(remaining, finished.limit, finished.source)}>
                Keep going ({more} left)
              </Button>
            ) : weak ? (
              <Button onClick={() => navigate(paths.weakSpots)}>Back to weak spots</Button>
            ) : (
              <Button onClick={() => navigate(paths.home)}>Back to Home</Button>
            )}
            {more > 0 && !weak && <Button variant="outline" onClick={() => navigate(paths.home)}>Back to Home</Button>}
            {ready.length > 0 && !weak && <Button variant="outline" onClick={chooseRound}>Choose a round</Button>}
            {!more && !refreshStatus && weakLink}
          </div>
        </section>
        {flashcards}
      </div>
    );
  }

  if (ready.length) {
    return <div ref={page} className="page review-page">
      {header()}
      <RoundPicker ready={ready} source={source} choose={setSource} adaptive={adaptive} start={start}
        overflow={session.due - session.cards.length} />
      {flashcards}
    </div>;
  }

  // Nothing ready.
  const nextDue = Math.min(session.nextAt ?? Infinity, nextFlashcard ?? Infinity);
  const hasAny = session.total > 0 || flashcardCount > 0;
  return (
    <div ref={page} className="page review-page">
      {header()}
      {refreshStatus || <section aria-label="Nothing to review" className="card review-summary p-5 text-center sm:p-8">
        <ReviewArtwork />
        <h2 className="text-2xl font-semibold tracking-tight">{weak ? 'No weak spots to practise' : hasAny ? 'Nothing to review right now' : 'Your review starts with a lesson'}</h2>
        <p className="mx-auto mt-2 max-w-[54ch] text-brand-text-muted">
          {weak
            ? 'Questions you miss come here until you get them right twice in a row.'
            : hasAny
            ? `${Number.isFinite(nextDue) ? `Your next review is ${when(nextDue)}. ` : ''}You can keep learning or add a flashcard below.`
            : 'Finish a lesson, take a module quiz or add a flashcard, and it comes back here at the right time.'}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {weakLink}
          <Button variant={weakLink ? 'outline' : 'default'} onClick={() => navigate(weak ? paths.weakSpots : paths.home)}>{weak ? 'Back to weak spots' : 'Back to Home'}</Button>
        </div>
      </section>}
      {flashcards}
    </div>
  );
};
