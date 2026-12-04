import React, { useState } from 'react';
import * as db from '../services/db';
import { renderMarkdown } from '../lib/markdown';

interface RemediationCardProps {
  planTitle: string;
  moduleTitle: string;
  question: string;
  wrongAnswer?: string;
  rightAnswer: string;
  explanation?: string;
  buttonLabel?: string;
}

export const RemediationCard: React.FC<RemediationCardProps> = ({
  planTitle,
  moduleTitle,
  question,
  wrongAnswer,
  rightAnswer,
  explanation,
  buttonLabel = 'Teach me differently',
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lesson, setLesson] = useState<db.RemediationLesson | null>(null);
  const [picked, setPicked] = useState<number | null>(null);

  const launch = async () => {
    setBusy(true);
    setError('');
    setPicked(null);
    try {
      const res = await db.remediateConcept({
        planTitle,
        moduleTitle,
        question,
        wrongAnswer,
        rightAnswer,
        explanation,
      });
      setLesson(res);
    } catch (e: any) {
      setError(e?.message || 'Could not build adaptive mini-lesson right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={launch}
        disabled={busy}
        className="rounded-lg border border-brand-accent/50 bg-brand-accent/12 px-3 py-1.5 text-xs font-semibold text-brand-gold-text transition hover:bg-brand-accent/20 disabled:opacity-50"
      >
        {busy ? 'Diagnosing gap & writing mini-lesson…' : lesson ? 'Try another angle' : `✦ ${buttonLabel}`}
      </button>

      {error && <p role="alert" className="mt-2 text-xs text-brand-bad">{error}</p>}

      {lesson && (
        <div className="mt-3 space-y-4 rounded-xl border border-brand-accent/40 bg-brand-well p-4 sm:p-5">
          {/* Misconception Diagnosis */}
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
              Adaptive Teacher · Why this trips people up
            </p>
            <p className="mt-1 text-sm text-brand-text">{lesson.misconception}</p>
          </div>

          {/* Fresh Analogy */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-accent">
              A fresh way to see it
            </p>
            <div
              className="prose mt-1.5 max-w-none text-sm leading-relaxed"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(lesson.freshExplanation) }}
            />
          </div>

          {/* Worked Example */}
          {lesson.workedExample && (
            <div className="rounded-lg border border-brand-border bg-brand-surface/70 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">
                Worked example
              </p>
              <div
                className="prose mt-1.5 max-w-none text-sm leading-relaxed"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(lesson.workedExample) }}
              />
            </div>
          )}

          {/* Brand-new Mastery Check */}
          {lesson.checkQuestion && lesson.options.length > 0 && (
            <div className="border-t border-brand-border pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">
                Quick check · Prove it clicked
              </p>
              <p className="mt-1 text-sm font-medium text-brand-text">{lesson.checkQuestion}</p>
              <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                {lesson.options.map((opt, idx) => {
                  const answered = picked !== null;
                  const isCorrect = idx === lesson.correctOptionIndex;
                  const isChosen = picked === idx;
                  let cls = 'border-brand-border bg-brand-surface text-brand-text hover:border-brand-accent/60';
                  if (answered) {
                    if (isCorrect) cls = 'border-emerald-500 bg-emerald-500/15 text-brand-text';
                    else if (isChosen) cls = 'border-brand-bad bg-brand-bad/15 text-brand-text';
                    else cls = 'border-brand-border bg-brand-surface/50 text-brand-text-muted opacity-60';
                  }
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={answered}
                      onClick={() => setPicked(idx)}
                      className={`rounded-lg border px-3 py-2 text-left text-xs leading-snug transition ${cls}`}
                    >
                      <span className="mr-1.5 font-mono font-semibold opacity-70">{String.fromCharCode(65 + idx)}.</span>
                      {opt}
                    </button>
                  );
                })}
              </div>
              {picked !== null && (
                <p
                  className={`mt-2.5 rounded-lg px-3 py-2 text-xs ${
                    picked === lesson.correctOptionIndex
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-brand-bad/15 text-brand-bad'
                  }`}
                >
                  <strong>{picked === lesson.correctOptionIndex ? 'Spot on! ' : 'Almost — '}</strong>
                  {lesson.checkExplanation}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
