import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircleAlert, Search } from 'lucide-react';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { plural } from '../lib/studyCalendar';
import { renderMarkdown } from '../lib/markdown';
import { InlineCode } from './InlineCode';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { RemediationCard } from './RemediationCard';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Switch } from '@/src/components/ui/switch';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';

// Weak spots: the questions missed (in a module quiz, the quick review after a lesson, or Review) and not yet answered
// right twice in a row. Grouped by course and module, most-missed first, each module with its own practice.
const SEARCH_FROM = 20;

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const back = (dueAt?: number) => {
  if (dueAt === undefined) return '';
  const days = Math.round((new Date(dueAt).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
  return dueAt <= Date.now() ? 'ready in Review now' : days <= 0 ? 'back in Review later today' : days === 1 ? 'back in Review tomorrow' : `back in Review in ${days} days`;
};
const practice = (moduleId?: string) => (moduleId ? `${paths.practiceWeak}&module=${encodeURIComponent(moduleId)}` : paths.practiceWeak);

const Item: React.FC<{ w: db.WeakSpot; showAll: boolean }> = ({ w, showAll }) => {
  const [open, setOpen] = useState(showAll);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<'no' | 'saving' | 'yes'>('no');
  useEffect(() => setOpen(showAll), [showAll]);

  const explain = async () => {
    setBusy(true);
    setError('');
    try {
      setText((await db.explainWeakSpot(w)).explanation);
    } catch (e: any) {
      setError(e?.message || 'That didn’t work. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  };
  const flashcard = async () => {
    if (saved !== 'no') return;
    setSaved('saving');
    try {
      await db.addFlashcard({ front: w.question, back: w.answer, planId: w.planId, ...(w.lessonId ? { lessonId: w.lessonId } : {}) });
      setSaved('yes');
      notify('Added to your flashcards.');
    } catch (e: any) {
      setSaved('no');
      notify(e?.message || 'Could not add the flashcard.');
    }
  };
  const right = w.rightInARow ?? 0;
  return (
    <li data-weak className="card p-4 sm:p-5">
      <p className="break-words text-[15px] font-semibold leading-snug"><InlineCode text={w.question} /></p>
      <p className="mt-1 text-xs text-brand-text-muted">
        Missed {times(w.missed)} · {right} of 2 right{w.dueAt !== undefined ? ` · ${back(w.dueAt)}` : ''}
      </p>
      <details className="group mt-3 rounded-xl border border-brand-border bg-brand-text/[.03] text-sm" open={open}
        onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary className="cursor-pointer select-none px-3.5 py-2 text-xs font-medium text-brand-text-muted hover:text-brand-text">
          {open ? 'Hide answer' : 'Show answer'}
        </summary>
        <p className="break-words px-3.5 pb-2.5"><InlineCode text={w.answer} /></p>
      </details>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" type="button" onClick={explain} disabled={busy}>
          {busy ? <span className="shimmer">Thinking…</span> : text ? 'Explain it again' : 'Explain it'}
        </Button>
        <Button variant="ghost" size="sm" type="button" onClick={flashcard} disabled={saved !== 'no'}>
          {saved === 'yes' ? 'Added to flashcards' : saved === 'saving' ? 'Adding…' : '+ Flashcard'}
        </Button>
        <Button asChild variant="ghost" size="sm" className="ml-auto">
          {w.lessonId ? <Link to={paths.lesson(w.planId, w.lessonId)}>Go to the lesson</Link> : <Link to={paths.plan(w.planId)}>Go to the course</Link>}
        </Button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-brand-bad">{error}</p>}
      <div role="status" aria-live="polite">
        {text && <div className="prose mt-3 max-w-none rounded-xl border border-brand-border bg-brand-well p-4 text-[15px] leading-[1.7]" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />}
      </div>
      {text && <RemediationCard planTitle={w.planTitle} moduleTitle={w.moduleTitle} question={w.question} rightAnswer={w.answer} buttonLabel="Explain it another way" />}
    </li>
  );
};

export const WeakSpotsView: React.FC = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState<db.WeakSpot[] | null>(null);
  const [error, setError] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [search, setSearch] = useState('');

  const load = () => {
    setError('');
    db.getWeakSpots().then(r => setItems(r.items)).catch(e => setError(e?.message || 'Your weak spots couldn’t be loaded.'));
  };
  useEffect(load, []);

  // Courses, then modules, in the order of their most-missed question (the server sends most-missed first).
  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out = new Map<string, { title: string; modules: Map<string, { title: string; list: db.WeakSpot[] }> }>();
    for (const w of items ?? []) {
      if (q && !`${w.question} ${w.answer} ${w.planTitle} ${w.moduleTitle}`.toLowerCase().includes(q)) continue;
      const p = out.get(w.planId) ?? { title: w.planTitle, modules: new Map() };
      const m = p.modules.get(w.moduleId) ?? { title: w.moduleTitle, list: [] };
      m.list.push(w);
      p.modules.set(w.moduleId, m);
      out.set(w.planId, p);
    }
    return [...out.entries()];
  }, [items, search]);

  const n = items?.length ?? 0;
  const courses = new Set((items ?? []).map(w => w.planId)).size;
  return (
    <div className="page">
      <PageHeader title="Weak spots" onBack={() => navigate(paths.home)}>
        {n > 0 && <Button asChild variant="outline"><Link to={practice() + '&adaptive=1'}>Adaptive practice</Link></Button>}
        {n > 0 && <Button onClick={() => navigate(practice())}>Practice all {n}</Button>}
      </PageHeader>
      {error ? (
        <div className="space-y-4">
          <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
          <Button variant="outline" onClick={load}>Try again</Button>
        </div>
      ) : !items ? (
        <LoadingSpinner />
      ) : !n ? (
        <section aria-label="No weak spots" className="card mx-auto max-w-2xl p-6 text-center sm:p-8">
          <h2 className="text-2xl font-semibold tracking-tight">No weak spots right now</h2>
          <p className="mx-auto mt-2 max-w-[54ch] text-brand-text-muted">A question you miss, in a quiz, after a lesson or in Review, comes here until you get it right twice in a row.</p>
          <div className="mt-6 flex justify-center gap-2">
            <Button asChild><Link to={paths.review}>Go to Review</Link></Button>
          </div>
        </section>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-brand-text-muted">
              {plural(n, 'question')} to get right twice in a row{courses > 1 ? `, in ${courses} courses` : ''}. Practising early doesn’t change when Review brings them back.
            </p>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={showAll} onCheckedChange={setShowAll} aria-label="Show all answers" />
              Show all answers
            </label>
          </div>
          {n > SEARCH_FROM && (
            <InputGroup className="mb-6"><InputGroupAddon><Search /></InputGroupAddon>
              <InputGroupInput type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search questions, answers and courses" aria-label="Search weak spots" />
            </InputGroup>
          )}
          {groups.length === 0 && <p className="py-8 text-center text-brand-text-muted">Nothing matches “{search}”.</p>}
          <div className="space-y-10">
            {groups.map(([planId, p]) => (
              <section key={planId} aria-label={shortTitle(p.title)}>
                <h2 className="border-b border-brand-border pb-2 text-lg font-semibold">{shortTitle(p.title)}</h2>
                {[...p.modules.entries()].map(([moduleId, m]) => (
                  <div key={moduleId} className="mt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="min-w-0 font-medium">{m.title} <span className="font-normal text-brand-text-muted">· {plural(m.list.length, 'question')}</span></h3>
                      <Button asChild variant="outline" size="sm"><Link to={practice(moduleId)}>Practice these</Link></Button>
                    </div>
                    <ul className="mt-3 space-y-3">
                      {m.list.map(w => <Item key={`${w.moduleId}:${w.position}`} w={w} showAll={showAll} />)}
                    </ul>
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
