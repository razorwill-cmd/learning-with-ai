import React, { useEffect, useMemo, useState } from 'react';
import { InlineCode } from './InlineCode';
import { Badge } from '@/src/components/ui/badge';
import { Dropdown } from './Dropdown';
import { Link, useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { renderMarkdown } from '../lib/markdown';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { RemediationCard } from './RemediationCard';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert, Search } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Toggle } from '@/src/components/ui/toggle';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

type SeverityFilter = 'all' | 'high' | 'medium' | 'low';

const severityMeta = (missed: number) => {
  if (missed >= 3) {
    return {
      level: 'high' as const,
      label: `High priority · Missed ${times(missed)}`,
      badge: 'border-red-500/30 bg-red-500/15 text-red-400',
      border: 'border-red-500/25',
    };
  }
  if (missed === 2) {
    return {
      level: 'medium' as const,
      label: 'Repeated · Missed twice',
      badge: 'border-amber-500/30 bg-amber-500/15 text-amber-400',
      border: 'border-amber-500/20',
    };
  }
  return {
    level: 'low' as const,
    label: 'Missed once',
    badge: 'border-brand-border bg-brand-text/[.06] text-brand-text-muted',
    border: '',
  };
};

// One weak-spot card: severity badge, self-test answer reveal, AI explanation, + Flashcard, and Adaptive Mini-Lesson.
const Item: React.FC<{ w: db.WeakSpot; hideAnswers: boolean; showContext?: boolean }> = ({
  w,
  hideAnswers,
  showContext = false,
}) => {
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [savingCard, setSavingCard] = useState(false);
  const [cardSaved, setCardSaved] = useState(false);

  // Reset per-card reveal whenever global hideAnswers toggles
  useEffect(() => {
    setRevealed(false);
  }, [hideAnswers]);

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

  const makeFlashcard = async () => {
    if (savingCard || cardSaved) return;
    setSavingCard(true);
    try {
      await db.addFlashcard({
        front: w.question,
        back: w.answer,
        planId: w.planId,
      });
      setCardSaved(true);
      notify('Added to your Flashcards deck.');
    } catch (e: any) {
      notify(e?.message || 'Could not add flashcard.');
    } finally {
      setSavingCard(false);
    }
  };

  const sev = severityMeta(w.missed);
  const answerVisible = !hideAnswers || revealed;

  return (
    <li data-weak className={`card p-5 transition hover:border-brand-gold/40 ${sev.border}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          {showContext && (
            <p className="mb-1 truncate text-xs text-brand-text-muted">
              {shortTitle(w.planTitle)} · {w.moduleTitle}
            </p>
          )}
          <p className="text-[15px] font-semibold leading-snug text-brand-text"><InlineCode text={w.question} /></p>
        </div>
        <Badge variant="outline" className={`flex-shrink-0 text-[11px] font-medium ${sev.badge}`}>
          {sev.label}
        </Badge>
      </div>

      {/* Answer box (supports Self-Test Hide Answers mode) */}
      <div className="mt-3 rounded-xl border border-brand-border bg-brand-text/[.03] px-3.5 py-2.5 text-sm">
        {answerVisible ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-brand-text">
              <span className="font-medium text-brand-text-muted">Right answer: </span>
              <InlineCode text={w.answer} />
            </p>
            {hideAnswers && (
              <button
                type="button"
                onClick={() => setRevealed(false)}
                className="text-xs text-brand-text-muted hover:text-brand-text"
              >
                Hide
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-brand-text-muted">Think of the answer first, then check yourself.</span>
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="rounded-md border border-brand-gold/40 bg-brand-gold/10 px-2.5 py-1 text-xs font-semibold text-brand-gold-text hover:bg-brand-gold/20"
            >
              Reveal answer
            </button>
          </div>
        )}
      </div>

      {/* Action Row */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={explain} disabled={busy}>
          {busy ? <span className="shimmer">Thinking…</span> : text ? 'Explain again' : 'Explain why'}
        </Button>
        <button
          type="button"
          onClick={makeFlashcard}
          disabled={savingCard || cardSaved}
          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
            cardSaved
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
              : 'border-brand-border bg-brand-surface text-brand-text-muted hover:border-brand-gold/50 hover:text-brand-text'
          }`}
        >
          {cardSaved ? 'Saved to Flashcards ✓' : savingCard ? 'Saving…' : '+ Flashcard'}
        </button>
        <Link
          to={paths.plan(w.planId)}
          className="ml-auto rounded-md px-2.5 py-1.5 text-xs font-medium text-brand-text-muted hover:text-brand-gold-text"
        >
          Open course →
        </Link>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-sm text-brand-bad">
          {error}
        </p>
      )}
      <div role="status" aria-live="polite">
        {text && (
          <div
            className="prose mt-3 max-w-none rounded-xl border border-brand-border bg-brand-well p-4 text-[15px] leading-[1.7]"
            dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }}
          />
        )}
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

// Weak spots: the quiz and review questions missed and not yet answered right twice in a row.
export const WeakSpotsView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const navigate = useNavigate();
  const [items, setItems] = useState<db.WeakSpot[] | null>(null);
  const [error, setError] = useState('');
  const [severity, setSeverity] = useState<SeverityFilter>('all');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'course' | 'missed'>('course');
  const [search, setSearch] = useState('');
  const [hideAnswers, setHideAnswers] = useState(false);

  const load = () => {
    setError('');
    db.getWeakSpots()
      .then(r => setItems(r.items))
      .catch(e => setError(e?.message || 'Your weak spots couldn’t be loaded.'));
  };

  useEffect(load, []);

  // KPI metrics
  const stats = useMemo(() => {
    const list = items || [];
    const total = list.length;
    const high = list.filter(w => w.missed >= 3).length;
    const medium = list.filter(w => w.missed === 2).length;
    const low = list.filter(w => w.missed <= 1).length;
    const totalMisses = list.reduce((sum, w) => sum + w.missed, 0);
    const courses = new Set(list.map(w => w.planId)).size;

    // Find top hotspot module
    const modCount = new Map<string, { title: string; count: number }>();
    for (const w of list) {
      const prev = modCount.get(w.moduleId) || { title: w.moduleTitle, count: 0 };
      prev.count++;
      modCount.set(w.moduleId, prev);
    }
    const topHotspot = [...modCount.values()].sort((a, b) => b.count - a.count)[0] || null;
    return { total, high, medium, low, totalMisses, courses, topHotspot };
  }, [items]);

  const courseOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of items || []) map.set(w.planId, shortTitle(w.planTitle));
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (items || []).filter(w => {
      if (severity === 'high' && w.missed < 3) return false;
      if (severity === 'medium' && w.missed !== 2) return false;
      if (severity === 'low' && w.missed > 1) return false;
      if (courseFilter !== 'all' && w.planId !== courseFilter) return false;
      if (q) {
        const hay = `${w.question} ${w.answer} ${w.planTitle} ${w.moduleTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, severity, courseFilter, search]);

  const groups = useMemo(() => {
    const out = new Map<string, { title: string; modules: Map<string, { title: string; list: db.WeakSpot[] }> }>();
    for (const w of filtered) {
      const p = out.get(w.planId) || { title: w.planTitle, modules: new Map() };
      const m = p.modules.get(w.moduleId) || { title: w.moduleTitle, list: [] };
      m.list.push(w);
      p.modules.set(w.moduleId, m);
      out.set(w.planId, p);
    }
    return [...out.entries()];
  }, [filtered]);

  const sortedByMissed = useMemo(
    () => [...filtered].sort((a, b) => b.missed - a.missed || a.planTitle.localeCompare(b.planTitle)),
    [filtered],
  );

  const hasFilters = severity !== 'all' || courseFilter !== 'all' || search.trim().length > 0;
  const n = items?.length || 0;

  return (
    <div className="page space-y-6">
      <PageHeader
        title="Weak spots"
        intro="Every missed quiz and review question stays here until you answer it right twice in a row in Review."
        onBack={onBack}
      >
        <div className="flex flex-wrap items-center gap-2">
          {n > 0 && (
            <Button className="px-4 py-1.5 text-xs"
              type="button"
              onClick={() => navigate(paths.practiceWeak)}
            >
              Practice weak spots →
            </Button>
          )}
          <Button asChild variant="outline" className="px-3 py-1.5 text-xs"><Link to={paths.review}>
            Review queue
          </Link></Button>
        </div>
      </PageHeader>

      {error ? (
        <div className="space-y-4">
          <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
          <Button variant="outline" onClick={load}>
            Try again
          </Button>
        </div>
      ) : !items ? (
        <LoadingSpinner />
      ) : !n ? (
        <div className="card max-w-xl border-emerald-500/30 bg-emerald-500/[.04] p-8">
          <Badge variant="secondary" className="bg-emerald-500/15 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-400">
            All clear
          </Badge>
          <h2 className="mt-2.5 text-lg font-semibold">No weak spots right now</h2>
          <p className="mt-1 text-sm text-brand-text-muted">
            Nothing you’ve missed is waiting. Any question you miss in a module quiz or Review will show up here for targeted practice and adaptive mini-lessons.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild className="text-xs"><Link to={paths.review}>
              Go to Review
            </Link></Button>
            <Button asChild variant="outline" className="text-xs"><Link to={paths.analytics}>
              View Analytics
            </Link></Button>
          </div>
        </div>
      ) : (
        <>
          {/* 4-Stat KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="card p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Weak spots</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{stats.total}</p>
              <p className="mt-0.5 text-xs text-brand-text-muted">Need 2 right in a row</p>
            </div>
            <div className="card p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">High priority</p>
              <p className={`mt-1 text-2xl font-semibold tabular-nums ${stats.high > 0 ? 'text-red-400' : ''}`}>
                {stats.high}
              </p>
              <p className="mt-0.5 text-xs text-brand-text-muted">Missed 3+ times</p>
            </div>
            <div className="card p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Total misses</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{stats.totalMisses}</p>
              <p className="mt-0.5 text-xs text-brand-text-muted">Across {stats.courses} {stats.courses === 1 ? 'course' : 'courses'}</p>
            </div>
            <div className="card p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Top hotspot</p>
              <p className="mt-1 truncate text-base font-semibold">
                {stats.topHotspot ? stats.topHotspot.title : '—'}
              </p>
              <p className="mt-0.5 text-xs text-brand-text-muted">
                {stats.topHotspot
                  ? `${stats.topHotspot.count} ${stats.topHotspot.count === 1 ? 'question' : 'questions'}`
                  : 'No hotspots'}
              </p>
            </div>
          </div>

          {/* Focused Practice & Self-Test Mode Banner */}
          <section className="card border-brand-gold/35 bg-gradient-to-br from-brand-surface-light/80 via-brand-surface to-brand-surface p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold">
                  {n === 1 ? '1 question' : `${n} questions`} ready for targeted drilling
                </p>
                <p className="mt-0.5 text-xs text-brand-text-muted">
                  Practicing early doesn’t reset your spaced-repetition schedule — or turn on Self-Test mode to quiz yourself right here.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Toggle pressed={hideAnswers} size="auto"
                 
                 
                  onClick={() => setHideAnswers(h => !h)}
                  className="rounded-lg border px-3.5 py-2 text-xs font-medium border-brand-border bg-brand-surface text-brand-text-muted hover:text-brand-text data-[state=on]:border-brand-gold data-[state=on]:bg-brand-gold/15 data-[state=on]:text-brand-gold-text"
                >
                  {hideAnswers ? 'Self-Test: Answers hidden' : 'Self-Test: Hide answers'}
                </Toggle>
                <Button className="px-4 py-2 text-xs"
                  type="button"
                  onClick={() => navigate(paths.practiceWeak)}
                >
                  Practice these →
                </Button>
              </div>
            </div>
          </section>

          {/* Filter, Search & Sort Toolbar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-brand-border bg-brand-surface-light/40 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ToggleGroup type="single" value={String(severity)} variant="segmented" size="auto" className="inline-flex flex-wrap gap-1 rounded-full bg-brand-text/[.06] p-0.5 text-xs">
                {([
                  ['all', `All (${stats.total})`],
                  ['high', `High priority (${stats.high})`],
                  ['medium', `Repeated (${stats.medium})`],
                  ['low', `Once (${stats.low})`],
                ] as const).map(([key, label]) => (
                  <ToggleGroupItem value={String(key)}
                   
                    key={key}
                   
                    onClick={() => setSeverity(key)}
                    className="rounded-full px-3 py-1 font-medium"
                  >
                    {label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>

              <div className="flex flex-wrap items-center gap-2">
                {courseOptions.length > 1 && (
                  <Dropdown
                    aria-label="Filter by course"
                    value={courseFilter}
                    onChange={e => setCourseFilter(e.target.value)}
                    className="field py-1.5 text-xs"
                  >
                    <option value="all">All courses</option>
                    {courseOptions.map(([id, title]) => (
                      <option key={id} value={id}>
                        {title}
                      </option>
                    ))}
                  </Dropdown>
                )}

                <Dropdown
                  aria-label="Sort weak spots"
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value as 'course' | 'missed')}
                  className="field py-1.5 text-xs"
                >
                  <option value="course">Group by course</option>
                  <option value="missed">Most missed first</option>
                </Dropdown>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <InputGroup className="flex-1"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search" className="text-sm"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search questions, answers, courses, or modules…"
              /></InputGroup>
              {hasFilters && (
                <Button variant="outline" className="px-3 py-1.5 text-xs"
                  type="button"
                  onClick={() => {
                    setSeverity('all');
                    setCourseFilter('all');
                    setSearch('');
                  }}
                >
                  Clear
                </Button>
              )}
            </div>
          </div>

          {/* Weak Spots List */}
          {filtered.length === 0 ? (
            <div className="card p-8 text-center">
              <p className="font-medium">No weak spots match your filters</p>
              <p className="mt-1 text-sm text-brand-text-muted">Try clearing your search or switching the priority filter.</p>
              <Button variant="outline" className="mt-3 text-xs"
                type="button"
                onClick={() => {
                  setSeverity('all');
                  setCourseFilter('all');
                  setSearch('');
                }}
              >
                Reset filters
              </Button>
            </div>
          ) : sortBy === 'missed' ? (
            <ul className="space-y-3">
              {sortedByMissed.map(w => (
                <Item key={`${w.moduleId}:${w.position}`} w={w} hideAnswers={hideAnswers} showContext />
              ))}
            </ul>
          ) : (
            <div className="space-y-8">
              {groups.map(([planId, p]) => {
                const courseTotal = [...p.modules.values()].reduce((s, m) => s + m.list.length, 0);
                return (
                  <section key={planId} aria-label={shortTitle(p.title)}>
                    <div className="flex items-baseline justify-between gap-2 border-b border-brand-border/60 pb-2">
                      <h2 className="text-lg font-semibold">{shortTitle(p.title)}</h2>
                      <span className="text-xs text-brand-text-muted">
                        {courseTotal} {courseTotal === 1 ? 'question' : 'questions'}
                      </span>
                    </div>
                    {[...p.modules.entries()].map(([moduleId, m]) => (
                      <div key={moduleId} className="mt-4">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
                          {m.title}
                        </h3>
                        <ul className="mt-2 space-y-3">
                          {m.list.map(w => (
                            <Item key={`${w.moduleId}:${w.position}`} w={w} hideAnswers={hideAnswers} />
                          ))}
                        </ul>
                      </div>
                    ))}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
