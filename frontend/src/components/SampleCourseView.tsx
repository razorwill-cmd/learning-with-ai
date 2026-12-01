import React, { useState } from 'react';
import { LearningPlan } from '../types';
import { isSample } from '../lib/sample';
import { PageHeader } from './Page';

const MODULES = [
  ['How Memory Works', ['Why We Forget', 'Test Yourself, Don’t Reread', 'Spacing Beats Cramming']],
  ['Learning Smarter', ['Explain It Like You’re Teaching', 'See Your Own Forgetting Curve', 'Make It a Habit']],
] as const;

// Help > Sample course: what the sample course is, and a button to add it (new accounts already have it).
export const SampleCourseView: React.FC<{ plans: LearningPlan[]; onAdd: () => Promise<void>; onOpen: (plan: LearningPlan) => void; onBack: () => void }> = ({ plans, onAdd, onOpen, onBack }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const have = plans.find(isSample);
  const add = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await onAdd(); } catch (e: any) { setError(e?.message || 'The course could not be added.'); setBusy(false); }
  };
  return (
    <div className="page">
      <PageHeader title="Sample course" intro="A short, ready-made course that also shows you around the app." onBack={onBack} />
      <section className="card max-w-2xl p-6 sm:p-7">
        <h2 className="text-2xl font-semibold tracking-tight">Learn How to Learn</h2>
        <p className="mt-2 text-brand-text-muted">The science of remembering what you study, in six short lessons and two quizzes. Each lesson puts one idea into practice with a part of the app: quizzes, Review, the tutor, a code example you can run, streaks and the certificate. It costs no AI credit.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {MODULES.map(([title, lessons], i) => (
            <div key={title}>
              <h3 className="text-sm font-semibold">Module {i + 1}: {title}</h3>
              <ol className="mt-1.5 list-decimal space-y-0.5 pl-5 text-sm text-brand-text-muted">{lessons.map(l => <li key={l}>{l}</li>)}</ol>
            </div>
          ))}
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-brand-bad">{error}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {have
            ? <><button type="button" onClick={() => onOpen(have)} className="btn-primary">Open it</button><p className="text-sm text-brand-text-muted">You already have this course.</p></>
            : <button type="button" onClick={add} disabled={busy} className="btn-primary">{busy ? 'Adding…' : 'Add it to my courses'}</button>}
        </div>
      </section>
    </div>
  );
};
