import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert, Search } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';

const COLORS: Record<db.MemoryStrength, { fill: string; ring: string; label: string; badge: string; dot: string }> = {
  strong: {
    fill: '#10b981',
    ring: 'rgba(16,185,129,0.24)',
    label: 'Strong',
    badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    dot: 'bg-emerald-500',
  },
  fading: {
    fill: '#f59e0b',
    ring: 'rgba(245,158,11,0.26)',
    label: 'Fading soon',
    badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    dot: 'bg-amber-500',
  },
  weak: {
    fill: '#ef4444',
    ring: 'rgba(239,68,68,0.28)',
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
  const [viewMode, setViewMode] = useState<'constellation' | 'courses' | 'bridges'>('constellation');
  const [focusedCourseId, setFocusedCourseId] = useState<string | null>(null);
  const [selected, setSelected] = useState<db.GraphConcept | null>(null);
  const [hovered, setHovered] = useState<db.GraphConcept | null>(null);
  const [showAllLinks, setShowAllLinks] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [savingCard, setSavingCard] = useState(false);

  // Pan & zoom state for Constellation canvas
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const svgRef = useRef<SVGSVGElement>(null);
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

  // Keyboard shortcuts: Esc exits fullscreen or clears selection; ←/→ cycles visible concepts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape') {
        if (fullscreen) setFullscreen(false);
        else if (selected) setSelected(null);
        else if (focusedCourseId) focusCourse(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen, selected, focusedCourseId]);

  // Non-overlapping spacious layout: either focused single-course radar or spacious multi-course galaxy.
  const layout = useMemo(() => {
    const W = 1120;
    const H = 760;
    const cx = W / 2;
    const cy = H / 2;
    if (!graph) {
      return {
        width: W,
        height: H,
        hubs: [] as HubNode[],
        nodes: [] as LayoutConcept[],
        pos: new Map<string, { x: number; y: number }>(),
      };
    }

    const courses = focusedCourseId
      ? graph.courses.filter(c => c.id === focusedCourseId)
      : graph.courses;

    const n = Math.max(1, courses.length);
    const maxOrbit = n === 1 ? 235 : n <= 4 ? 114 : n <= 7 ? 94 : 78;
    const minRingForChord = n <= 1 ? 0 : (maxOrbit + 26) / Math.sin(Math.PI / n);
    const ringR = n === 1 ? 0 : Math.min(268, Math.max(175, minRingForChord));
    const orbitR = n === 1 ? 235 : Math.min(maxOrbit, Math.max(66, ringR * Math.sin(Math.PI / n) - 24));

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

      // Sort by moduleTitle in focused mode so concepts from the same module sit together around the ring
      const ordered = focusedCourseId
        ? [...c.concepts].sort((a, b) => a.moduleTitle.localeCompare(b.moduleTitle))
        : c.concepts;

      const m = Math.max(1, ordered.length);
      const twoRings = (n > 1 && m > 14) || (n === 1 && m > 24);
      ordered.forEach((concept, ki) => {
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

  // Adjacency set for spotlight dimming when hovering or selecting a concept
  const activeNeighborIds = useMemo(() => {
    const set = new Set<string>();
    if (!graph || !activeNode) return set;
    set.add(activeNode.id);
    for (const e of graph.connections) {
      if (e.from === activeNode.id) set.add(e.to);
      else if (e.to === activeNode.id) set.add(e.from);
    }
    return set;
  }, [graph, activeNode]);

  // Concept lookup map
  const conceptById = useMemo(() => {
    const map = new Map<string, db.GraphConcept>();
    if (!graph) return map;
    graph.courses.forEach(c => c.concepts.forEach(item => map.set(item.id, item)));
    return map;
  }, [graph]);

  // Related concepts for selected node
  const relatedForSelected = useMemo(() => {
    if (!graph || !selected) return [] as { concept: db.GraphConcept; term: string }[];
    const seen = new Set<string>();
    const out: { concept: db.GraphConcept; term: string }[] = [];
    for (const e of graph.connections) {
      const otherId = e.from === selected.id ? e.to : e.to === selected.id ? e.from : null;
      if (!otherId || seen.has(otherId)) continue;
      const other = conceptById.get(otherId);
      if (other) {
        seen.add(otherId);
        out.push({ concept: other, term: e.sharedTerm });
      }
    }
    return out.slice(0, 10);
  }, [graph, selected, conceptById]);

  // Grouped cross-course bridges for the "Bridges" view
  const bridges = useMemo(() => {
    if (!graph) return [] as { term: string; pairs: { a: db.GraphConcept; b: db.GraphConcept }[] }[];
    const map = new Map<string, { a: db.GraphConcept; b: db.GraphConcept }[]>();
    const seenPair = new Set<string>();
    for (const e of graph.connections) {
      const a = conceptById.get(e.from);
      const b = conceptById.get(e.to);
      if (!a || !b) continue;
      if (q) {
        const hay = `${e.sharedTerm} ${a.label} ${b.label} ${a.planTitle} ${b.planTitle}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const pairKey = [a.id, b.id].sort().join('|');
      if (seenPair.has(pairKey)) continue;
      seenPair.add(pairKey);
      const list = map.get(e.sharedTerm) || [];
      list.push({ a, b });
      map.set(e.sharedTerm, list);
    }
    return [...map.entries()]
      .map(([term, pairs]) => ({ term, pairs }))
      .sort((x, y) => y.pairs.length - x.pairs.length || x.term.localeCompare(y.term));
  }, [graph, conceptById, q]);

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

  const exportSvg = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `knowledge-map-${new Date().toISOString().slice(0, 10)}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Exported Knowledge Map as SVG.');
  };

  const handleWheel: React.WheelEventHandler<SVGSVGElement> = e => {
    if (!e.ctrlKey && !e.metaKey && !fullscreen) return;
    e.preventDefault();
    setZoom(z => Math.min(2.6, Math.max(0.6, Number((z + (e.deltaY < 0 ? 0.14 : -0.14)).toFixed(2)))));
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

  const masteryPct = graph && graph.summary.totalConcepts > 0
    ? Math.round((graph.summary.strong / graph.summary.totalConcepts) * 100)
    : 0;

  const selectAndCenter = (concept: db.GraphConcept) => {
    setViewMode('constellation');
    if (focusedCourseId && focusedCourseId !== concept.planId) {
      setFocusedCourseId(null);
    }
    setSelected(concept);
  };

  return (
    <div className="page">
      <PageHeader
        title="Knowledge map"
        intro="Every concept across your courses, colored by live memory strength and linked across subjects."
        onBack={onBack}
      >
        {graph && graph.courses.length > 0 && viewMode === 'constellation' && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={exportSvg}>
              Export SVG
            </Button>
            <Button asChild variant="outline" className="px-3 py-1.5 text-xs"><Link to={paths.analytics}>
              Analytics →
            </Link></Button>
          </div>
        )}
      </PageHeader>

      {error ? (
        <Alert variant="destructive"  role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
      ) : !graph ? (
        <LoadingSpinner />
      ) : graph.courses.length === 0 ? (
        <div className="card p-8 text-center">
          <h2 className="text-xl font-semibold">Your map grows as you learn</h2>
          <p className="mt-2 text-sm text-brand-text-muted">Start a course and finish lessons to see your concepts and memory strength appear here.</p>
          <div className="mt-6"><Button asChild><Link to={paths.start()}>Set up a course</Link></Button></div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 4-stat clickable memory KPI strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([
              { key: 'all' as const, label: 'Total concepts', value: graph.summary.totalConcepts, dot: 'bg-brand-gold', sub: `${masteryPct}% mastered · ${graph.courses.length} courses` },
              { key: 'strong' as const, label: 'Strong', value: graph.summary.strong, dot: 'bg-emerald-500', sub: 'Locked in' },
              { key: 'fading' as const, label: 'Fading soon', value: graph.summary.fading, dot: 'bg-amber-500', sub: 'Review soon' },
              {
                key: 'weak' as const,
                label: 'Weak concepts',
                value: graph.summary.weak,
                dot: 'bg-red-500',
                sub: graph.summary.weak > 0
                  ? 'Needs practice'
                  : (graph.summary.weakQuestions ?? 0) > 0
                    ? `${graph.summary.weakQuestions} missed quiz ${graph.summary.weakQuestions === 1 ? 'Q' : 'Qs'}`
                    : 'All clear',
              },
            ]).map(card => {
              const active = filter === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => setFilter(card.key)}
                  className={`rounded-xl border px-4 py-3 text-left transition ${
                    active
                      ? 'border-brand-gold bg-brand-gold/10 shadow-sm'
                      : 'border-brand-border bg-brand-surface hover:bg-brand-surface-light'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">{card.label}</span>
                    <span className={`h-2 w-2 rounded-full ${card.dot}`} />
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-2xl font-semibold tabular-nums tracking-tight text-brand-text">{card.value}</span>
                    <span className="truncate text-[11px] text-brand-text-muted">{card.sub}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Toolbar: 3-mode view switcher, focus breadcrumb, links toggle, search */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <ToggleGroup type="single" value={String(viewMode)} variant="segmented" size="auto" className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-xs gap-0">
                {([
                  ['constellation', 'Constellation'],
                  ['courses', 'By course'],
                  ['bridges', `Bridges (${bridges.length})`],
                ] as const).map(([mode, lbl]) => (
                  <ToggleGroupItem value={String(mode)}
                   
                    key={mode}
                   
                    onClick={() => setViewMode(mode)}
                    className="rounded-full px-3 py-1 font-medium"
                  >
                    {lbl}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>

              {viewMode === 'constellation' && focusedCourse && (
                <button
                  type="button"
                  onClick={() => focusCourse(null)}
                  className="rounded-full border border-brand-gold/50 bg-brand-gold/10 px-3 py-1 text-xs font-medium text-brand-gold-text transition hover:bg-brand-gold/20"
                >
                  ← All courses
                </button>
              )}

              {viewMode === 'constellation' && !focusedCourse && graph.connections.length > 0 && (
                <Toggle pressed={showAllLinks} size="auto"
                 
                  onClick={() => setShowAllLinks(v => !v)}
                 
                  className="rounded-full border px-3 py-1 text-xs border-brand-border text-brand-text-muted hover:text-brand-text data-[state=on]:border-brand-gold/50 data-[state=on]:bg-brand-gold/10 data-[state=on]:text-brand-gold-text"
                >
                  {showAllLinks ? 'Hide cross-links' : `Show cross-links (${graph.connections.length})`}
                </Toggle>
              )}
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              <InputGroup className="h-8 w-full sm:w-72"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search concepts, modules, or courses…"
              /></InputGroup>
              {q && (
                <span className="flex-shrink-0 rounded-full bg-brand-gold/15 px-2.5 py-1 text-xs font-semibold tabular-nums text-brand-gold-text">
                  {visibleNodes.length} found
                </span>
              )}
            </div>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
            {/* Left main stage: Constellation OR By-Course Matrix OR Cross-Course Bridges */}
            {viewMode === 'constellation' ? (
              <div
                className={`card overflow-hidden p-3 ${
                  fullscreen ? 'fixed inset-4 z-50 flex flex-col bg-brand-surface shadow-float' : 'relative'
                }`}
              >
                {/* Non-overlapping top bar: hover HUD + zoom & fullscreen controls above the constellation SVG */}
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    {activeNode ? (
                      <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-brand-border bg-brand-surface/95 px-3 py-1 text-xs shadow-sm">
                        <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: COLORS[activeNode.strength].fill }} />
                        <span className="max-w-[260px] truncate font-medium text-brand-text">{activeNode.label}</span>
                        <span className="hidden text-brand-text-muted sm:inline">· {ellipsize(activeNode.planTitle, 24)}</span>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-2 rounded-full border border-brand-border bg-brand-surface/85 px-3 py-1 text-[11px] text-brand-text-muted">
                        {focusedCourse
                          ? `Focused on ${shortTitle(focusedCourse.title)} (grouped by module)`
                          : 'Click a course hub to zoom in · Hover any dot to spotlight links'}
                      </div>
                    )}
                  </div>

                  <div className="inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-brand-border bg-brand-surface/95 p-0.5 text-xs shadow-sm">
                    <button
                      type="button"
                      onClick={() => setZoom(z => Math.max(0.6, Number((z - 0.2).toFixed(2))))}
                      className="rounded-full px-2 py-0.5 text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text"
                      aria-label="Zoom out"
                    >
                      −
                    </button>
                    <Tooltip><TooltipTrigger asChild><button
                      type="button"
                      onClick={resetViewport}
                      className="px-1.5 py-0.5 font-mono text-[11px] text-brand-text-muted hover:text-brand-text"
                     
                    >
                      {Math.round(zoom * 100)}%
                    </button></TooltipTrigger><TooltipContent>Reset zoom & pan</TooltipContent></Tooltip>
                    <button
                      type="button"
                      onClick={() => setZoom(z => Math.min(2.6, Number((z + 0.2).toFixed(2))))}
                      className="rounded-full px-2 py-0.5 text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text"
                      aria-label="Zoom in"
                    >
                      +
                    </button>
                    <span className="mx-0.5 h-3 w-px bg-brand-border" aria-hidden="true" />
                    <Tooltip><TooltipTrigger asChild><button
                      type="button"
                      onClick={() => setFullscreen(f => !f)}
                      className="rounded-full px-2 py-0.5 text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text"
                     
                    >
                      {fullscreen ? 'Exit' : '⤢'}
                    </button></TooltipTrigger><TooltipContent>{fullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen map'}</TooltipContent></Tooltip>
                  </div>
                </div>

                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  className={`${fullscreen ? 'min-h-0 flex-1' : 'h-auto'} w-full cursor-grab select-none active:cursor-grabbing`}
                  role="img"
                  aria-label="Personal knowledge graph"
                  onWheel={handleWheel}
                  onDoubleClick={resetViewport}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerLeave={onPointerUp}
                >
                  <defs>
                    <pattern id="kg-dots" width="28" height="28" patternUnits="userSpaceOnUse">
                      <circle cx="2" cy="2" r="1" fill="currentColor" opacity="0.07" />
                    </pattern>
                  </defs>
                  <rect width={layout.width} height={layout.height} fill="url(#kg-dots)" />

                  <g transform={`translate(${layout.width / 2}, ${layout.height / 2}) scale(${zoom}) translate(${-layout.width / 2 + pan.x}, ${-layout.height / 2 + pan.y})`}>
                    {/* Orbit guide rings */}
                    {layout.hubs.map(h => (
                      <circle
                        key={`orb-${h.id}`}
                        cx={h.x}
                        cy={h.y}
                        r={h.orbitR}
                        fill="none"
                        stroke="currentColor"
                        strokeOpacity={activeNode && activeNode.planId !== h.id ? 0.03 : 0.08}
                        strokeWidth="1"
                        strokeDasharray="3 5"
                      />
                    ))}

                    {/* Cross-course connections */}
                    {!focusedCourse && graph.connections.map((e, i) => {
                      if (!visibleIds.has(e.from) || !visibleIds.has(e.to)) return null;
                      const a = layout.pos.get(e.from);
                      const b = layout.pos.get(e.to);
                      if (!a || !b) return null;
                      const touchesActive = Boolean(activeNode && (e.from === activeNode.id || e.to === activeNode.id));
                      if (!showAllLinks && !touchesActive) return null;
                      const mx = (a.x + b.x) / 2;
                      const my = (a.y + b.y) / 2 - 26;
                      return (
                        <path
                          key={`x-${i}`}
                          d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                          fill="none"
                          stroke="rgb(var(--accent))"
                          strokeOpacity={touchesActive ? 0.9 : activeNode ? 0.08 : 0.24}
                          strokeWidth={touchesActive ? 2.4 : 1.2}
                          strokeDasharray={touchesActive ? 'none' : '4 4'}
                        >
                          <title>Shared concept: {e.sharedTerm}</title>
                        </path>
                      );
                    })}

                    {/* Spokes from course hub to its concepts */}
                    {visibleNodes.map(n => {
                      const isHot = activeNode?.id === n.id;
                      const isNeighbor = activeNode ? activeNeighborIds.has(n.id) : false;
                      return (
                        <line
                          key={`s-${n.id}`}
                          x1={n.hx}
                          y1={n.hy}
                          x2={n.x}
                          y2={n.y}
                          stroke={isHot || isNeighbor ? COLORS[n.strength].fill : 'currentColor'}
                          strokeOpacity={isHot ? 0.65 : isNeighbor ? 0.45 : activeNode ? 0.04 : 0.11}
                          strokeWidth={isHot ? 2 : 1}
                        />
                      );
                    })}

                    {/* Course hubs with real progress arcs */}
                    {layout.hubs.map(h => {
                      const r = focusedCourse ? 40 : 26;
                      const circ = 2 * Math.PI * r;
                      const dash = circ * (1 - h.percent / 100);
                      const short = ellipsize(h.title, focusedCourse ? 34 : 22);
                      const dimmed = Boolean(activeNode && activeNode.planId !== h.id && !visibleNodes.some(vn => vn.planId === h.id && activeNeighborIds.has(vn.id)));
                      return (
                        <g
                          key={h.id}
                          data-interactive="true"
                          className="cursor-pointer transition-opacity"
                          opacity={dimmed ? 0.35 : 1}
                          onClick={() => focusCourse(focusedCourseId === h.id ? null : h.id)}
                        >
                          <circle cx={h.x} cy={h.y} r={r + 6} fill="rgb(var(--accent))" opacity="0.09" />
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

                    {/* Concept nodes with Spotlight Dimming & Search Halo */}
                    {visibleNodes.map(n => {
                      const style = COLORS[n.strength];
                      const isSel = selected?.id === n.id;
                      const isHov = hovered?.id === n.id;
                      const isNeighbor = activeNode ? activeNeighborIds.has(n.id) : false;
                      const dimmed = Boolean(activeNode && !isSel && !isHov && !isNeighbor);
                      const showLabel = Boolean(focusedCourse) || isSel || isHov || (Boolean(activeNode) && isNeighbor) || Boolean(q);
                      const onRight = Math.cos(n.angle) >= -0.05;
                      return (
                        <g
                          key={n.id}
                          data-interactive="true"
                          className="cursor-pointer transition-opacity"
                          opacity={dimmed ? 0.22 : 1}
                          onClick={() => setSelected(n)}
                          onMouseEnter={() => setHovered(n)}
                          onMouseLeave={() => setHovered(prev => (prev?.id === n.id ? null : prev))}
                        >
                          {Boolean(q) && (
                            <circle cx={n.x} cy={n.y} r="15" fill="none" stroke="rgb(var(--accent))" strokeWidth="1.5" strokeDasharray="3 2" />
                          )}
                          <circle cx={n.x} cy={n.y} r={isSel || isHov ? 16 : isNeighbor ? 13 : 10} fill={style.ring} />
                          <circle
                            cx={n.x}
                            cy={n.y}
                            r={isSel || isHov ? 8.5 : isNeighbor ? 7 : 6}
                            fill={style.fill}
                            stroke={isSel ? 'rgb(var(--text))' : 'rgb(var(--surface))'}
                            strokeWidth={isSel ? 2.2 : 1.2}
                          />
                          {showLabel && (
                            <text
                              x={n.x + (onRight ? 14 : -14)}
                              y={n.y + 4}
                              textAnchor={onRight ? 'start' : 'end'}
                              fontSize="11.5"
                              fontWeight={isSel || isHov ? '600' : '500'}
                              fill="currentColor"
                              opacity={isSel || isHov ? 1 : 0.85}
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
                  <span>{unstartedCount} not started · {graph.connections.length} cross-course links · Double-click to reset</span>
                </div>
              </div>
            ) : viewMode === 'bridges' ? (
              /* Cross-Course Bridges View */
              <div className="space-y-3">
                {bridges.length === 0 ? (
                  <div className="card p-8 text-center">
                    <p className="font-semibold">No cross-course bridges found</p>
                    <p className="mt-1 text-sm text-brand-text-muted">
                      {q
                        ? 'Try clearing your search keyword.'
                        : 'As you add more courses, shared concepts across different subjects will appear here automatically.'}
                    </p>
                  </div>
                ) : (
                  bridges.map(group => (
                    <section key={group.term} className="card p-5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="border border-brand-gold/40 bg-brand-gold/10 px-2.5 text-xs font-semibold text-brand-gold-text">
                            {group.term}
                          </Badge>
                          <span className="text-xs text-brand-text-muted">
                            {group.pairs.length} {group.pairs.length === 1 ? 'connection' : 'connections'}
                          </span>
                        </div>
                      </div>
                      <ul className="mt-3 space-y-2">
                        {group.pairs.map(({ a, b }, i) => (
                          <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-border/70 bg-brand-text/[.02] p-3 text-xs">
                            <button
                              type="button"
                              onClick={() => selectAndCenter(a)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-surface px-2.5 py-1 font-medium text-brand-text hover:border-brand-gold/60"
                            >
                              <span className="h-2 w-2 rounded-full" style={{ background: COLORS[a.strength].fill }} />
                              <span>{a.label}</span>
                              <span className="text-brand-text-muted">({ellipsize(a.planTitle, 18)})</span>
                            </button>
                            <span className="text-brand-gold-text">↔</span>
                            <button
                              type="button"
                              onClick={() => selectAndCenter(b)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-surface px-2.5 py-1 font-medium text-brand-text hover:border-brand-gold/60"
                            >
                              <span className="h-2 w-2 rounded-full" style={{ background: COLORS[b.strength].fill }} />
                              <span>{b.label}</span>
                              <span className="text-brand-text-muted">({ellipsize(b.planTitle, 18)})</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))
                )}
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
                            {course.percent}% complete · {cStrong} strong · {cFading} fading · {cWeak} weak
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button variant="outline" className="px-2.5 py-1 text-xs"
                            type="button"
                            onClick={() => { setViewMode('constellation'); focusCourse(course.id); }}
                          >
                            Focus on map
                          </Button>
                          <Button asChild variant="outline" className="px-2.5 py-1 text-xs"><Link to={paths.plan(course.id)}>
                            Open course
                          </Link></Button>
                        </div>
                      </div>

                      <div className="mt-3 flex h-1.5 w-full overflow-hidden rounded-full bg-brand-text/10">
                        <div style={{ width: `${(cStrong / total) * 100}%`, background: COLORS.strong.fill }} />
                        <div style={{ width: `${(cFading / total) * 100}%`, background: COLORS.fading.fill }} />
                        <div style={{ width: `${(cWeak / total) * 100}%`, background: COLORS.weak.fill }} />
                      </div>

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
                                  ? 'border-brand-gold bg-brand-gold/15 text-brand-text'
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
            <aside className="card space-y-4 p-5 lg:sticky lg:top-4">
              {selected ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="outline" className={`text-xs font-medium ${COLORS[selected.strength].badge}`}>
                      {COLORS[selected.strength].label}
                    </Badge>
                    <button onClick={() => setSelected(null)} className="text-xs text-brand-text-muted hover:text-brand-text">Clear</button>
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold leading-snug">{selected.label}</h2>
                    <p className="mt-1 text-xs font-medium text-brand-text-muted">{shortTitle(selected.planTitle)}</p>
                    <p className="mt-0.5 text-xs text-brand-text-muted">{selected.moduleTitle} · {selected.lessonTitle}</p>
                  </div>
                  <div className="flex flex-col gap-2 pt-1">
                    <Button asChild className="text-center text-sm"><Link to={paths.lesson(selected.planId, selected.lessonId)}>Open lesson</Link></Button>
                    <Button variant="outline" className="text-sm" disabled={savingCard} onClick={() => makeFlashcard(selected)}>
                      {savingCard ? 'Saving…' : '+ Add to flashcards'}
                    </Button>
                    {(selected.strength === 'fading' || selected.strength === 'weak') && (
                      <Button asChild variant="outline" className="text-center text-sm"><Link to={selected.strength === 'weak' ? paths.practiceWeak : paths.review}>
                        {selected.strength === 'weak' ? 'Practice weak spots' : 'Review now'}
                      </Link></Button>
                    )}
                  </div>

                  {relatedForSelected.length > 0 && (
                    <div className="border-t border-brand-border pt-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
                        Connected concepts ({relatedForSelected.length})
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {relatedForSelected.map(({ concept, term }) => (
                          <Tooltip key={concept.id}><TooltipTrigger asChild><button
                           
                            type="button"
                            onClick={() => selectAndCenter(concept)}
                           
                            className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-text/[.03] px-2.5 py-1 text-xs text-brand-text transition hover:border-brand-gold/60"
                          >
                            <span className="h-2 w-2 rounded-full" style={{ background: COLORS[concept.strength].fill }} />
                            <span className="max-w-[200px] truncate">{concept.label}</span>
                          </button></TooltipTrigger><TooltipContent>{`Shared term: ${term}`}</TooltipContent></Tooltip>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : focusedCourse ? (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">Course focus</p>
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
                          <div className="mt-1 text-base font-semibold tabular-nums text-brand-text">{count}</div>
                        </div>
                      );
                    })}
                  </div>
                  <Button asChild className="block text-center text-sm"><Link to={paths.plan(focusedCourse.id)}>
                    Open course
                  </Link></Button>
                  <p className="text-xs text-brand-text-muted">Click any concept dot around the ring to inspect its lesson or make a flashcard.</p>
                </div>
              ) : (
                <div className="space-y-4 text-sm">
                  {graph.summary.weak + graph.summary.fading > 0 && (
                    <div className={`rounded-xl border p-3.5 ${graph.summary.weak > 0 ? 'border-red-500/25 bg-red-500/[.07]' : 'border-amber-500/25 bg-amber-500/[.07]'}`}>
                      <p className="font-medium text-brand-text">
                        {graph.summary.weak + graph.summary.fading} concepts need a refresh
                      </p>
                      {(() => {
                        const due = graph.summary.dueQuestions ?? 1; // older servers: assume something is due
                        const weakQ = graph.summary.weakQuestions ?? 0;
                        return (
                          <>
                            <p className="mt-0.5 text-xs text-brand-text-muted">
                              {due > 0
                                ? `${due === 1 ? '1 question is' : `${due} questions are`} due. Answer them in Review to turn red & amber dots green.`
                                : `Nothing is due yet. ${weakQ === 1 ? 'The question you missed comes' : `The ${weakQ} questions you missed come`} back in Review over the next few days; answer each right twice and its dots turn green.`}
                            </p>
                            <div className="mt-2.5 flex flex-wrap gap-2">
                              {due > 0 && <Button asChild className="px-3 py-1.5 text-xs"><Link to={paths.review}>Start review</Link></Button>}
                              {weakQ > 0 && (
                                <Button asChild variant={due > 0 ? 'outline' : 'default'} className="px-3 py-1.5 text-xs"><Link to={paths.practiceWeak}>
                                  Practice {weakQ === 1 ? '1 missed question' : `${weakQ} missed questions`}
                                </Link></Button>
                              )}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  )}

                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">Courses on your map</h2>
                    <p className="mt-1 text-xs text-brand-text-muted">Click a course to zoom in and read all its concept labels.</p>
                    <ul className="mt-3 max-h-[380px] space-y-2 overflow-y-auto pr-1">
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
                              className="w-full rounded-lg border border-brand-border bg-brand-text/[.03] px-3 py-2.5 text-left transition hover:border-brand-gold/50 hover:bg-brand-surface-light"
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
