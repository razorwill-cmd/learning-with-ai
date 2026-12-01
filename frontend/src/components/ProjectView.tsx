import React, { useEffect, useState } from 'react';
import * as db from '../services/db';
import { renderMarkdown } from '../lib/markdown';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { CheckIcon } from './icons/CheckIcon';

const VERDICT: Record<db.ProjectFeedback['verdict'], { label: string; tone: string }> = {
  great: { label: 'Great work', tone: 'bg-brand-gold/15 text-brand-gold-text' },
  good: { label: 'Good, with a few gaps', tone: 'bg-brand-amber/15 text-brand-amber' },
  'not-yet': { label: 'Not there yet', tone: 'bg-brand-bad/15 text-brand-bad' },
};
const md = (t: string) => ({ __html: renderMarkdown(t) });

const Feedback: React.FC<{ f: db.ProjectFeedback }> = ({ f }) => (
  <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-3"><span className={`rounded-full px-3 py-1 text-sm font-medium ${VERDICT[f.verdict]?.tone ?? ''}`}>{VERDICT[f.verdict]?.label ?? f.verdict}</span><p className="text-brand-text-muted">{f.summary}</p></div>
    {f.strengths.length > 0 && <div><h3 className="font-semibold">What went well</h3><ul className="mt-2 space-y-1.5">{f.strengths.map((s, i) => <li key={i} className="flex gap-2"><CheckIcon className="mt-1 h-4 w-4 flex-shrink-0 text-brand-gold-text" /><span>{s}</span></li>)}</ul></div>}
    {f.improvements.length > 0 && <div><h3 className="font-semibold">To improve</h3><ol className="mt-2 space-y-4">{f.improvements.map((x, i) => <li key={i} className="rounded-xl bg-brand-well p-4"><p className="font-medium">{x.point}</p><div className="prose mt-2 max-w-none text-[15px]" dangerouslySetInnerHTML={md(x.how)} /></li>)}</ol></div>}
    {f.nextStep && <p className="rounded-xl border border-brand-border p-4"><span className="font-medium">Next step: </span>{f.nextStep}</p>}
  </div>
);

// A module's project: the brief, a box for the learner's work, and feedback on each attempt.
export const ProjectView: React.FC<{ planId: string; moduleId: string; moduleTitle: string; onBack: () => void }> = ({ planId, moduleId, moduleTitle, onBack }) => {
  const [state, setState] = useState<db.ProjectState | null>(null);
  const [work, setWork] = useState('');
  const [busy, setBusy] = useState<'' | 'making' | 'checking'>('');
  const [error, setError] = useState('');
  const run = async (kind: 'making' | 'checking', fn: () => Promise<db.ProjectState>) => {
    setBusy(kind); setError('');
    try { setState(await fn()); if (kind === 'checking') setWork(''); } catch (e: any) { setError(e?.message || 'That did not work. Please try again.'); } finally { setBusy(''); }
  };
  useEffect(() => { db.getProject(planId, moduleId).then(setState).catch((e: any) => setError(e?.message || 'The project could not be loaded.')); }, [planId, moduleId]);

  const p = state?.project, latest = state?.submissions[0];
  return (
    <div className="page">
      <PageHeader title={p?.title || 'Module project'} intro={moduleTitle} onBack={onBack} />
      {error && <p role="alert" className="mb-4 rounded-lg bg-brand-bad/10 p-4 text-brand-bad">{error}</p>}
      {!state ? (!error && <LoadingSpinner />) : !p ? (
        <div className="card p-8 text-center">
          <p className="text-lg font-medium">Put this module into practice</p>
          <p className="mx-auto mt-2 max-w-prose text-brand-text-muted">A short hands-on project that uses what this module taught. Hand in your work and get feedback like a teacher would give, as many times as you like.</p>
          <button onClick={() => run('making', () => db.makeProject(planId, moduleId))} disabled={!!busy} className="btn-primary mt-6">{busy === 'making' ? 'Designing your project…' : 'Create the project'}</button>
        </div>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section className="card space-y-6 p-6 sm:p-8">
            <div className="prose max-w-none text-[17px] leading-[1.75]" dangerouslySetInnerHTML={md(p.brief)} />
            <div><h2 className="text-lg font-semibold">Steps</h2><ol className="mt-3 list-decimal space-y-2 pl-5">{p.steps.map((s, i) => <li key={i} className="pl-1"><span dangerouslySetInnerHTML={md(s)} className="[&>p]:inline" /></li>)}</ol></div>
            <div className="rounded-xl bg-brand-well p-4"><h2 className="font-semibold">What to hand in</h2><p className="mt-1 text-brand-text-muted">{p.deliverable}</p></div>
            <div><h2 className="text-lg font-semibold">How it will be checked</h2><ul className="mt-3 space-y-2">{p.criteria.map((c, i) => <li key={i} className="flex gap-2"><CheckIcon className="mt-1 h-4 w-4 flex-shrink-0 text-brand-text-muted" /><span>{c}</span></li>)}</ul></div>
          </section>
          <div className="space-y-4">
            <section className="card p-6">
              <label htmlFor="project-work" className="text-lg font-medium">{latest ? 'Try again' : 'Your work'}</label>
              <textarea id="project-work" className="field mt-3 font-mono text-[14px]" rows={12} value={work} onChange={e => setWork(e.target.value)} placeholder="Paste your code, answer or write-up here" spellCheck={false} />
              <button onClick={() => run('checking', () => db.submitProject(planId, moduleId, work))} disabled={!!busy || work.trim().length < 20} className="btn-primary mt-3">{busy === 'checking' ? 'Reading your work…' : 'Get feedback'}</button>
            </section>
            {latest && <section className="card p-6" aria-live="polite"><h2 className="mb-4 text-lg font-semibold">Feedback</h2><Feedback f={latest.feedback} /></section>}
            {state.submissions.length > 1 && (
              <details className="card p-6"><summary className="cursor-pointer font-medium">Earlier attempts ({state.submissions.length - 1})</summary>
                <ol className="mt-4 space-y-6">{state.submissions.slice(1).map(s => <li key={s.id} className="border-t border-brand-border pt-4"><p className="text-sm text-brand-text-muted">{new Date(s.createdAt).toLocaleString()}</p><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-brand-well p-3 font-mono text-[13px]">{s.work}</pre><div className="mt-3"><Feedback f={s.feedback} /></div></li>)}</ol>
              </details>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
