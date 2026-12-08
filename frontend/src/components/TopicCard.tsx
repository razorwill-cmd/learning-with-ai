import React, { useEffect, useId, useState } from 'react';
import * as db from '../services/db';
import { LoadingSpinner } from './LoadingSpinner';
import { CheckIcon } from './icons/CheckIcon';
import { XIcon } from './icons/XIcon';

// Topic of the day, picked for this person from their courses: a short taste and one quick question, answered
// right here. The answer is remembered in this browser under the person's day (as the server counts it), and
// answers from earlier days are forgotten (a later day's stays: another time zone may be there already).
const answerKey = (userId: string, day: string) => `topic-answer:${userId}:${day}`;
const recall = (userId: string, day: string) => {
  try {
    const mine = `topic-answer:${userId}:`, key = answerKey(userId, day);
    const earlier = (k: string) => { const d = k.slice(mine.length); return !/^\d{4}-\d{2}-\d{2}$/.test(d) || d < day; }; // (or an older kind of key)
    Object.keys(localStorage).filter(k => k.startsWith(mine) && earlier(k)).forEach(k => localStorage.removeItem(k));
    const v = localStorage.getItem(key);
    return v === null ? null : Number(v);
  } catch { return null; }
};

export const TopicCard: React.FC<{ userId: string; onBuild: (topic: string) => void }> = ({ userId, onBuild }) => {
  const id = useId();
  const [t, setT] = useState<db.DailyTopic | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    db.getTopicOfTheDay().then(x => { if (!live) return; setT(x); setPicked(recall(userId, x.day)); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [userId]);

  const rollNew = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setFailed(false);
    try {
      const fresh = await db.getTopicOfTheDay(true);
      setT(fresh);
      setPicked(null);
      try { localStorage.removeItem(answerKey(userId, fresh.day)); } catch { /* ignore */ }
    } catch {
      setFailed(true);
    } finally {
      setRefreshing(false);
    }
  };

  const pick = (i: number) => {
    if (picked !== null || !t) return;
    setPicked(i);
    try { localStorage.setItem(answerKey(userId, t.day), String(i)); } catch { /* private window */ }
  };
  const q = t?.teaser;
  const right = q && picked !== null && picked === q.correctOptionIndex;

  return (
    <article className="card flex flex-1 flex-col p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm text-brand-text-muted">Topic of the day</h2>
        <button type="button" onClick={rollNew} disabled={refreshing} className="btn-quiet px-2.5 py-1 text-xs">
          {refreshing ? 'Loading…' : 'New topic'}
        </button>
      </div>
      {failed ? <p className="mt-2 text-sm text-brand-text-muted">Today’s topic isn’t available right now. Try again later.</p>
        : !t ? <div className="mt-4"><LoadingSpinner /></div> : <>
          <h3 className="mt-2 text-lg font-semibold leading-snug">{t.topic}</h3>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-brand-text-muted">{t.explainer}</p>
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
                      <span className="font-medium text-brand-text-muted" aria-hidden="true">{'ABCD'[i]}</span><span className="min-w-0 flex-1">{o}</span>
                      {shown && isRight && <span className="flex flex-shrink-0 items-center gap-1 text-xs font-medium text-brand-good"><CheckIcon className="h-3.5 w-3.5" />Correct answer</span>}
                      {shown && mine && !isRight && <span className="flex flex-shrink-0 items-center gap-1 text-xs font-medium text-brand-bad"><XIcon className="h-3.5 w-3.5" />Your answer</span>}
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
