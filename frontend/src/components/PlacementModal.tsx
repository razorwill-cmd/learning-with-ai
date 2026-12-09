import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import * as db from '../services/db';
import { LoadingSpinner } from './LoadingSpinner';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';

export const PlacementModal: React.FC<{
  planId: string;
  planTitle: string;
  onClose: () => void;
  onComplete: () => void;
}> = ({ planId, planTitle, onClose, onComplete }) => {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [session, setSession] = useState<db.PlacementStart | null>(null);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<db.PlacementResult | null>(null);

  useEffect(() => {
    let active = true;
    db.startPlacement(planId)
      .then(s => { if (active) setSession(s); })
      .catch((e: any) => { if (active) setError(e?.message || 'Could not start placement test.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [planId]);

  const current = session?.questions[idx];
  const total = session?.questions.length ?? 0;

  const choose = (optIdx: number) => {
    if (!current) return;
    setAnswers(prev => ({ ...prev, [current.id]: optIdx }));
  };

  const submit = async () => {
    if (!session) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await db.submitPlacement(planId, session.sessionId, answers);
      setResult(res);
      if (res.skippedModules.length > 0) onComplete();
    } catch (e: any) {
      setError(e?.message || 'Could not grade your placement test.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal label="Test out diagnostic" onClose={onClose} className="max-h-[90dvh] max-w-2xl overflow-y-auto p-6 sm:p-8" outside={false} escape={false}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-brand-text-muted">Adaptive placement</p>
            <h2 className="mt-1 text-2xl font-semibold">Test out of what you already know</h2>
            <p className="mt-1 text-sm text-brand-text-muted">{planTitle}</p>
          </div>
          <Button variant="ghost" size="icon" className="text-muted-foreground" onClick={onClose} aria-label="Close"><XMarkIcon className="h-5 w-5" /></Button>
        </div>

        {loading ? (
          <div className="py-12 text-center">
            <LoadingSpinner />
            <p className="mt-3 text-sm text-brand-text-muted">Preparing a quick diagnostic across your remaining modules…</p>
          </div>
        ) : error && !session ? (
          <div className="mt-6 space-y-4">
            <Alert variant="destructive"  role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
            <Button variant="outline" onClick={onClose}>Close</Button>
          </div>
        ) : result ? (
          <div className="mt-6 space-y-6">
            <div className="rounded-xl border border-brand-border bg-brand-surface-light/40 p-5">
              <p className="text-lg font-semibold">Score: {result.score} of {result.total}</p>
              {result.skippedModules.length > 0 ? (
                <div className="mt-3">
                  <p className="text-sm text-brand-text-muted">Marked as tested out so you can jump straight ahead:</p>
                  <ul className="mt-2 space-y-1.5">
                    {result.skippedModules.map(m => (
                      <li key={m.id} className="flex items-center gap-2 text-sm font-medium text-brand-good">
                        <CheckIcon className="h-4 w-4" />{m.title}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="mt-2 text-sm text-brand-text-muted">Starting from the beginning is the best fit for this course.</p>
              )}
            </div>

            <div className="space-y-3">
              {result.results.map(r => (
                <div key={r.id} className={`rounded-lg border p-4 text-sm ${r.correct ? 'border-brand-good/40 bg-brand-good/10' : 'border-brand-border bg-brand-text/[.02]'}`}>
                  <p className="text-xs text-brand-text-muted">{r.moduleTitle}</p>
                  <p className="mt-1 font-medium">{r.question}</p>
                  <p className="mt-1 text-xs text-brand-text-muted">
                    {r.correct ? `Correct: ${r.correctOption}` : `Correct answer: ${r.correctOption}`}
                  </p>
                  {r.explanation && <p className="mt-1 text-xs text-brand-text-muted">{r.explanation}</p>}
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <Button onClick={onClose}>Back to course</Button>
            </div>
          </div>
        ) : current ? (
          <div className="mt-6 space-y-6">
            <Progress value={((idx + 1) / Math.max(1, total)) * 100} className="h-1.5" />
            <div>
              <p className="text-xs text-brand-text-muted">Question {idx + 1} of {total} · {current.moduleTitle}</p>
              <h3 className="mt-2 text-lg font-medium leading-snug">{current.question}</h3>
            </div>
            <div className="grid gap-2.5">
              {current.options.map((opt, oi) => {
                const picked = answers[current.id] === oi;
                return (
                  <button
                    key={oi}
                    type="button"
                    onClick={() => choose(oi)}
                    className={`flex items-start gap-3 rounded-lg border p-3.5 text-left text-sm transition ${picked ? 'border-brand-gold-text bg-brand-gold/15' : 'border-brand-border bg-brand-text/[.03] hover:bg-brand-text/[.06]'}`}
                  >
                    <span className={`grid h-6 w-6 flex-shrink-0 place-items-center rounded-full text-xs font-medium ${picked ? 'bg-brand-gold text-brand-ink' : 'bg-brand-text/10'}`}>{oi + 1}</span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
            {error && <Alert variant="destructive"  role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
            <div className="flex items-center justify-between border-t border-brand-border pt-4">
              <Button variant="outline" type="button" disabled={idx === 0} onClick={() => setIdx(i => Math.max(0, i - 1))}>← Back</Button>
              {idx < total - 1 ? (
                <Button type="button" disabled={answers[current.id] === undefined} onClick={() => setIdx(i => i + 1)}>Next →</Button>
              ) : (
                <Button type="button" disabled={submitting || answers[current.id] === undefined} onClick={submit}>
                  {submitting ? <span className="shimmer">Grading…</span> : 'Finish & place me'}
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
  );
};
