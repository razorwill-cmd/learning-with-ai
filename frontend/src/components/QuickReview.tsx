import React, { useEffect, useRef, useState } from 'react';
import * as db from '../services/db';
import { InlineCode } from './InlineCode';
import { messageOf } from '../lib/attempt';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';
import { Modal } from './Modal';

interface Props { planId: string; lessonId: string; questions: db.QuickQuestion[]; onDone: () => void }

// Two or three questions about the lesson just finished, one at a time. Skip and Escape go on to what comes next.
export const QuickReview: React.FC<Props> = ({ planId, lessonId, questions, onDone }) => {
  const [i, setI] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [result, setResult] = useState<db.QuickResult | null>(null);
  const [error, setError] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null), nextRef = useRef<HTMLButtonElement>(null);
  const q = questions[i], last = i === questions.length - 1;

  // Keyboard and screen readers follow along: the new question, then the way on.
  useEffect(() => { headingRef.current?.focus(); }, [i]);
  useEffect(() => { if (result) nextRef.current?.focus(); }, [result]);

  const answer = async (option: string) => {
    if (chosen) return;
    setChosen(option);
    setError('');
    try {
      setResult(await db.answerQuickReview(planId, lessonId, q.n, option));
    } catch (e) {
      setChosen(null);
      setError(messageOf(e, 'Your answer could not be checked. Please try again.'));
    }
  };
  const next = () => {
    if (last) return onDone();
    setChosen(null);
    setResult(null);
    setI(i + 1);
  };

  return (
    <Modal label="Quick review" onClose={onDone} outside={false} className="max-w-2xl sm:max-w-2xl">
      <div className="p-5 sm:p-8">
        <p className="text-xs text-brand-text-muted">Quick review · <span className="tabular-nums">{i + 1} of {questions.length}</span></p>
        <h2 ref={headingRef} tabIndex={-1} className="mt-2 break-words text-xl font-semibold leading-snug outline-none"><InlineCode text={q.question} /></h2>
        <div className="mt-5 grid gap-3">
          {q.options.map(option => {
            const right = option === result?.correctOption, wrong = result && option === chosen && !right;
            return (
              <button
                key={option}
                type="button"
                disabled={Boolean(chosen)}
                onClick={() => answer(option)}
                className={`flex min-w-0 items-center gap-3 rounded-xl border p-4 text-left text-sm leading-snug transition ${
                  right ? 'border-brand-good bg-brand-good/15'
                    : wrong ? 'border-brand-bad bg-brand-bad/15'
                      : result ? 'border-brand-border opacity-55'
                        : 'border-brand-border bg-brand-text/[.03] hover:border-brand-accent/60 hover:bg-brand-surface-light'}`}
              >
                <span className="min-w-0 flex-1 break-words"><InlineCode text={option} /></span>
                {right && <CheckIcon className="h-5 w-5 flex-shrink-0 text-brand-good" />}
                {wrong && <XMarkIcon className="h-5 w-5 flex-shrink-0 text-brand-bad" />}
              </button>
            );
          })}
        </div>
        {error && <Alert variant="destructive" role="alert" className="mt-5"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
        <div role="status">
          {result && (
            <div className="mt-5 text-sm leading-relaxed">
              <p className={`break-words font-semibold ${result.correct ? 'text-brand-good' : 'text-brand-bad'}`}>{result.correct ? 'Correct.' : <>Not quite. The answer is: <InlineCode text={result.correctOption} /></>}</p>
              <p className="mt-1 break-words"><InlineCode text={result.explanation} /></p>
              {!result.correct && <p className="mt-1 text-brand-text-muted">It comes back in Review tomorrow.</p>}
            </div>
          )}
        </div>
        <div className="mt-6 flex items-center justify-end gap-2">
          {!(result && last) && <Button variant="outline" onClick={onDone}>{i > 0 || result ? 'Skip the rest' : 'Skip'}</Button>}
          {result && <Button ref={nextRef} onClick={next}>{last ? 'Continue' : 'Next question'}</Button>}
        </div>
      </div>
    </Modal>
  );
};
