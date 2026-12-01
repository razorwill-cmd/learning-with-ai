import React, { useEffect, useState } from 'react';
import { LearningPlan } from '../types';
import { isSample } from '../lib/sample';
import { shortTitle } from '../lib/progress';
import * as db from '../services/db';
import { LoadingSpinner } from './LoadingSpinner';
import { PageHeader } from './Page';

interface Props {
  userId: string;
  plans: LearningPlan[];
  isLoaded: boolean;
  onAdd: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onOpen: (plan: LearningPlan) => void;
  onBack: () => void;
}

// Help > Sample course: what the sample course is, and a button to add it (new accounts already have it).
// Its outline comes from the server, where the course itself is written.
export const SampleCourseView: React.FC<Props> = ({ userId, plans, isLoaded, onAdd, onRefresh, onOpen, onBack }) => {
  const [outline, setOutline] = useState<db.SampleOutline | null>(null);
  const [outlineFailed, setOutlineFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { db.getSampleOutline().then(setOutline).catch(() => setOutlineFailed(true)); }, []);
  const lessons = outline ? outline.modules.reduce((n, m) => n + m.lessons.length, 0) : 0;
  const have = plans.find(p => isSample(p) && p.ownerId === userId); // a sample someone shared with you isn't yours
  const add = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await onAdd(); }
    catch (e: any) {
      if (e?.status === 409) await onRefresh(); // added meanwhile (another tab): the page now offers to open it
      else setError(e?.message || 'The course could not be added.');
    } finally { setBusy(false); }
  };
  return (
    <div className="page">
      <PageHeader title="Sample course" intro="A short, ready-made course that also shows you around the app." onBack={onBack} />
      <section className="card max-w-2xl p-6 sm:p-7">
        <h2 className="text-2xl font-semibold tracking-tight">{outline ? shortTitle(outline.title) : 'Learn How to Learn'}</h2>
        <p className="mt-2 text-brand-text-muted">The science of remembering what you study{outline ? `, in ${lessons} short lessons and ${outline.modules.length} quizzes` : ''}. Each lesson puts one idea into practice with a part of the app: quizzes, Review, the tutor, a code example you can run, streaks and the certificate. It costs no AI credit.</p>
        {outlineFailed && <p className="mt-3 text-sm text-brand-text-muted">The list of lessons couldn’t load just now; you can still add the course.</p>}
        {outline && <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {outline.modules.map((m, i) => (
            <div key={m.title}>
              <h3 className="text-sm font-semibold">Module {i + 1}: {m.title}</h3>
              <ol className="mt-1.5 list-decimal space-y-0.5 pl-5 text-sm text-brand-text-muted">{m.lessons.map(l => <li key={l}>{l}</li>)}</ol>
            </div>
          ))}
        </div>}
        {error && <p role="alert" className="mt-4 text-sm text-brand-bad">{error}</p>}
        <div className="mt-6">
          {!isLoaded ? <LoadingSpinner />
            : have ? <><p className="text-sm text-brand-text-muted">You already have this course.</p><button type="button" onClick={() => onOpen(have)} className="btn-primary mt-3">Open the course</button></>
            : <button type="button" onClick={add} disabled={busy} className="btn-primary">{busy ? 'Adding…' : 'Add it to my courses'}</button>}
        </div>
      </section>
    </div>
  );
};
