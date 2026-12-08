import React, { useEffect, useMemo, useState } from 'react';
import { Dropdown } from './Dropdown';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { AudioOverviewModal } from './AudioOverviewModal';
import { useConfirm } from './Confirm';
import { attempt } from '../lib/attempt';
import * as db from '../services/db';
import { LearningPlan } from '../types';

const LAST_PLAYED_KEY = 'lwa:podcast-last-played';

const STYLE_META: Record<
  db.PodcastStyle,
  { label: string; desc: string; badge: string; bar: string }
> = {
  deep_dive: {
    label: 'Deep Dive',
    desc: 'Thorough 2-host exploration of concepts & trade-offs',
    badge: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    bar: 'bg-sky-400',
  },
  debate: {
    label: 'Debate',
    desc: 'Lively point-counterpoint discussion between hosts',
    badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    bar: 'bg-amber-400',
  },
  cram: {
    label: 'Rapid Cram',
    desc: 'Fast, high-yield exam review of key facts',
    badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    bar: 'bg-emerald-400',
  },
  eli5: {
    label: 'ELI5 Story',
    desc: 'Intuitive analogies and storytelling from first principles',
    badge: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
    bar: 'bg-violet-400',
  },
};

const STYLES: db.PodcastStyle[] = ['deep_dive', 'debate', 'cram', 'eli5'];

const estMinutes = (turns: number) => Math.max(1, Math.round((turns * 13) / 60));

const MiniWave: React.FC<{ barClass: string; active?: boolean }> = ({ barClass, active }) => (
  <span className="inline-flex items-end gap-[2px] h-3.5" aria-hidden="true">
    {[45, 90, 60, 100, 50].map((h, i) => (
      <span
        key={i}
        className={`w-[2.5px] rounded-full ${barClass} ${active ? 'animate-pulse' : 'opacity-70'}`}
        style={{ height: `${h}%`, animationDelay: `${i * 110}ms` }}
      />
    ))}
  </span>
);

interface ActiveSession {
  planId: string;
  moduleId?: string;
  moduleTitle: string;
  style: db.PodcastStyle;
  cacheKey?: string;
}

export const PodcastsLibraryView: React.FC<{
  plans?: LearningPlan[];
  onBack: () => void;
}> = ({ plans = [], onBack }) => {
  const [items, setItems] = useState<db.PodcastLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<ActiveSession | null>(null);
  const [styleFilter, setStyleFilter] = useState<'all' | db.PodcastStyle>('all');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'longest' | 'course'>('newest');
  const [showProducer, setShowProducer] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const confirm = useConfirm();

  // Episode producer state
  const [prodPlanId, setProdPlanId] = useState<string>('');
  const [prodModuleId, setProdModuleId] = useState<string>('__course__');
  const [prodStyle, setProdStyle] = useState<db.PodcastStyle>('deep_dive');

  const [lastPlayedKey, setLastPlayedKey] = useState<string>(() => {
    try {
      return localStorage.getItem(LAST_PLAYED_KEY) || '';
    } catch {
      return '';
    }
  });

  const load = () => {
    setLoading(true);
    db.getPodcastsLibrary()
      .then(setItems)
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!prodPlanId && plans.length > 0) {
      setProdPlanId(plans[0].id);
    }
  }, [plans, prodPlanId]);

  const selectedPlan = useMemo(
    () => plans.find(p => p.id === prodPlanId) || plans[0],
    [plans, prodPlanId],
  );

  const openEpisode = (ep: db.PodcastLibraryItem) => {
    try {
      localStorage.setItem(LAST_PLAYED_KEY, ep.cacheKey);
      setLastPlayedKey(ep.cacheKey);
    } catch {
      /* ignore */
    }
    setActive({
      planId: ep.planId,
      moduleId: ep.moduleId,
      moduleTitle: ep.moduleId ? ep.moduleTitle : ep.planTitle,
      style: ep.style,
      cacheKey: ep.cacheKey,
    });
  };

  const removeEpisode = async (ep: db.PodcastLibraryItem) => {
    const ok = await confirm({
      title: 'Delete this episode?',
      body: `“${ep.title}” is deleted for good, for everyone in ${ep.planTitle}. This can’t be undone.`,
      action: 'Delete episode',
      danger: true,
    });
    if (!ok) return;
    setDeleting(ep.cacheKey);
    const done = await attempt('Deleting the episode', () => db.deletePodcast(ep.cacheKey));
    setDeleting(null);
    if (!done) return;
    setItems(list => list.filter(i => i.cacheKey !== ep.cacheKey));
    if (lastPlayedKey === ep.cacheKey) {
      try {
        localStorage.removeItem(LAST_PLAYED_KEY);
      } catch {
        /* ignore */
      }
      setLastPlayedKey('');
    }
    db.getPodcastsLibrary().then(setItems).catch(() => undefined); // pick up anything else that changed
  };

  const handleProduce = () => {
    if (!selectedPlan) return;
    const mod =
      prodModuleId === '__course__'
        ? undefined
        : selectedPlan.modules.find(m => m.id === prodModuleId);
    setActive({
      planId: selectedPlan.id,
      moduleId: mod?.id,
      moduleTitle: mod ? mod.title : selectedPlan.title,
      style: prodStyle,
    });
  };

  // KPI metrics
  const stats = useMemo(() => {
    const totalTurns = items.reduce((acc, i) => acc + (i.turnCount || 0), 0);
    const totalMinutes = items.reduce((acc, i) => acc + estMinutes(i.turnCount || 0), 0);
    const courses = new Set(items.map(i => i.planId)).size;
    const fullCourse = items.filter(i => !i.moduleId).length;
    return { count: items.length, totalTurns, totalMinutes, courses, fullCourse };
  }, [items]);

  const courseOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const i of items) map.set(i.planId, i.planTitle);
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [items]);

  const styleCounts = useMemo(() => {
    const counts: Record<db.PodcastStyle, number> = {
      deep_dive: 0,
      debate: 0,
      cram: 0,
      eli5: 0,
    };
    for (const i of items) {
      if (i.style in counts) counts[i.style]++;
    }
    return counts;
  }, [items]);

  const spotlight = useMemo(() => {
    if (items.length === 0) return null;
    if (lastPlayedKey) {
      const found = items.find(i => i.cacheKey === lastPlayedKey);
      if (found) return { ep: found, isResume: true };
    }
    const sorted = [...items].sort((a, b) => b.createdAt - a.createdAt);
    return { ep: sorted[0], isResume: false };
  }, [items, lastPlayedKey]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter(ep => {
      if (styleFilter !== 'all' && ep.style !== styleFilter) return false;
      if (courseFilter !== 'all' && ep.planId !== courseFilter) return false;
      if (q) {
        const hay = `${ep.title} ${ep.planTitle} ${ep.moduleTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'longest') return (b.turnCount || 0) - (a.turnCount || 0);
      if (sortBy === 'course') return a.planTitle.localeCompare(b.planTitle) || b.createdAt - a.createdAt;
      return b.createdAt - a.createdAt;
    });
  }, [items, styleFilter, courseFilter, search, sortBy]);

  const hasActiveFilters = styleFilter !== 'all' || courseFilter !== 'all' || search.trim().length > 0;

  return (
    <div className="page">
      {active && (
        <AudioOverviewModal
          planId={active.planId}
          moduleId={active.moduleId}
          moduleTitle={active.moduleTitle}
          initialStyle={active.style}
          onClose={() => {
            setActive(null);
            load();
          }}
        />
      )}

      <PageHeader
        title="Podcast Studio"
        intro="Every 2-host episode across your courses — play with live studio cams, call in with your voice, or produce a new episode on demand."
        onBack={onBack}
      >
        {plans.length > 0 && (
          <button
            type="button"
            onClick={() => setShowProducer(s => !s)}
            className="btn-primary text-xs"
          >
            {showProducer ? 'Close producer' : '+ Produce episode'}
          </button>
        )}
      </PageHeader>

      {/* 4-Stat KPI Strip */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Episodes</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{stats.count}</p>
          <p className="mt-0.5 text-xs text-brand-text-muted">Ready for instant replay</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Listening time</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">~{stats.totalMinutes} min</p>
          <p className="mt-0.5 text-xs text-brand-text-muted">{stats.totalTurns} dialogue turns</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Courses covered</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{stats.courses}</p>
          <p className="mt-0.5 text-xs text-brand-text-muted">of {plans.length || stats.courses} active courses</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Master recaps</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{stats.fullCourse}</p>
          <p className="mt-0.5 text-xs text-brand-text-muted">
            {stats.count - stats.fullCourse} module episodes
          </p>
        </div>
      </div>

      {/* On-Demand Episode Producer */}
      {(showProducer || (!loading && items.length === 0 && plans.length > 0)) && selectedPlan && (
        <section className="card mb-6 border-brand-gold/40 bg-brand-surface-light/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">
                On-demand episode producer
              </p>
              <h2 className="mt-0.5 text-base font-semibold">Record a new 2-host episode</h2>
            </div>
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => setShowProducer(false)}
                className="text-xs text-brand-text-muted hover:text-brand-text"
              >
                Hide
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-brand-text-muted">Course</span>
              <Dropdown
                value={selectedPlan.id}
                onChange={e => {
                  setProdPlanId(e.target.value);
                  setProdModuleId('__course__');
                }}
                className="field w-full text-sm"
              >
                {plans.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </Dropdown>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-brand-text-muted">Scope</span>
              <Dropdown
                value={prodModuleId}
                onChange={e => setProdModuleId(e.target.value)}
                className="field w-full text-sm"
              >
                <option value="__course__">Full-Course Master Recap</option>
                {selectedPlan.modules.map((m, idx) => (
                  <option key={m.id} value={m.id}>
                    Module {idx + 1}: {m.title}
                  </option>
                ))}
              </Dropdown>
            </label>
          </div>

          <div className="mt-3">
            <span className="mb-1.5 block text-xs font-medium text-brand-text-muted">Show format</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {STYLES.map(s => {
                const meta = STYLE_META[s];
                const activeStyle = prodStyle === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setProdStyle(s)}
                    className={`rounded-xl border p-3 text-left transition ${
                      activeStyle
                        ? 'border-brand-gold bg-brand-gold/10 shadow-sm'
                        : 'border-brand-border bg-brand-surface hover:border-brand-text/30'
                    }`}
                  >
                    <p className="text-xs font-semibold text-brand-text">{meta.label}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-brand-text-muted">{meta.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-brand-border/60 pt-3">
            <p className="text-xs text-brand-text-muted">
              Saved episodes replay instantly; new combinations are produced live in seconds.
            </p>
            <button type="button" onClick={handleProduce} className="btn-primary text-xs">
              Record &amp; open studio →
            </button>
          </div>
        </section>
      )}

      {/* Spotlight / Continue Listening Card */}
      {!loading && spotlight && !hasActiveFilters && (
        <section className="card mb-6 overflow-hidden border-brand-gold/30 bg-gradient-to-br from-brand-surface-light/80 via-brand-surface to-brand-surface p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-gold/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-brand-gold-text">
                  <MiniWave barClass="bg-brand-gold-text" active />
                  {spotlight.isResume ? 'Continue listening' : 'Latest episode'}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    STYLE_META[spotlight.ep.style]?.badge || STYLE_META.deep_dive.badge
                  }`}
                >
                  {STYLE_META[spotlight.ep.style]?.label || 'Deep Dive'}
                </span>
                <span className="text-xs text-brand-text-muted">
                  ~{estMinutes(spotlight.ep.turnCount)} min · {spotlight.ep.turnCount} turns
                </span>
              </div>

              <h2 className="mt-2 truncate text-xl font-semibold">{spotlight.ep.title}</h2>
              <p className="mt-0.5 text-sm text-brand-text-muted">
                {spotlight.ep.planTitle}
                {' · '}
                {spotlight.ep.moduleId ? spotlight.ep.moduleTitle : 'Full-Course Master Recap'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => openEpisode(spotlight.ep)}
              className="btn-primary flex-shrink-0 px-5 py-2.5 text-sm"
            >
              ▶ Play in Studio
            </button>
          </div>
        </section>
      )}

      {/* Filter, Search & Sort Bar */}
      {!loading && items.length > 0 && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-brand-border bg-brand-surface-light/40 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap gap-1 rounded-full bg-brand-text/[.06] p-0.5 text-xs">
              <button
                aria-pressed={styleFilter === 'all'}
                type="button"
                onClick={() => setStyleFilter('all')}
                className={`rounded-full px-3 py-1 font-medium transition ${
                  styleFilter === 'all'
                    ? 'seg-on'
                    : 'text-brand-text-muted hover:text-brand-text'
                }`}
              >
                All ({items.length})
              </button>
              {STYLES.map(key => (
                <button
                  aria-pressed={styleFilter === key}
                  key={key}
                  type="button"
                  onClick={() => setStyleFilter(key)}
                  className={`rounded-full px-3 py-1 font-medium transition ${
                    styleFilter === key
                      ? 'seg-on'
                      : 'text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  {STYLE_META[key].label}
                  {styleCounts[key] > 0 ? ` (${styleCounts[key]})` : ''}
                </button>
              ))}
            </div>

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
                aria-label="Sort episodes"
                value={sortBy}
                onChange={e => setSortBy(e.target.value as 'newest' | 'longest' | 'course')}
                className="field py-1.5 text-xs"
              >
                <option value="newest">Sort: Newest</option>
                <option value="longest">Sort: Longest</option>
                <option value="course">Sort: Course</option>
              </Dropdown>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search episodes by title, course, or module…"
              className="field flex-1 py-1.5 text-sm"
            />
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setStyleFilter('all');
                  setCourseFilter('all');
                  setSearch('');
                }}
                className="btn-quiet px-3 py-1.5 text-xs"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {/* Episode Grid */}
      {loading ? (
        <LoadingSpinner />
      ) : items.length === 0 ? (
        <div className="card p-10 text-center">
          <p className="text-base font-semibold">No recorded episodes yet</p>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-brand-text-muted">
            {plans.length > 0
              ? 'Use the Episode Producer above to record your first 2-host podcast — it will be saved right here for instant replay, live voice call-ins, and audio export.'
              : 'Start a course first, then generate a 2-host podcast for any module or the entire course.'}
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="font-medium">No episodes match your filters</p>
          <p className="mt-1 text-sm text-brand-text-muted">
            Try clearing your search or switching the style/course filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setStyleFilter('all');
              setCourseFilter('all');
              setSearch('');
            }}
            className="btn-quiet mt-3 text-xs"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map(ep => {
            const meta = STYLE_META[ep.style] || STYLE_META.deep_dive;
            const isRecent = ep.cacheKey === lastPlayedKey;
            return (
              <div
                key={ep.cacheKey}
                className="card group flex flex-col justify-between transition hover:-translate-y-0.5 hover:border-brand-gold/60 hover:shadow-md"
              >
                <button
                  type="button"
                  onClick={() => openEpisode(ep)}
                  className="flex-1 rounded-[inherit] p-5 pb-4 text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <MiniWave barClass={meta.bar} />
                      <p className="truncate text-xs font-medium text-brand-text-muted">{ep.planTitle}</p>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1.5">
                      {!ep.moduleId && (
                        <span className="rounded-full border border-brand-border bg-brand-surface-light px-2 py-0.5 text-[10px] font-medium text-brand-text-muted">
                          Full Course
                        </span>
                      )}
                      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${meta.badge}`}>
                        {meta.label}
                      </span>
                    </div>
                  </div>

                  <h3 className="mt-2.5 text-lg font-semibold leading-snug group-hover:text-brand-gold-text">
                    {ep.title}
                  </h3>
                  <p className="mt-1 text-xs text-brand-text-muted">
                    {ep.moduleId ? `Module: ${ep.moduleTitle}` : 'Full-Course Master Recap'}
                  </p>
                </button>

                <div className="mx-5 mb-4 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-brand-border/60 pt-3 text-xs text-brand-text-muted">
                  <span className="flex items-center gap-2 whitespace-nowrap tabular-nums">
                    <span>~{estMinutes(ep.turnCount)} min</span>
                    <span>·</span>
                    <span>{ep.turnCount} turns</span>
                    <span>·</span>
                    <span>{new Date(ep.createdAt).toLocaleDateString()}</span>
                    {isRecent && (
                      <span className="rounded-full bg-brand-gold/15 px-2 py-0.5 text-[10px] font-medium text-brand-gold-text">
                        Last played
                      </span>
                    )}
                  </span>
                  <span className="flex flex-shrink-0 items-center gap-3">
                    {ep.canDelete && (
                      <button
                        type="button"
                        onClick={() => removeEpisode(ep)}
                        disabled={deleting === ep.cacheKey}
                        aria-label={`Delete episode: ${ep.title}`}
                        className="rounded-md px-1.5 py-0.5 font-medium text-brand-text-muted transition hover:text-red-500 disabled:opacity-50"
                      >
                        {deleting === ep.cacheKey ? 'Deleting…' : 'Delete'}
                      </button>
                    )}
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => openEpisode(ep)}
                      className="font-semibold text-brand-gold-text transition group-hover:translate-x-0.5"
                    >
                      ▶ Studio →
                    </button>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
