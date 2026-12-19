import React, { useEffect, useState } from 'react';
import * as db from '../services/db';
import { renderMarkdown } from '../lib/markdown';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { CheckIcon } from './icons/CheckIcon';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Checkbox } from '@/src/components/ui/checkbox';
import { Progress } from '@/src/components/ui/progress';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { ChevronRight, CircleAlert } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/src/components/ui/collapsible';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

const VERDICT: Record<db.ProjectFeedback['verdict'], { label: string; tone: string }> = {
  great: { label: 'Great work', tone: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' },
  good: { label: 'Good, with a few gaps', tone: 'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-400' },
  'not-yet': { label: 'Not there yet', tone: 'border-red-500/35 bg-red-500/15 text-red-700 dark:text-red-400' },
};
const md = (t: string) => ({ __html: renderMarkdown(t) });

const Feedback: React.FC<{ f: db.ProjectFeedback }> = ({ f }) => (
  <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-3">
      <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${VERDICT[f.verdict]?.tone ?? ''}`}>
        {VERDICT[f.verdict]?.label ?? f.verdict}
      </span>
      <p className="text-sm text-brand-text-muted">{f.summary}</p>
    </div>
    {f.strengths.length > 0 && (
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">What went well</h3>
        <ul className="mt-2 space-y-1.5 text-sm">
          {f.strengths.map((s, i) => (
            <li key={i} className="flex gap-2">
              <CheckIcon className="mt-1 h-4 w-4 flex-shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span>{s}</span>
            </li>
          ))}
        </ul>
      </div>
    )}
    {f.improvements.length > 0 && (
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">To improve</h3>
        <ol className="mt-2 space-y-3">
          {f.improvements.map((x, i) => (
            <li key={i} className="rounded-xl border border-brand-border bg-brand-well p-4">
              <p className="text-sm font-semibold text-brand-text">{x.point}</p>
              <div className="prose mt-1.5 max-w-none text-sm" dangerouslySetInnerHTML={md(x.how)} />
            </li>
          ))}
        </ol>
      </div>
    )}
    {f.nextStep && (
      <div className="rounded-xl border border-brand-accent/35 bg-brand-accent/10 p-4 text-sm">
        <span className="font-semibold text-brand-gold-text">Next step: </span>
        <span className="text-brand-text">{f.nextStep}</span>
      </div>
    )}
  </div>
);

export const ProjectView: React.FC<{ planId: string; moduleId: string; moduleTitle: string; onBack: () => void }> = ({
  planId,
  moduleId,
  moduleTitle,
  onBack,
}) => {
  const draftKey = `lwa:project-draft:${moduleId}`;
  const checkKey = `lwa:project-steps:${moduleId}`;

  const [state, setState] = useState<db.ProjectState | null>(null);
  const [work, setWork] = useState<string>(() => {
    try { return localStorage.getItem(draftKey) || ''; } catch { return ''; }
  });
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(checkKey) || '[]');
      return new Set(Array.isArray(raw) ? raw.filter((n): n is number => typeof n === 'number') : []);
    } catch { return new Set(); }
  });
  const [editorMode, setEditorMode] = useState<'write' | 'preview'>('write');
  const [busy, setBusy] = useState<'' | 'making' | 'checking'>('');
  const [error, setError] = useState('');
  const activeKeyRef = React.useRef(draftKey);

  // Reload draft & checked steps when switching modules so module A's draft never overwrites module B's.
  useEffect(() => {
    activeKeyRef.current = draftKey;
    try { setWork(localStorage.getItem(draftKey) || ''); } catch { setWork(''); }
    try {
      const raw = JSON.parse(localStorage.getItem(checkKey) || '[]');
      setCheckedSteps(new Set(Array.isArray(raw) ? raw.filter((n): n is number => typeof n === 'number') : []));
    } catch { setCheckedSteps(new Set()); }
  }, [draftKey, checkKey]);

  const updateWork = (next: string | ((prev: string) => string)) => {
    setWork(prev => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      try {
        if (resolved) localStorage.setItem(activeKeyRef.current, resolved);
        else localStorage.removeItem(activeKeyRef.current);
      } catch { /* ignore */ }
      return resolved;
    });
  };

  const toggleStep = (idx: number) => {
    setCheckedSteps(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      try { localStorage.setItem(checkKey, JSON.stringify([...next])); } catch { /* ignore */ }
      return next;
    });
  };

  const run = async (kind: 'making' | 'checking', fn: () => Promise<db.ProjectState>) => {
    const targetKey = draftKey;
    setBusy(kind);
    setError('');
    try {
      const next = await fn();
      if (kind === 'checking') {
        try { localStorage.removeItem(targetKey); } catch { /* ignore */ }
      }
      if (activeKeyRef.current !== targetKey) return;
      setState(next);
      if (kind === 'checking') {
        setWork('');
        notify('Feedback ready!');
      }
    } catch (e: any) {
      if (activeKeyRef.current !== targetKey) return;
      setError(e?.message || 'That did not work. Please try again.');
    } finally {
      if (activeKeyRef.current === targetKey) setBusy('');
    }
  };

  useEffect(() => {
    let alive = true;
    setState(null);
    setError('');
    db.getProject(planId, moduleId)
      .then(next => { if (alive) setState(next); })
      .catch((e: any) => { if (alive) setError(e?.message || 'The project could not be loaded.'); });
    return () => { alive = false; };
  }, [planId, moduleId]);

  const p = state?.project;
  const latest = state?.submissions[0];

  const exportBrief = () => {
    if (!p) return;
    const body = [
      `# ${p.title}`,
      `Module: ${moduleTitle}`,
      '',
      p.brief,
      '',
      '## Steps',
      ...p.steps.map((s, i) => `${i + 1}. ${s}`),
      '',
      '## Deliverable',
      p.deliverable,
      '',
      '## Grading Criteria',
      ...p.criteria.map(c => `- ${c}`),
    ].join('\n');
    const blob = new Blob([body + '\n'], { type: 'text/markdown;charset=utf-8' });
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = `${p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(u);
  };

  const stepsDone = p ? p.steps.filter((_, i) => checkedSteps.has(i)).length : 0;
  const stepsPct = p && p.steps.length ? Math.round((stepsDone / p.steps.length) * 100) : 0;

  return (
    <div className="page space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader title={p?.title || 'Module project'} intro={moduleTitle} onBack={onBack} />
        {p && (
          <div className="flex items-center gap-2">
            {latest && (
              <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${VERDICT[latest.feedback.verdict]?.tone ?? ''}`}>
                {VERDICT[latest.feedback.verdict]?.label ?? latest.feedback.verdict}
              </span>
            )}
            <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={exportBrief}>
              Export brief (.md)
            </Button>
          </div>
        )}
      </div>

      {error && <Alert variant="destructive" role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}

      {!state ? (!error && <LoadingSpinner />) : !p ? (
        <div className="card mx-auto max-w-2xl p-10 text-center">
          <span className="inline-flex rounded-full border border-brand-accent/35 bg-brand-accent/10 px-3 py-1 text-xs font-semibold text-brand-gold-text">
            Hands-on Project Studio
          </span>
          <h2 className="mt-3 text-2xl font-semibold">Put this module into practice</h2>
          <p className="mx-auto mt-2 max-w-prose text-sm text-brand-text-muted">
            Generate a tailored real-world project brief with step-by-step milestones and rubric criteria. Hand in your work as many times as you like for structured teacher feedback.
          </p>
          <Button className="mt-6 px-6 py-2.5 text-sm"
            onClick={() => run('making', () => db.makeProject(planId, moduleId))}
            disabled={!!busy}
          >
            {busy === 'making' ? 'Designing your project…' : 'Create the project'}
          </Button>
        </div>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* Left: Brief + Interactive Step Checklist + Rubric */}
          <section className="card space-y-6 p-6 sm:p-8">
            <div className="prose max-w-none text-[16px] leading-[1.75]" dangerouslySetInnerHTML={md(p.brief)} />

            {/* Interactive Steps Checklist */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Build checklist</h2>
                <span className="text-xs tabular-nums text-brand-text-muted">{stepsDone} / {p.steps.length} done</span>
              </div>
              <Progress value={stepsPct} className="mt-2 h-1.5" />
              <ol className="mt-3 space-y-2">
                {p.steps.map((s, i) => {
                  const done = checkedSteps.has(i);
                  return (
                    <li key={i}>
                      <label className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition ${
                        done ? 'border-emerald-500/30 bg-emerald-500/[.07] text-brand-text-muted line-through' : 'border-brand-border bg-brand-text/[.02] hover:bg-brand-surface-light/50'
                      }`}>
                        <Checkbox
                          checked={done}
                          onCheckedChange={() => toggleStep(i)}
                          className="mt-1 flex-shrink-0"
                        />
                        <span dangerouslySetInnerHTML={md(s)} className="[&>p]:inline" />
                      </label>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="rounded-xl border border-brand-accent/30 bg-brand-well p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-brand-accent">What to hand in</h2>
              <p className="mt-1 text-sm text-brand-text">{p.deliverable}</p>
            </div>

            <div>
              <h2 className="text-base font-semibold">Grading rubric</h2>
              <ul className="mt-2.5 space-y-2 text-sm">
                {p.criteria.map((c, i) => (
                  <li key={i} className="flex gap-2 text-brand-text-muted">
                    <CheckIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-accent" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Right: Submission Workspace + Feedback */}
          <div className="space-y-4">
            <section className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border px-5 py-3.5">
                <div>
                  <h2 className="text-base font-semibold">{latest ? 'Revise & resubmit' : 'Your submission'}</h2>
                  <p className="text-xs text-brand-text-muted">Draft auto-saves locally as you type.</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {latest && !work.trim() && (
                    <Button variant="outline" className="px-2.5 py-1 text-xs"
                      type="button"
                      onClick={() => updateWork(latest.work)}
                    >
                      Load last attempt
                    </Button>
                  )}
                  <ToggleGroup type="single" value={editorMode} variant="segmented" size="auto" className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-[11px] gap-0">
                    <ToggleGroupItem value="write"
                     
                     
                      onClick={() => setEditorMode('write')}
                      className="rounded-full px-2.5 py-0.5"
                    >
                      Write
                    </ToggleGroupItem>
                    <ToggleGroupItem value="preview"
                     
                     
                      onClick={() => setEditorMode('preview')}
                      className="rounded-full px-2.5 py-0.5"
                    >
                      Preview
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
              </div>

              {editorMode === 'write' ? (
                <textarea
                  id="project-work"
                  className="w-full resize-y bg-transparent p-5 font-mono text-[13.5px] leading-relaxed text-brand-text placeholder:text-brand-text-muted/60 focus:outline-none"
                  rows={13}
                  value={work}
                  onChange={e => updateWork(e.target.value)}
                  placeholder="Paste your code, solution, or Markdown write-up here…"
                  spellCheck={false}
                />
              ) : (
                <div className="min-h-[280px] p-5">
                  {work.trim() ? (
                    <div className="prose max-w-none text-sm" dangerouslySetInnerHTML={md(work)} />
                  ) : (
                    <p className="text-sm text-brand-text-muted">Nothing to preview yet.</p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-border bg-brand-surface-light/25 px-5 py-3">
                <div className="flex items-center gap-2 text-xs text-brand-text-muted">
                  <Tooltip><TooltipTrigger asChild><button
                    type="button"
                    onClick={() => updateWork(prev => `${prev}${prev && !prev.endsWith('\n') ? '\n' : ''}\`\`\`\n\n\`\`\``)}
                    className="rounded border border-brand-border px-2 py-0.5 font-mono hover:text-brand-text"
                   
                  >
                    {'</>'}
                  </button></TooltipTrigger><TooltipContent>Insert code block</TooltipContent></Tooltip>
                  <span className="tabular-nums">
                    {work.trim().length} chars {work.trim().length < 20 ? '(min 20)' : '✓'}
                  </span>
                </div>
                <Button className="px-5 py-2 text-sm"
                  onClick={() => run('checking', () => db.submitProject(planId, moduleId, work))}
                  disabled={!!busy || work.trim().length < 20}
                >
                  {busy === 'checking' ? <span className="shimmer">Grading your work…</span> : 'Submit for feedback'}
                </Button>
              </div>
            </section>

            {latest && (
              <section className="card p-6" aria-live="polite">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-semibold">Teacher feedback · Attempt #{state.submissions.length}</h2>
                  <span className="text-xs text-brand-text-muted">{new Date(latest.createdAt).toLocaleDateString()}</span>
                </div>
                <Feedback f={latest.feedback} />
              </section>
            )}

            {state.submissions.length > 1 && (
              <Collapsible className="card p-5">
                <CollapsibleTrigger className="group flex cursor-pointer items-center gap-1.5 text-sm font-semibold"><ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" aria-hidden="true" />Earlier attempts ({state.submissions.length - 1})</CollapsibleTrigger>
                <CollapsibleContent>
                <ol className="mt-4 space-y-6">
                  {state.submissions.slice(1).map((s, idx) => (
                    <li key={s.id} className="border-t border-brand-border pt-4">
                      <p className="text-xs text-brand-text-muted">
                        Attempt #{state.submissions.length - 1 - idx} · {new Date(s.createdAt).toLocaleString()}
                      </p>
                      <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-brand-well p-3 font-mono text-xs">{s.work}</pre>
                      <div className="mt-3"><Feedback f={s.feedback} /></div>
                    </li>
                  ))}
                </ol>
              </CollapsibleContent>
              </Collapsible>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
