import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { notify } from './Toast';

const COLORS: Record<db.MemoryStrength, { fill: string; ring: string; label: string; badge: string; dot: string }> = {
  strong: {
    fill: '#10b981',
    ring: 'rgba(16,185,129,0.22)',
    label: 'Strong',
    badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    dot: 'bg-emerald-500',
  },
  fading: {
    fill: '#f59e0b',
    ring: 'rgba(245,158,11,0.25)',
    label: 'Fading soon',
    badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    dot: 'bg-amber-500',
  },
  weak: {
    fill: '#ef4444',
    ring: 'rgba(239,68,68,0.26)',
    label: 'Weak spot',
    badge: 'bg-red-500/15 text-red-400 border-red-500/30',
    dot: 'bg-red-500',
  },
  unstarted: {
    fill: '#94a3b8',
    ring: 'rgba(148,163,184,0.16)',
    label: 'Not started',
    badge: 'bg-brand-text/10 text-brand-text-muted border-brand-border',
    dot: 'bg-slate-400',
  },
};

const ellipsize = (s: string, max: number) => {
  const clean = shortTitle(s).trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.55 ? cut.slice(0, sp) : cut).trim()}…`;
};

interface HubNode {
  id: string;
  title: string;
  percent: number;
  x: number;
  y: number;
  orbitR: number;
  counts: Record<db.MemoryStrength, number>;
  total: number;
}

type LayoutConcept = db.GraphConcept & { x: number; y: number; hx: number; hy: number; angle: number };

export const KnowledgeGraphView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [graph, setGraph] = useState<db.KnowledgeGraph | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | db.MemoryStrength>('all');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'constellation' | 'courses'>('constellation');
  const [focusedCourseId, setFocusedCourseId] = useState<string | null>(null);
  const [selected, setSelected] = useState<db.GraphConcept | null>(null);
  const [hovered, setHovered] = useState<db.GraphConcept | null>(null);
  const [showAllLinks, setShowAllLinks] = useState(false);
  const [savingCard, setSavingCard] = useState(false);

  // Pan & zoom state for Constellation canvas
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; px: number; py: number }>({
    active: false, sx: 0, sy: 0, px: 0, py: 0,
  });

  useEffect(() => {
    db.getKnowledgeGraph()
      .then(setGraph)
      .catch((e: any) => setError(e?.message || 'Could not load your knowledge map.'));
  }, []);

  const resetViewport = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const focusCourse = (id: string | null) => {
    setFocusedCourseId(id);
    setSelected(null);
    resetViewport();
  };

  // Non-overlapping spacious layout: either focused single-course radar or spacious multi-course galaxy.
  const layout = useMemo(() => {
    const W = 1120;
    const H = 760;
    const cx = W / 2;
    const cy = H / 2;
    if (!graph) {
      return { width: W, height: H, hubs: [] as HubNode[], nodes: [] as LayoutConcept[], pos: new Map<string, { x: number; y: number }>() };
    }

    const courses = focusedCourseId
      ? graph.courses.filter(c => c.id === focusedCourseId)
      : graph.courses;

    const n = Math.max(1, courses.length);
    // Guarantee non-overlapping orbits: chord between adjacent hubs >= 2 * orbitR + 50px padding
    const maxOrbit = n === 1 ? 225 : n <= 4 ? 112 : n <= 7 ? 94 : 78;
    const minRingForChord = n <= 1 ? 0 : (maxOrbit + 26) / Math.sin(Math.PI / n);
    const ringR = n === 1 ? 0 : Math.min(265, Math.max(175, minRingForChord));
    const orbitR = n === 1 ? 225 : Math.min(maxOrbit, Math.max(66, ringR * Math.sin(Math.PI / n) - 24));

    const hubs: HubNode[] = [];
    const nodes: LayoutConcept[] = [];
    const pos = new Map<string, { x: number; y: number }>();

    courses.forEach((c, ci) => {
      const angle = (ci / n) * Math.PI * 2 - Math.PI / 2;
      const hx = cx + Math.cos(angle) * ringR;
      const hy = cy + Math.sin(angle) * ringR;
      const counts: Record<db.MemoryStrength, number> = { strong: 0, fading: 0, weak: 0, unstarted: 0 };
      c.concepts.forEach(item => { counts[item.strength]++; });
      hubs.push({ id: c.id, title: c.title, percent: c.percent, x: hx, y: hy, orbitR, counts, total: c.concepts.length });

      const m = Math.max(1, c.concepts.length);
      // Put concepts in 1 ring (or 2 concentric rings if > 16 concepts) so dots never touch each other.
      const twoRings = n > 1 && m > 14;
      c.concepts.forEach((concept, ki) => {
        const ringIdx = twoRings ? ki % 2 : 0;
        const r = twoRings ? (ringIdx === 0 ? orbitR : orbitR * 0.68) : orbitR;
        const ca = angle + (ki / m) * Math.PI * 2;
        const x = hx + Math.cos(ca) * r;
        const y = hy + Math.sin(ca) * r;
        nodes.push({ ...concept, x, y, hx, hy, angle: ca });
        pos.set(concept.id, { x, y });
      });
    });

    return { width: W, height: H, hubs, nodes, pos };
  }, [graph, focusedCourseId]);

  const q = query.trim().toLowerCase();
  const visibleNodes = useMemo(
    () =>
      layout.nodes.filter(
        n =>
          (filter === 'all' || n.strength === filter) &&
          (!q || n.label.toLowerCase().includes(q) || n.planTitle.toLowerCase().includes(q) || n.moduleTitle.toLowerCase().includes(q)),
      ),
    [layout.nodes, filter, q],
  );
  const visibleIds = useMemo(() => new Set(visibleNodes.map(n => n.id)), [visibleNodes]);

  const activeNode = hovered || selected;

  // Map conceptId -> related concepts across other courses
  const relatedForSelected = useMemo(() => {
    if (!graph || !selected) return [] as { concept: db.GraphConcept; term: string }[];
    const byId = new Map<string, db.GraphConcept>();
    graph.courses.forEach(c => c.concepts.forEach(item => byId.set(item.id, item)));
    const seen = new Set<string>();
    const out: { concept: db.GraphConcept; term: string }[] = [];
    for (const e of graph.connections) {
      const otherId = e.from === selected.id ? e.to : e.to === selected.id ? e.from : null;
      if (!otherId || seen.has(otherId)) continue;
      const other = byId.get(otherId);
      if (other) {
        seen.add(otherId);
        out.push({ concept: other, term: e.sharedTerm });
      }
    }
    return out.slice(0, 8);
  }, [graph, selected]);

  const focusedCourse = useMemo(
    () => (graph && focusedCourseId ? graph.courses.find(c => c.id === focusedCourseId) || null : null),
    [graph, focusedCourseId],
  );

  const makeFlashcard = async (c: db.GraphConcept) => {
    setSavingCard(true);
    try {
      await db.addFlashcard({
        front: `Explain "${c.label}" (from ${shortTitle(c.planTitle)})`,
        back: `Lesson: ${c.lessonTitle} — Module: ${c.moduleTitle}`,
        planId: c.planId,
        lessonId: c.lessonId,
      });
      notify('Added to your flashcards.');
    } catch (e: any) {
      notify(e?.message || 'Could not add flashcard.');
    } finally {
      setSavingCard(false);
    }
  };

  const handleWheel: React.WheelEventHandler<SVGSVGElement> = e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(z => Math.min(2.4, Math.max(0.65, Number((z + (e.deltaY < 0 ? 0.14 : -0.14)).toFixed(2)))));
  };

  const onPointerDown: React.PointerEventHandler<SVGSVGElement> = e => {
    if ((e.target as HTMLElement).closest('[data-interactive="true"]')) return;
    dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y };
  };
  const onPointerMove: React.PointerEventHandler<SVGSVGElement> = e => {
    if (!dragRef.current.active) return;
    const dx = (e.clientX - dragRef.current.sx) / zoom;
    const dy = (e.clientY - dragRef.current.sy) / zoom;
    setPan({ x: dragRef.current.px + dx, y: dragRef.current.py + dy });
  };
  const onPointerUp = () => { dragRef.current.active = false; };

  const unstartedCount = graph
    ? Math.max(0, graph.summary.totalConcepts - graph.summary.strong - graph.summary.fading - graph.summary.weak)
    : 0;

  return (
    <div className="page">
      <PageHeader
        title="Knowledge map"
        intro="Every concept across your courses, colored by live memory strength."
        onBack={onBack}
      />

      {error ? (
        <p className="notice-bad" role="alert">{error}</p>
      ) : !graph ? (
        <LoadingSpinner />
      ) : graph.courses.length === 0 ? (
        <div className="card p-8 text-center">
          <h2 className="text-xl font-semibold">Your map grows as you learn</h2>
          <p className="mt-2 text-sm text-brand-text-muted">Start a course and finish lessons to see your concepts and memory strength appear here.</p>
          <div className="mt-6"><Link to={paths.start()} className="btn-primary">Set up a course</Link></div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 4-stat clickable memory KPI strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([
              { key: 'all' as const, label: 'Total concepts', value: graph.summary.totalConcepts, dot: 'bg-brand-accent', sub: `${graph.courses.length} courses` },
              { key: 'strong' as const, label: 'Strong', value: graph.summary.strong, dot: 'bg-emerald-500', sub: 'Locked in' },
              { key: 'fading' as const, label: 'Fading soon', value: graph.summary.fading, dot: 'bg-amber-500', sub: 'Review soon' },
              { key: 'weak' as const, label: 'Weak spots', value: graph.summary.weak, dot: 'bg-red-500', sub: 'Needs practice' },
            ]).map(card => {
              const active = filter === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => setFilter(card.key)}
                  className={`rounded-xl border px-4 py-3 text-left transition ${
                    active
                      ? 'border-brand-accent bg-brand-accent/10 shadow-sm'
                      : 'border-brand-border bg-brand-surface hover:bg-brand-surface-light'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-brand-text-muted">{card.label}</span>
                    <span className={`h-2 w-2 rounded-full ${card.dot}`} />
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-2xl font-semibold tracking-tight text-brand-text">{card.value}</span>
                    <span className="text-[11px] text-brand-text-muted">{card.sub}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Toolbar: view switcher, focus breadcrumb, search */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full border border-brand-border bg-brand-surface p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('constellation')}
                  className={`rounded-full px-3 py-1 font-medium transition ${
                    viewMode === 'constellation' ? 'bg-brand-accent text-brand-on-accent shadow-sm' : 'text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  Constellation
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('courses')}
                  className={`rounded-full px-3 py-1 font-medium transition ${
                    viewMode === 'courses' ? 'bg-brand-accent text-brand-on-accent shadow-sm' : 'text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  By course
                </button>
              </div>

              {viewMode === 'constellation' && focusedCourse && (
                <button
                  type="button"
                  onClick={() => focusCourse(null)}
                  className="rounded-full border border-brand-accent/50 bg-brand-accent/10 px-3 py-1 text-xs font-medium text-brand-gold-text transition hover:bg-brand-accent/20"
                >
                  ← All courses
                </button>
              )}

              {viewMode === 'constellation' && !focusedCourse && graph.connections.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllLinks(v => !v)}
                  aria-pressed={showAllLinks}
                  className={`rounded-full border px-3 py-1 text-xs transition ${
                    showAllLinks
                      ? 'border-brand-accent/50 bg-brand-accent/10 text-brand-gold-text'
                      : 'border-brand-border text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  {showAllLinks ? 'Hide cross-links' : 'Show cross-links'}
                </button>
              )}
            </div>

            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search concepts or courses…"
              className="field-sm w-full sm:w-64"
            />
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
            {/* Left main stage: Constellation OR By-Course Matrix */}
            {viewMode === 'constellation' ? (
              <div className="card relative overflow-hidden p-3">
                {/* Floating hover HUD + zoom controls */}
                <div className="pointer-events-none absolute left-4 right-4 top-4 z-10 flex items-start justify-between gap-2">
                  <div className="pointer-events-auto">
                    {activeNode ? (
                      <div className="inline-flex items-center gap-2 rounded-full border border-brand-border bg-brand-surface/95 px-3 py-1.5 text-xs shadow-sm backdrop-blur">
                        <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: COLORS[activeNode.strength].fill }} />
                        <span className="max-w-[260px] truncate font-medium text-brand-text">{activeNode.label}</span>
                        <span className="hidden text-brand-text-muted sm:inline">· {ellipsize(activeNode.planTitle, 24)}</span>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-2 rounded-full border border-brand-border bg-brand-surface/85 px-3 py-1 text-[11px] text-brand-text-muted backdrop-blur">
                        {focusedCourse
                          ? `Focused on ${shortTitle(focusedCourse.title)}`
                          : 'Click a course hub to zoom in · Drag to pan'}
                      </div>
                    )}
                  </div>

                  <div className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-brand-border bg-brand-surface/95 p-0.5 text-xs shadow-sm backdrop-blur">
                    <button
                      type="button"
                      onClick={() => setZoom(z => Math.max(0.65, Number((z - 0.2).toFixed(2))))}
                      className="rounded-full px-2 py-0.5 text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text"
                      aria-label="Zoom out"
                    >
                      −
                    </button>
                    <button
                      type="button"
                      onClick={resetViewport}
                      className="px-1.5 py-0.5 font-mono text-[11px] text-brand-text-muted hover:text-brand-text"
                      title="Reset view"
                    >
                      {Math.round(zoom * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom(z => Math.min(2.4, Number((z + 0.2).toFixed(2))))}
                      className="rounded-full px-2 py-0.5 text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text"
                      aria-label="Zoom in"
                    >
                      +
                    </button>
                  </div>
                </div>

                <svg
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  className="h-auto w-full cursor-grab select-none active:cursor-grabbing"
                  role="img"
                  aria-label="Personal knowledge graph"
                  onWheel={handleWheel}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerLeave={onPointerUp}
                >
                  {/* Subtle radial dot grid backdrop */}
                  <defs>
                    <pattern id="kg-dots" width="28" height="28" patternUnits="userSpaceOnUse">
                      <circle cx="2" cy="2" r="1" fill="currentColor" opacity="0.07" />
                    </pattern>
                  </defs>
                  <rect width={layout.width} height={layout.height} fill="url(#kg-dots)" />

                  <g transform={`translate(${layout.width / 2}, ${layout.height / 2}) scale(${zoom}) translate(${-layout.width / 2 + pan.x}, ${-layout.height / 2 + pan.y})`}>
                    {/* Orbit guide rings around each course hub */}
                    {layout.hubs.map(h => (
                      <circle
                        key={`orb-${h.id}`}
                        cx={h.x}
                        cy={h.y}
                        r={h.orbitR}
                        fill="none"
                        stroke="currentColor"
                        strokeOpacity="0.06"
                        strokeWidth="1"
                        strokeDasharray="3 5"
                      />
                    ))}

                    {/* Cross-course connections (subtle by default, bright on hover/select or toggle) */}
                    {!focusedCourse && graph.connections.map((e, i) => {
                      if (!visibleIds.has(e.from) || !visibleIds.has(e.to)) return null;
                      const a = layout.pos.get(e.from);
                      const b = layout.pos.get(e.to);
                      if (!a || !b) return null;
                      const touchesActive = Boolean(activeNode && (e.from === activeNode.id || e.to === activeNode.id));
                      if (!showAllLinks && !touchesActive) return null;
                      const mx = (a.x + b.x) / 2;
                      const my = (a.y + b.y) / 2 - 22;
                      return (
                        <path
                          key={`x-${i}`}
                          d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                          fill="none"
                          stroke="rgb(var(--accent))"
                          strokeOpacity={touchesActive ? 0.8 : 0.22}
                          strokeWidth={touchesActive ? 2 : 1.2}
                          strokeDasharray={touchesActive ? 'none' : '4 4'}
                        >
                          <title>Shared concept: {e.sharedTerm}</title>
                        </path>
                      );
                    })}

                    {/* Spokes from course hub to its concepts */}
                    {visibleNodes.map(n => {
                      const isHot = activeNode?.id === n.id;
                      return (
                        <line
                          key={`s-${n.id}`}
                          x1={n.hx}
                          y1={n.hy}
                          x2={n.x}
                          y2={n.y}
                          stroke={isHot ? COLORS[n.strength].fill : 'currentColor'}
                          strokeOpacity={isHot ? 0.55 : 0.11}
                          strokeWidth={isHot ? 1.8 : 1}
                        />
                      );
                    })}

                    {/* Course hubs with real progress arcs */}
                    {layout.hubs.map(h => {
                      const r = focusedCourse ? 38 : 26;
                      const circ = 2 * Math.PI * r;
                      const dash = circ * (1 - h.percent / 100);
                      const short = ellipsize(h.title, focusedCourse ? 34 : 22);
                      return (
                        <g
                          key={h.id}
                          data-interactive="true"
                          className="cursor-pointer"
                          onClick={() => focusCourse(focusedCourseId === h.id ? null : h.id)}
                        >
                          <circle cx={h.x} cy={h.y} r={r + 5} fill="rgb(var(--accent))" opacity="0.08" />
                          <circle cx={h.x} cy={h.y} r={r} fill="rgb(var(--surface-2))" stroke="rgb(var(--border))" strokeWidth="2.5" />
                          <circle
                            cx={h.x}
                            cy={h.y}
                            r={r}
                            fill="none"
                            stroke="rgb(var(--accent))"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeDasharray={circ}
                            strokeDashoffset={dash}
                            transform={`rotate(-90 ${h.x} ${h.y})`}
                          />
                          <text x={h.x} y={h.y + 4} textAnchor="middle" fontSize={focusedCourse ? '14' : '11.5'} fontWeight="700" fill="currentColor">
                            {h.percent}%
                          </text>
                          {/* Clean pill label under hub */}
                          <rect
                            x={h.x - Math.min(95, short.length * 3.5 + 14)}
                            y={h.y + r + 8}
                            width={Math.min(190, short.length * 7 + 28)}
                            height="21"
                            rx="10.5"
                            fill="rgb(var(--surface))"
                            stroke="rgb(var(--border))"
                            strokeWidth="1"
                          />
                          <text x={h.x} y={h.y + r + 22} textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor" opacity="0.92">
                            {short}
                          </text>
                          <title>{`${h.title} (${h.percent}% complete · ${h.total} concepts) — click to ${focusedCourseId === h.id ? 'show all' : 'focus'}`}</title>
                        </g>
                      );
                    })}

                    {/* Concept nodes */}
                    {visibleNodes.map(n => {
                      const style = COLORS[n.strength];
                      const isSel = selected?.id === n.id;
                      const isHov = hovered?.id === n.id;
                      const showLabel = Boolean(focusedCourse) || isSel || isHov;
                      const onRight = Math.cos(n.angle) >= -0.05;
                      return (
                        <g
                          key={n.id}
                          data-interactive="true"
                          className="cursor-pointer"
                          onClick={() => setSelected(n)}
                          onMouseEnter={() => setHovered(n)}
                          onMouseLeave={() => setHovered(prev => (prev?.id === n.id ? null : prev))}
                        >
                          <circle cx={n.x} cy={n.y} r={isSel || isHov ? 15 : 10} fill={style.ring} />
                          <circle
                            cx={n.x}
                            cy={n.y}
                            r={isSel || isHov ? 8 : 6}
                            fill={style.fill}
                            stroke={isSel ? 'rgb(var(--text))' : 'rgb(var(--surface))'}
                            strokeWidth={isSel ? 2 : 1.2}
                          />
                          {showLabel && (
                            <text
                              x={n.x + (onRight ? 14 : -14)}
                              y={n.y + 4}
                              textAnchor={onRight ? 'start' : 'end'}
                              fontSize="11.5"
                              fontWeight={isSel || isHov ? '600' : '500'}
                              fill="currentColor"
                              opacity={isSel || isHov ? 1 : 0.8}
                            >
                              {ellipsize(n.label, focusedCourse ? 28 : 22)}
                            </text>
                          )}
                          <title>{`${n.label} — ${style.label} (${n.planTitle})`}</title>
                        </g>
                      );
                    })}
                  </g>
                </svg>

                {/* Legend bar */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-brand-border px-2 pt-2.5 text-xs text-brand-text-muted">
                  <div className="flex flex-wrap items-center gap-3">
                    {(['strong', 'fading', 'weak', 'unstarted'] as db.MemoryStrength[]).map(k => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setFilter(prev => (prev === k ? 'all' : k))}
                        className={`inline-flex items-center gap-1.5 transition hover:text-brand-text ${filter === k ? 'font-semibold text-brand-text' : ''}`}
                      >
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[k].fill }} />
                        {COLORS[k].label}
                      </button>
                    ))}
                  </div>
                  <span>{unstartedCount} not started · {graph.connections.length} cross-course links</span>
                </div>
              </div>
            ) : (
              /* By-Course Mastery Matrix View */
              <div className="space-y-3">
                {graph.courses.map(course => {
                  const items = course.concepts.filter(
                    n =>
                      (filter === 'all' || n.strength === filter) &&
                      (!q || n.label.toLowerCase().includes(q) || course.title.toLowerCase().includes(q) || n.moduleTitle.toLowerCase().includes(q)),
                  );
                  if (items.length === 0) return null;
                  const total = Math.max(1, course.concepts.length);
                  const cStrong = course.concepts.filter(c => c.strength === 'strong').length;
                  const cFading = course.concepts.filter(c => c.strength === 'fading').length;
                  const cWeak = course.concepts.filter(c => c.strength === 'weak').length;

                  return (
                    <section key={course.id} className="card p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold">{shortTitle(course.title)}</h2>
                          <p className="text-xs text-brand-text-muted">
                            {course.percent}% complete · {cStrong} strong · {cWeak} weak
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => { setViewMode('constellation'); focusCourse(course.id); }}
                            className="btn-quiet px-2.5 py-1 text-xs"
                          >
                            View on map
                          </button>
                          <Link to={paths.plan(course.id)} className="btn-quiet px-2.5 py-1 text-xs">
                            Open course
                          </Link>
                        </div>
                      </div>

                      {/* Segmented mastery bar */}
                      <div className="mt-3 flex h-1.5 w-full overflow-hidden rounded-full bg-brand-text/10">
                        <div style={{ width: `${(cStrong / total) * 100}%`, background: COLORS.strong.fill }} />
                        <div style={{ width: `${(cFading / total) * 100}%`, background: COLORS.fading.fill }} />
                        <div style={{ width: `${(cWeak / total) * 100}%`, background: COLORS.weak.fill }} />
                      </div>

                      {/* Concept pills */}
                      <div className="mt-3.5 flex flex-wrap gap-1.5">
                        {items.map(item => {
                          const isSel = selected?.id === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setSelected(item)}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                                isSel
                                  ? 'border-brand-accent bg-brand-accent/15 text-brand-text'
                                  : 'border-brand-border bg-brand-text/[.03] text-brand-text hover:border-brand-text/30'
                              }`}
                            >
                              <span className="h-2 w-2 rounded-full" style={{ background: COLORS[item.strength].fill }} />
                              <span>{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}

            {/* Right Inspector Panel */}
            <aside className="card space-y-4 p-5">
              {selected ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${COLORS[selected.strength].badge}`}>
                      {COLORS[selected.strength].label}
                    </span>
                    <button onClick={() => setSelected(null)} className="text-xs text-brand-text-muted hover:text-brand-text">Clear</button>
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold leading-snug">{selected.label}</h2>
                    <p className="mt-1 text-xs font-medium text-brand-text-muted">{shortTitle(selected.planTitle)}</p>
                    <p className="mt-0.5 text-xs text-brand-text-muted">{selected.moduleTitle} · {selected.lessonTitle}</p>
                  </div>
                  <div className="flex flex-col gap-2 pt-1">
                    <Link to={paths.lesson(selected.planId, selected.lessonId)} className="btn-primary text-center text-sm">Open lesson</Link>
                    <button disabled={savingCard} onClick={() => makeFlashcard(selected)} className="btn-quiet text-sm">
                      {savingCard ? 'Saving…' : '+ Add to flashcards'}
                    </button>
                    {(selected.strength === 'fading' || selected.strength === 'weak') && (
                      <Link to={selected.strength === 'weak' ? paths.practiceWeak : paths.review} className="btn-quiet text-center text-sm">
                        {selected.strength === 'weak' ? 'Practice weak spots' : 'Review now'}
                      </Link>
                    )}
                  </div>

                  {relatedForSelected.length > 0 && (
                    <div className="border-t border-brand-border pt-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">Connected concepts</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {relatedForSelected.map(({ concept, term }) => (
                          <button
                            key={concept.id}
                            type="button"
                            onClick={() => {
                              if (focusedCourseId && focusedCourseId !== concept.planId) focusCourse(null);
                              setSelected(concept);
                            }}
                            title={`Shared term: ${term}`}
                            className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-text/[.03] px-2.5 py-1 text-xs text-brand-text transition hover:border-brand-accent/60"
                          >
                            <span className="h-2 w-2 rounded-full" style={{ background: COLORS[concept.strength].fill }} />
                            <span className="max-w-[200px] truncate">{concept.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : focusedCourse ? (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-accent">Course focus</p>
                      <h2 className="mt-0.5 text-base font-semibold leading-snug">{shortTitle(focusedCourse.title)}</h2>
                    </div>
                    <button onClick={() => focusCourse(null)} className="text-xs text-brand-text-muted hover:text-brand-text">All</button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {(['strong', 'fading', 'weak', 'unstarted'] as db.MemoryStrength[]).map(k => {
                      const count = focusedCourse.concepts.filter(c => c.strength === k).length;
                      return (
                        <div key={k} className="rounded-lg border border-brand-border bg-brand-text/[.03] px-3 py-2">
                          <div className="flex items-center gap-1.5 text-brand-text-muted">
                            <span className="h-2 w-2 rounded-full" style={{ background: COLORS[k].fill }} />
                            <span>{COLORS[k].label}</span>
                          </div>
                          <div className="mt-1 text-base font-semibold text-brand-text">{count}</div>
                        </div>
                      );
                    })}
                  </div>
                  <Link to={paths.plan(focusedCourse.id)} className="btn-primary block text-center text-sm">
                    Open course
                  </Link>
                  <p className="text-xs text-brand-text-muted">Click any concept dot around the ring to inspect its lesson or make a flashcard.</p>
                </div>
              ) : (
                <div className="space-y-4 text-sm">
                  {graph.summary.weak + graph.summary.fading > 0 && (
                    <div className="rounded-xl border border-red-500/25 bg-red-500/[.07] p-3.5">
                      <p className="font-medium text-brand-text">
                        {graph.summary.weak + graph.summary.fading} concepts need a refresh
                      </p>
                      <p className="mt-0.5 text-xs text-brand-text-muted">
                        Turn red &amp; amber dots green with a quick spaced-repetition session.
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <Link to={paths.review} className="btn-primary px-3 py-1.5 text-xs">Start review</Link>
                        {graph.summary.weak > 0 && (
                          <Link to={paths.practiceWeak} className="btn-quiet px-3 py-1.5 text-xs">Weak spots</Link>
                        )}
                      </div>
                    </div>
                  )}

                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">Courses on your map</h2>
                    <p className="mt-1 text-xs text-brand-text-muted">Click a course to zoom in and read all its concept labels.</p>
                    <ul className="mt-3 space-y-2">
                      {graph.courses.map(c => {
                        const total = Math.max(1, c.concepts.length);
                        const cStrong = c.concepts.filter(x => x.strength === 'strong').length;
                        const cFading = c.concepts.filter(x => x.strength === 'fading').length;
                        const cWeak = c.concepts.filter(x => x.strength === 'weak').length;
                        return (
                          <li key={c.id}>
                            <button
                              type="button"
                              onClick={() => { setViewMode('constellation'); focusCourse(c.id); }}
                              className="w-full rounded-lg border border-brand-border bg-brand-text/[.03] px-3 py-2.5 text-left transition hover:border-brand-accent/50 hover:bg-brand-surface-light"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="truncate font-medium text-brand-text">{shortTitle(c.title)}</span>
                                <span className="flex-shrink-0 tabular-nums text-brand-text-muted">{c.percent}%</span>
                              </div>
                              <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-brand-text/10">
                                <div style={{ width: `${(cStrong / total) * 100}%`, background: COLORS.strong.fill }} />
                                <div style={{ width: `${(cFading / total) * 100}%`, background: COLORS.fading.fill }} />
                                <div style={{ width: `${(cWeak / total) * 100}%`, background: COLORS.weak.fill }} />
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              )}
            </aside>
          </div>
        </div>
      )}
    </div>
  );
};
