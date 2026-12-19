import React, { useEffect, useState } from 'react';
import { InlineCode } from './InlineCode';
import { Badge } from '@/src/components/ui/badge';
import { Modal } from './Modal';
import * as db from '../services/db';
import { LearningPlan } from '../types';
import { lessonsOf, shortTitle } from '../lib/progress';
import { LoadingSpinner } from './LoadingSpinner';
import { XIcon } from './icons/XIcon';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

type SprintItem =
  | { kind: 'flashcard'; id: string; front: string; back: string; badge: string }
  | { kind: 'weak'; id: string; question: string; answer: string; context: string; badge: string }
  | { kind: 'review'; id: string; card: db.ReviewCard; badge: string }
  | { kind: 'concept'; id: string; title: string; prompt: string; summary: string; badge: string };

interface MicroSprintModalProps {
  plans: LearningPlan[];
  onClose: () => void;
}

const formatClock = (secs: number) => {
  const s = Math.max(0, secs);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
};

export const MicroSprintModal: React.FC<MicroSprintModalProps> = ({ plans, onClose }) => {
  const [items, setItems] = useState<SprintItem[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [reviewResult, setReviewResult] = useState<db.ReviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [correct, setCorrect] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState(false);

  const loadSprint = async () => {
    setItems(null);
    setIdx(0);
    setRevealed(false);
    setSelectedOpt(null);
    setReviewResult(null);
    setCorrect(0);
    setAnswered(0);
    setSecondsLeft(300);
    setPaused(false);
    setDone(false);

    try {
      const [fcRes, weakRes, revRes] = await Promise.all([
        db.getFlashcards().catch(() => ({ due: 0, total: 0, cards: [] as db.Flashcard[] })),
        db.getWeakSpots().catch(() => ({ items: [] as db.WeakSpot[] })),
        db.getReview(false).catch(() => null),
      ]);

      const queue: SprintItem[] = [];

      // 1. Up to 2 due (or recent) flashcards
      const now = Date.now();
      const sortedCards = [...(fcRes.cards || [])].sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0));
      for (const c of sortedCards.slice(0, 2)) {
        queue.push({
          kind: 'flashcard',
          id: c.id,
          front: c.front,
          back: c.back,
          badge: (c.dueAt || 0) <= now ? 'Due Flashcard' : 'Flashcard Recall',
        });
      }

      // 2. Up to 2 highest-missed weak spots
      const sortedWeak = [...(weakRes.items || [])].sort((a, b) => b.missed - a.missed);
      for (const w of sortedWeak.slice(0, 2)) {
        queue.push({
          kind: 'weak',
          id: `${w.moduleId}:${w.position}`,
          question: w.question,
          answer: w.answer,
          context: `${shortTitle(w.planTitle)} · ${w.moduleTitle}`,
          badge: w.missed >= 3 ? 'High-Priority Weak Spot' : 'Weak Spot',
        });
      }

      // 3. Up to 2 review quiz questions
      for (const rc of (revRes?.cards || []).slice(0, 2)) {
        if (queue.length >= 5) break;
        queue.push({
          kind: 'review',
          id: `${rc.moduleId}:${rc.position}`,
          card: rc,
          badge: 'Spaced Review',
        });
      }

      // 4. Fill up to 5 with extra flashcards or concept checks from active courses
      if (queue.length < 5) {
        for (const c of sortedCards.slice(2)) {
          if (queue.length >= 5) break;
          queue.push({
            kind: 'flashcard',
            id: c.id,
            front: c.front,
            back: c.back,
            badge: 'Flashcard Recall',
          });
        }
      }
      if (queue.length < 3) {
        const candidateLessons = plans
          .flatMap(p => lessonsOf(p).map(l => ({ plan: p, lesson: l })))
          .slice(0, 4);
        for (const { plan, lesson } of candidateLessons) {
          if (queue.length >= 4) break;
          queue.push({
            kind: 'concept',
            id: lesson.id,
            title: lesson.title,
            prompt: `Explain the core takeaway of “${lesson.title}” (${shortTitle(plan.title)}) in one sentence before revealing.`,
            summary: lesson.description || `Core concept from ${shortTitle(plan.title)}.`,
            badge: 'Quick Concept Recall',
          });
        }
      }

      setItems(queue.slice(0, 5));
    } catch {
      setItems([]);
    }
  };

  useEffect(() => {
    loadSprint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Countdown timer
  useEffect(() => {
    if (!items || items.length === 0 || done || paused) return;
    const t = window.setInterval(() => {
      setSecondsLeft(s => {
        if (s <= 1) {
          window.clearInterval(t);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [items, done, paused]);

  const finishSprint = async () => {
    setDone(true);
    try {
      await db.recordSprintActivity();
      window.dispatchEvent(new Event('lwa:streak-changed'));
    } catch { /* ignore */ }
  };

  const advance = () => {
    if (!items) return;
    if (idx + 1 >= items.length) {
      void finishSprint();
    } else {
      setIdx(i => i + 1);
      setRevealed(false);
      setSelectedOpt(null);
      setReviewResult(null);
    }
  };

  const rateSelfTest = async (knew: boolean) => {
    if (!items || busy) return;
    const item = items[idx];
    setBusy(true);
    try {
      if (item.kind === 'flashcard') {
        await db.reviewFlashcard(item.id, knew).catch(() => undefined);
      }
      setAnswered(a => a + 1);
      if (knew) setCorrect(c => c + 1);
      advance();
    } finally {
      setBusy(false);
    }
  };

  const answerReviewCard = async (optIdx: number) => {
    if (!items || busy || reviewResult) return;
    const item = items[idx];
    if (item.kind !== 'review') return;
    setSelectedOpt(optIdx);
    setBusy(true);
    try {
      const res = await db.answerReview(item.card, item.card.options[optIdx]);
      setReviewResult(res);
      setAnswered(a => a + 1);
      if (res.correct) setCorrect(c => c + 1);
    } catch {
      notify('Could not submit answer.');
      setSelectedOpt(null);
    } finally {
      setBusy(false);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if ((e.key === ' ' || e.key === 'Enter') && (tag === 'BUTTON' || tag === 'A' || target?.getAttribute('role') === 'button')) return;
      if (!items || done || busy) return;
      const cur = items[idx];
      if (!cur) return;
      if (cur.kind !== 'review') {
        if (e.key === ' ') {
          e.preventDefault();
          setRevealed(r => !r);
        } else if (revealed && e.key === '1') {
          e.preventDefault();
          void rateSelfTest(false);
        } else if (revealed && e.key === '2') {
          e.preventDefault();
          void rateSelfTest(true);
        }
      } else if (reviewResult && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, idx, revealed, reviewResult, done, busy]);

  const total = items?.length || 0;
  const pct = total ? Math.round(((done ? total : idx) / total) * 100) : 0;
  const elapsed = 300 - secondsLeft;
  const accuracy = answered ? Math.round((correct / answered) * 100) : 100;
  const current = items && !done ? items[idx] : null;

  return (
    <Modal label="5-Minute Study Sprint" onClose={onClose} className="flex max-h-[90vh] max-w-2xl flex-col overflow-hidden" outside={false} escape={false}>
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-brand-border/70 px-5 py-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">
              Micro-Session
            </p>
            <h2 className="text-lg font-semibold text-brand-text">5-Minute Study Sprint</h2>
          </div>

          <div className="flex items-center gap-2">
            {!done && total > 0 && (
              <Tooltip><TooltipTrigger asChild><button
                type="button"
                onClick={() => setPaused(p => !p)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold tabular-nums transition ${
                  secondsLeft <= 30
                    ? 'border-red-500/40 bg-red-500/15 text-red-400'
                    : 'border-brand-border bg-brand-surface-light text-brand-text'
                }`}
               
              >
                {paused ? 'Paused · ' : ''}{formatClock(secondsLeft)}
              </button></TooltipTrigger><TooltipContent>{paused ? 'Resume timer' : 'Pause timer'}</TooltipContent></Tooltip>
            )}
            <Button variant="ghost" size="icon" className="text-muted-foreground h-8 w-8" type="button" onClick={onClose} aria-label="Close sprint">
              <XIcon className="h-4 w-4" />
            </Button>
          </div>
        </header>

        {/* Progress Bar */}
        {total > 0 && (
          <div className="flex items-center gap-2.5 border-b border-brand-border/50 px-5 py-2 text-[11px] text-brand-text-muted">
            <Progress value={pct} className="h-1.5 flex-1" />
            <span className="tabular-nums font-medium">{done ? total : idx + 1} / {total}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {items === null ? (
            <div className="py-12 text-center">
              <LoadingSpinner />
              <p className="mt-3 text-sm text-brand-text-muted">Curating your high-yield 5-minute sprint…</p>
            </div>
          ) : total === 0 ? (
            <div className="py-8 text-center">
              <p className="text-base font-semibold">Nothing queued for a sprint yet</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-brand-text-muted">
                Start a course, finish a lesson, or add a few flashcards — then come back for a 5-minute rapid-fire session.
              </p>
              <Button className="mt-5 text-xs" type="button" onClick={onClose}>
                Got it
              </Button>
            </div>
          ) : done ? (
            <div className="space-y-5 text-center">
              <span className="inline-flex rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400">
                Sprint complete · Today&apos;s streak credited!
              </span>
              <div>
                <h3 className="text-2xl font-semibold">Great 5-minute session!</h3>
                <p className="mt-1 text-sm text-brand-text-muted">
                  Short, frequent recall beats long cramming every time.
                </p>
              </div>
              <dl className="grid grid-cols-3 gap-3 text-left">
                <div className="rounded-xl border border-brand-border bg-brand-text/[.03] p-4">
                  <dt className="text-[11px] uppercase tracking-wider text-brand-text-muted">Completed</dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums">{answered}</dd>
                </div>
                <div className="rounded-xl border border-brand-border bg-brand-text/[.03] p-4">
                  <dt className="text-[11px] uppercase tracking-wider text-brand-text-muted">Accuracy</dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums text-emerald-400">{accuracy}%</dd>
                </div>
                <div className="rounded-xl border border-brand-border bg-brand-text/[.03] p-4">
                  <dt className="text-[11px] uppercase tracking-wider text-brand-text-muted">Time</dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums">{formatClock(elapsed)}</dd>
                </div>
              </dl>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <Button variant="outline" className="text-xs" type="button" onClick={loadSprint}>
                  Run another sprint
                </Button>
                <Button className="text-xs" type="button" onClick={onClose}>
                  Back to Dashboard
                </Button>
              </div>
            </div>
          ) : current ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="secondary" className="border border-brand-gold/40 bg-brand-gold/10 px-2.5 text-[11px] font-semibold text-brand-gold-text">
                  {current.badge}
                </Badge>
                <span className="text-[11px] text-brand-text-muted">
                  {current.kind === 'review' ? 'Pick the best answer' : 'Space to flip · 1 / 2 to rate'}
                </span>
              </div>

              {current.kind === 'flashcard' && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setRevealed(r => !r)}
                    className="fc-scene block w-full text-left"
                  >
                    <div className={`fc-inner min-h-[190px] ${revealed ? 'is-flipped' : ''}`}>
                      <div className="fc-face flex flex-col justify-between rounded-xl border border-brand-border bg-brand-well p-6">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Front</span>
                        <p className="my-4 text-lg font-medium leading-snug text-brand-text">{current.front}</p>
                        <span className="text-xs text-brand-gold-text">Click or press Space to reveal →</span>
                      </div>
                      <div className="fc-face fc-back flex flex-col justify-between rounded-xl border border-brand-gold/50 bg-brand-gold/[.07] p-6">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">Answer</span>
                        <p className="my-4 text-base leading-relaxed text-brand-text">{current.back}</p>
                        <span className="text-xs text-brand-text-muted">Rate how well you knew it below</span>
                      </div>
                    </div>
                  </button>
                  {revealed && (
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button variant="outline" className="text-xs" type="button" disabled={busy} onClick={() => rateSelfTest(false)}>
                        1 · Need review
                      </Button>
                      <Button className="text-xs" type="button" disabled={busy} onClick={() => rateSelfTest(true)}>
                        2 · Got it
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {current.kind === 'weak' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-brand-border bg-brand-well p-5">
                    <p className="text-xs text-brand-text-muted">{current.context}</p>
                    <p className="mt-2 text-lg font-semibold leading-snug text-brand-text"><InlineCode text={current.question} /></p>
                  </div>
                  {!revealed ? (
                    <Button className="w-full py-2.5 text-sm" type="button" onClick={() => setRevealed(true)}>
                      Reveal right answer
                    </Button>
                  ) : (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-brand-gold/40 bg-brand-gold/[.07] p-4">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">Right answer</p>
                        <p className="mt-1 text-sm leading-relaxed text-brand-text"><InlineCode text={current.answer} /></p>
                      </div>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button variant="outline" className="text-xs" type="button" disabled={busy} onClick={() => rateSelfTest(false)}>
                          1 · Still tricky
                        </Button>
                        <Button className="text-xs" type="button" disabled={busy} onClick={() => rateSelfTest(true)}>
                          2 · Nailed it
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {current.kind === 'concept' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-brand-border bg-brand-well p-5">
                    <h3 className="text-lg font-semibold text-brand-text">{current.title}</h3>
                    <p className="mt-2 text-sm text-brand-text-muted">{current.prompt}</p>
                  </div>
                  {!revealed ? (
                    <Button className="w-full py-2.5 text-sm" type="button" onClick={() => setRevealed(true)}>
                      Reveal summary
                    </Button>
                  ) : (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-brand-gold/40 bg-brand-gold/[.07] p-4 text-sm text-brand-text">
                        {current.summary}
                      </div>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button variant="outline" className="text-xs" type="button" disabled={busy} onClick={() => rateSelfTest(false)}>
                          1 · Review later
                        </Button>
                        <Button className="text-xs" type="button" disabled={busy} onClick={() => rateSelfTest(true)}>
                          2 · Got it
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {current.kind === 'review' && (
                <div className="space-y-4">
                  <div>
                    <p className="text-xs text-brand-text-muted">
                      {shortTitle(current.card.planTitle)} · {current.card.moduleTitle}
                    </p>
                    <p className="mt-1.5 text-lg font-semibold leading-snug text-brand-text"><InlineCode text={current.card.question} /></p>
                  </div>
                  <div className="space-y-2">
                    {current.card.options.map((opt, oi) => {
                      const picked = selectedOpt === oi;
                      const isRight = reviewResult && opt === reviewResult.correctOption;
                      const isWrongPick = reviewResult && picked && !reviewResult.correct;
                      return (
                        <button
                          key={oi}
                          type="button"
                          disabled={busy || Boolean(reviewResult)}
                          onClick={() => answerReviewCard(oi)}
                          className={`w-full rounded-xl border px-4 py-3 text-left text-sm transition ${
                            isRight
                              ? 'border-emerald-500/60 bg-emerald-500/15 font-medium text-brand-text'
                              : isWrongPick
                                ? 'border-red-500/60 bg-red-500/15 text-brand-text'
                                : 'border-brand-border bg-brand-well text-brand-text hover:border-brand-gold/60'
                          }`}
                        >
                          <InlineCode text={opt} />
                        </button>
                      );
                    })}
                  </div>
                  {reviewResult && (
                    <div className="space-y-3">
                      <div className={`rounded-xl border p-4 text-sm ${reviewResult.correct ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-amber-500/40 bg-amber-500/10'}`}>
                        <p className="font-semibold">{reviewResult.correct ? 'Spot on!' : <>Answer: <InlineCode text={reviewResult.correctOption} /></>}</p>
                        {reviewResult.explanation && <p className="mt-1 text-brand-text-muted"><InlineCode text={reviewResult.explanation} /></p>}
                      </div>
                      <div className="flex justify-end">
                        <Button className="text-xs" type="button" onClick={advance}>
                          {idx + 1 >= total ? 'Finish sprint →' : 'Next item →'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </Modal>
  );
};
