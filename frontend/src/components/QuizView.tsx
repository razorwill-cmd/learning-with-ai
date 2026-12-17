import React, { useEffect, useState } from 'react';
import { InlineCode } from './InlineCode';
import { PageHeader } from './Page';
import { Module } from '../types';
import { CheckIcon } from './icons/CheckIcon';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

interface QuizViewProps {
  module: Module;
  onQuizComplete: (score: number, passed: boolean, answers: number[]) => void | Promise<void>;
  onBackToPlan: () => void;
}

const PASS_THRESHOLD = 0.7; // 70% to pass (7 out of 10 correct)

const formatTime = (secs: number) => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

export const QuizView: React.FC<QuizViewProps> = ({ module, onQuizComplete, onBackToPlan }) => {
  const quiz = module.quiz || [];
  const quizLength = quiz.length;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => Array.from({ length: quizLength }, () => null));
  const [flagged, setFlagged] = useState<boolean[]>(() => Array.from({ length: quizLength }, () => false));
  const [elapsedSec, setElapsedSec] = useState(0);
  const [confirmingSubmit, setConfirmingSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Reset state if module changes
  useEffect(() => {
    setCurrentIndex(0);
    setAnswers(Array.from({ length: quizLength }, () => null));
    setFlagged(Array.from({ length: quizLength }, () => false));
    setElapsedSec(0);
    setConfirmingSubmit(false);
  }, [module.id, quizLength]);

  // Live exam timer
  useEffect(() => {
    if (!quiz.length || submitting) return;
    const id = window.setInterval(() => setElapsedSec(s => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [quiz.length, submitting]);

  const currentQuestion = quiz[currentIndex];

  // Keyboard shortcuts: A-D / 1-4 select, Left/Right navigate, F toggles flag
  useEffect(() => {
    if (!currentQuestion || submitting) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      const idxMap: Record<string, number> = { a: 0, b: 1, c: 2, d: 3, '1': 0, '2': 1, '3': 2, '4': 3 };
      if (key in idxMap && idxMap[key] < currentQuestion.options.length) {
        e.preventDefault();
        setAnswers(prev => prev.map((v, i) => (i === currentIndex ? idxMap[key] : v)));
        setConfirmingSubmit(false);
      } else if (e.key === 'ArrowRight' && currentIndex < quiz.length - 1) {
        e.preventDefault();
        setCurrentIndex(i => i + 1);
      } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        e.preventDefault();
        setCurrentIndex(i => i - 1);
      } else if (key === 'f') {
        e.preventDefault();
        setFlagged(prev => prev.map((v, i) => (i === currentIndex ? !v : v)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentIndex, currentQuestion, quiz.length, submitting]);

  if (!currentQuestion) {
    return (
      <div className="page">
        <Alert variant="destructive"><CircleAlert /><AlertDescription>This quiz has no questions.</AlertDescription></Alert>
        <Button variant="outline" className="mt-4" onClick={onBackToPlan}>Back to plan</Button>
      </div>
    );
  }

  const selectedOption = answers[currentIndex];
  const isFlagged = flagged[currentIndex];
  const answeredCount = answers.filter(a => a !== null).length;
  const unansweredCount = quiz.length - answeredCount;
  const flaggedCount = flagged.filter(Boolean).length;
  const allAnswered = unansweredCount === 0;
  const need = Math.ceil(quiz.length * PASS_THRESHOLD);

  const selectOption = (optionIndex: number) => {
    if (submitting) return;
    setAnswers(prev => prev.map((v, i) => (i === currentIndex ? optionIndex : v)));
    setConfirmingSubmit(false);
  };

  const toggleFlag = () => {
    setFlagged(prev => prev.map((v, i) => (i === currentIndex ? !v : v)));
  };

  const submitExam = () => {
    if (submitting) return;
    // Submit -1 for any unanswered question so grading counts it as incorrect
    const finalAnswers = answers.map(a => (a === null ? -1 : a));
    let correctCount = 0;
    finalAnswers.forEach((answer, index) => {
      if (answer === quiz[index].correctOptionIndex) correctCount++;
    });
    setSubmitting(true);
    const finalScore = (correctCount / quiz.length) * 100;
    const passed = (correctCount / quiz.length) >= PASS_THRESHOLD;
    Promise.resolve(onQuizComplete(Math.round(finalScore), passed, finalAnswers)).finally(() => setSubmitting(false));
  };

  const handleSubmitClick = () => {
    if (submitting) return;
    if ((!allAnswered || flaggedCount > 0) && !confirmingSubmit) {
      setConfirmingSubmit(true);
      return;
    }
    submitExam();
  };

  const jumpToNextUnansweredOrFlagged = () => {
    const idx = answers.findIndex((a, i) => a === null || flagged[i]);
    if (idx !== -1) {
      setCurrentIndex(idx);
      setConfirmingSubmit(false);
    }
  };

  const label = (i: number) => {
    const parts = [`Question ${i + 1}`];
    parts.push(answers[i] !== null ? 'answered' : 'unanswered');
    if (flagged[i]) parts.push('flagged');
    return parts.join(', ');
  };

  return (
    <div className="page">
      <PageHeader
        title={module.title}
        intro={`Question ${currentIndex + 1} of ${quiz.length} · Exam mode · ${formatTime(elapsedSec)}`}
        onBack={onBackToPlan}
      />

      {/* Mobile compact navigator row (below 1024px) */}
      <div className="mb-4 lg:hidden">
        <ol aria-label="Your answers" className="flex gap-1">
          {quiz.map((_, i) => {
            const isAns = answers[i] !== null;
            const isFlg = flagged[i];
            const isCur = i === currentIndex;
            const bg = isCur
              ? 'bg-brand-accent'
              : isFlg
              ? 'bg-brand-gold'
              : isAns
              ? 'bg-brand-text/60'
              : 'bg-brand-text/15';
            return (
              <li key={i} className="flex-1">
                <button
                  type="button"
                  onClick={() => { setCurrentIndex(i); setConfirmingSubmit(false); }}
                  aria-label={label(i)}
                  className={`block h-2.5 w-full rounded-full transition ${bg}`}
                >
                  <span className="sr-only">{label(i)}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-2 text-sm text-brand-text-muted">
          {answeredCount} of {quiz.length} answered
          {flaggedCount > 0 && ` · ${flaggedCount} flagged`}
          {' · '}need {need} to pass
        </p>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="card p-6 sm:p-9">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-text-muted">
            <span className="font-medium uppercase tracking-wide">
              Question {currentIndex + 1} of {quiz.length}
            </span>
            <Toggle pressed={isFlagged} size="auto"
             
              onClick={toggleFlag}
             
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium border-brand-border text-brand-text-muted hover:border-brand-text/40 hover:text-brand-text data-[state=on]:border-brand-gold data-[state=on]:bg-brand-gold/15 data-[state=on]:text-brand-gold"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill={isFlagged ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 4v17M5 4h12l-2 5 2 5H5" />
              </svg>
              {isFlagged ? 'Flagged for review' : 'Flag for review'}
            </Toggle>
          </div>

          <h2 className="mt-3 max-w-[60ch] text-2xl font-semibold leading-snug">
            <InlineCode text={currentQuestion.question} />
          </h2>

          <div className="mt-6 grid gap-3 md:grid-cols-2">
            {currentQuestion.options.map((option, index) => {
              const isSelected = selectedOption === index;
              return (
                <Toggle pressed={isSelected} size="auto"
                  key={index}
                 
                  onClick={() => selectOption(index)}
                  disabled={submitting}
                 
                  className="w-full rounded-lg border p-4 text-left border-brand-border bg-brand-text/[.04] hover:border-brand-text/40 hover:bg-brand-text/[.07] data-[state=on]:border-brand-accent data-[state=on]:bg-brand-accent/15 data-[state=on]:text-brand-text data-[state=on]:ring-1 data-[state=on]:ring-brand-accent/40"
                >
                  <span
                    className={`mr-3 inline-grid h-7 w-7 place-items-center rounded-full text-sm font-medium ${
                      isSelected
                        ? 'bg-brand-accent text-brand-on-accent'
                        : 'bg-brand-text/10 text-brand-text'
                    }`}
                  >
                    {String.fromCharCode(65 + index)}
                  </span>
                  <span><InlineCode text={option} /></span>
                </Toggle>
              );
            })}
          </div>

          {confirmingSubmit && (
            <div className="mt-6 rounded-xl border border-brand-gold/40 bg-brand-gold/10 p-4 text-sm" role="alert">
              <p className="font-medium text-brand-text">
                {unansweredCount > 0 && `${unansweredCount} ${unansweredCount === 1 ? 'question is' : 'questions are'} still unanswered`}
                {unansweredCount > 0 && flaggedCount > 0 && ' · '}
                {flaggedCount > 0 && `${flaggedCount} ${flaggedCount === 1 ? 'question is' : 'questions are'} flagged for review`}
              </p>
              <p className="mt-1 text-brand-text-muted">
                Unanswered questions count as incorrect. You can review them now or submit your test as is.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="outline" className="text-xs" type="button" onClick={jumpToNextUnansweredOrFlagged}>
                  Review remaining
                </Button>
                <Button className="text-xs" type="button" onClick={submitExam} disabled={submitting}>
                  {submitting ? <span className="shimmer">Grading…</span> : 'Submit anyway'}
                </Button>
              </div>
            </div>
          )}

          <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
            <Button variant="outline" className="px-5 py-2.5"
              type="button"
              onClick={() => { setCurrentIndex(i => Math.max(0, i - 1)); setConfirmingSubmit(false); }}
              disabled={currentIndex === 0 || submitting}
            >
              ← Previous
            </Button>

            <div className="flex items-center gap-2">
              {currentIndex < quiz.length - 1 ? (
                <Button className="px-7 py-3"
                  type="button"
                  onClick={() => { setCurrentIndex(i => i + 1); setConfirmingSubmit(false); }}
                  disabled={submitting}
                >
                  Next question →
                </Button>
              ) : (
                <Button className="px-7 py-3"
                  type="button"
                  onClick={handleSubmitClick}
                  disabled={submitting || (!allAnswered && selectedOption === null && !confirmingSubmit && quiz.length === 1)}
                >
                  {submitting ? <span className="shimmer">Grading…</span> : 'Finish quiz'}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Desktop exam navigator sidebar */}
        <aside className="card hidden p-5 lg:block">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-brand-text-muted">Test navigator</h2>
            <span className="rounded-md bg-brand-text/[.06] px-2 py-0.5 font-mono text-xs text-brand-text-muted" aria-label="Elapsed time">
              {formatTime(elapsedSec)}
            </span>
          </div>

          <ol className="mt-3 grid grid-cols-5 gap-2">
            {quiz.map((_, i) => {
              const isAns = answers[i] !== null;
              const isFlg = flagged[i];
              const isCur = i === currentIndex;
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => { setCurrentIndex(i); setConfirmingSubmit(false); }}
                    aria-label={label(i)}
                    aria-current={isCur ? 'step' : undefined}
                    className={`relative grid h-10 w-full place-items-center rounded-xl text-sm font-medium transition ${
                      isCur
                        ? 'seg-on ring-2 ring-brand-gold'
                        : isAns
                        ? 'bg-brand-text/15 text-brand-text hover:bg-brand-text/20'
                        : 'bg-brand-text/[.06] text-brand-text-muted hover:bg-brand-text/12'
                    }`}
                  >
                    {isAns && !isCur ? <CheckIcon className="h-4 w-4" /> : i + 1}
                    {isFlg && (
                      <Tooltip><TooltipTrigger asChild><span
                       
                        className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-brand-gold ring-2 ring-brand-surface"
                      /></TooltipTrigger><TooltipContent>Flagged for review</TooltipContent></Tooltip>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="mt-4 space-y-1.5 text-xs text-brand-text-muted">
            <p>{answeredCount} of {quiz.length} answered{flaggedCount > 0 ? ` · ${flaggedCount} flagged` : ''}</p>
            <p>Answers are graded together when you submit. Need {need} of {quiz.length} ({Math.round(PASS_THRESHOLD * 100)}%) to pass.</p>
          </div>

          <Button variant="outline" className="mt-4 w-full py-2.5 text-sm"
            type="button"
            onClick={handleSubmitClick}
            disabled={submitting || answeredCount === 0}
          >
            {submitting ? <span className="shimmer">Grading…</span> : allAnswered ? 'Submit test' : `Submit test (${answeredCount}/${quiz.length})`}
          </Button>

          <p className="mt-3 text-[11px] text-brand-text-muted/80">
            Shortcuts: A–D answer · ←/→ move · F flag
          </p>
        </aside>
      </div>
    </div>
  );
};
