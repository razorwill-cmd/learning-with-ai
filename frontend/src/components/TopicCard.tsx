import React, { useEffect, useId, useState } from 'react';
import * as db from '../services/db';
import { LoadingSpinner } from './LoadingSpinner';

// Topic of the day, picked for this person from their courses: a short taste and one quick question, answered
// right here. The answer is remembered in this browser for the day, so a reload doesn't ask again.
const answerKey = (userId: string, topic: string) => `topic-answer:${userId}:${new Date().toDateString()}:${topic}`;
const recall = (key: string) => { try { const v = localStorage.getItem(key); return v === null ? null : Number(v); } catch { return null; } };

export const TopicCard: React.FC<{ userId: string; onBuild: (topic: string) => void }> = ({ userId, onBuild }) => {
  const id = useId();
  const [t, setT] = useState<db.DailyTopic | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    db.getTopicOfTheDay().then(x => { if (!live) return; setT(x); setPicked(recall(answerKey(userId, x.topic))); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [userId]);

  const pick = (i: number) => {
    if (picked !== null || !t) return;
    setPicked(i);
    try { localStorage.setItem(answerKey(userId, t.topic), String(i)); } catch { /* private window */ }
  };
  const q = t?.teaser;
  const right = q && picked !== null && picked === q.correctOptionIndex;

  return (
    <article className="card flex flex-1 flex-col p-5">
      <h2 className="text-sm text-brand-text-muted">Topic of the day</h2>
      {failed ? <p className="mt-2 text-sm text-brand-text-muted">Today’s topic isn’t available right now. Try again later.</p>
        : !t ? <div className="mt-4"><LoadingSpinner /></div> : <>
          <h3 className="mt-2 text-lg font-semibold leading-snug">{t.topic}</h3>
          <p className="mt-2 text-sm leading-relaxed text-brand-text-muted">{t.explainer}</p>
          {q && (
            <div className="mt-4 rounded-lg bg-brand-text/[.045] p-4">
              <p id={`${id}-q`} className="text-sm font-medium">{q.question}</p>
              <div role="group" aria-labelledby={`${id}-q`} className="mt-3 grid gap-2">
                {q.options.map((o, i) => {
                  const shown = picked !== null, isRight = i === q.correctOptionIndex, mine = i === picked;
                  const tone = !shown ? 'border-brand-border hover:bg-brand-text/[.06]' : isRight ? 'border-brand-good/60 bg-brand-good/10' : mine ? 'border-brand-bad/60 bg-brand-bad/10' : 'border-brand-border opacity-60';
                  return (
                    <button key={i} type="button" onClick={() => pick(i)} aria-pressed={mine} aria-disabled={shown || undefined}
                      className={`flex items-start gap-2.5 rounded-md border px-3 py-2 text-left text-sm transition ${tone} ${shown ? 'cursor-default' : ''}`}>
                      <span className="font-medium text-brand-text-muted" aria-hidden="true">{'ABCD'[i]}</span><span>{o}</span>
                    </button>
                  );
                })}
              </div>
              <div role="status" aria-live="polite">
                {picked !== null && <p className="mt-3 text-sm"><span className={`font-semibold ${right ? 'text-brand-good' : 'text-brand-bad'}`}>{right ? 'Correct.' : 'Not quite.'}</span> {q.explanation}</p>}
              </div>
            </div>
          )}
          <button onClick={() => onBuild(t.topic)} className="btn-quiet mt-4 self-start">Build this plan</button>
        </>}
    </article>
  );
};
