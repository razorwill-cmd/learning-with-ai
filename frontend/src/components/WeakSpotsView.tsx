import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { renderMarkdown } from '../lib/markdown';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { RemediationCard } from './RemediationCard';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

// One question: its right answer, how often it was missed, and "Explain it" (one Claude call, not saved).
const Item: React.FC<{ w: db.WeakSpot }> = ({ w }) => {
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const explain = async () => {
    setBusy(true); setError('');
    try { setText((await db.explainWeakSpot(w)).explanation); }
    catch (e: any) { setError(e?.message || 'That didn’t work. Try again in a moment.'); }
    finally { setBusy(false); }
  };
  return (
    <li data-weak className="card p-5">
      <p className="font-medium">{w.question}</p>
      <p className="mt-1.5 text-sm"><span className="text-brand-text-muted">Right answer: </span>{w.answer}</p>
      <p className="mt-1 text-xs text-brand-text-muted">Missed {times(w.missed)}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={explain} disabled={busy} className="btn-quiet px-3 py-1.5">{busy ? 'Thinking…' : text ? 'Explain it again' : 'Explain it'}</button>
        <Link to={paths.plan(w.planId)} className="rounded-md px-3 py-1.5 text-sm text-brand-text-muted hover:text-brand-text">Open the course</Link>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-brand-bad">{error}</p>}
      <div role="status" aria-live="polite">
        {text && <div className="prose mt-3 max-w-none rounded-xl border border-brand-border bg-brand-well p-4 text-[15px] leading-[1.7]" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />}
      </div>
      <RemediationCard
        planTitle={w.planTitle}
        moduleTitle={w.moduleTitle}
        question={w.question}
        rightAnswer={w.answer}
        buttonLabel="Teach me differently (Adaptive Mini-Lesson)"
      />
    </li>
  );
};

// Weak spots: the quiz and review questions missed and not yet answered right twice in a row, by course and module.
export const WeakSpotsView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const navigate = useNavigate();
  const [items, setItems] = useState<db.WeakSpot[] | null>(null);
  const [error, setError] = useState('');
  const load = () => { setError(''); db.getWeakSpots().then(r => setItems(r.items)).catch(e => setError(e?.message || 'Your weak spots couldn’t be loaded.')); };
  useEffect(load, []);
  const groups = useMemo(() => {
    const out = new Map<string, { title: string; modules: Map<string, { title: string; list: db.WeakSpot[] }> }>();
    for (const w of items || []) {
      const p = out.get(w.planId) || { title: w.planTitle, modules: new Map() };
      const m = p.modules.get(w.moduleId) || { title: w.moduleTitle, list: [] };
      m.list.push(w); p.modules.set(w.moduleId, m); out.set(w.planId, p);
    }
    return [...out.entries()];
  }, [items]);
  const n = items?.length || 0;

  return (
    <div className="page">
      <PageHeader title="Weak spots" intro="Questions you got wrong, until you’ve answered them right twice in a row in Review." onBack={onBack} />
      {error ? <div className="space-y-4"><p className="notice-bad">{error}</p><button className="btn-quiet" onClick={load}>Try again</button></div>
        : !items ? <LoadingSpinner />
        : !n ? (
          <div className="card max-w-xl p-6">
            <h2 className="font-semibold">No weak spots</h2>
            <p className="mt-1 text-sm text-brand-text-muted">Nothing you’ve missed is waiting. Questions you get wrong in a quiz or in Review show up here.</p>
            <Link to={paths.review} className="btn-quiet mt-4 inline-flex">Go to Review</Link>
          </div>
        ) : (
          <>
            <div className="mb-6 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => navigate(paths.practiceWeak)} className="btn-primary">Practice these</button>
              <p className="text-sm text-brand-text-muted">{n === 1 ? '1 question' : `${n} questions`}. Practising early doesn’t change when Review brings them back.</p>
            </div>
            <div className="space-y-8">
              {groups.map(([planId, p]) => (
                <section key={planId} aria-label={shortTitle(p.title)}>
                  <h2 className="text-lg font-semibold">{shortTitle(p.title)}</h2>
                  {[...p.modules.entries()].map(([moduleId, m]) => (
                    <div key={moduleId} className="mt-3">
                      <h3 className="text-sm text-brand-text-muted">{m.title}</h3>
                      <ul className="mt-2 space-y-3">{m.list.map(w => <Item key={`${w.moduleId}:${w.position}`} w={w} />)}</ul>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          </>
        )}
    </div>
  );
};
