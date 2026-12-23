import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import * as db from '../services/db';
import { nextPath, paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { STRENGTH, STRENGTHS } from '../lib/memoryColors';
import { KnowledgeMapCanvas } from './KnowledgeMapCanvas';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { MapArtwork } from './MapArtwork';
import './maps.css';
import { ArrowRight, BookOpen, ChartNoAxesCombined, CircleAlert, Download, Layers, Link2, LockKeyhole, Maximize2, Minimize2, Network, Route, Search } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';

const continueTo = (course: db.GraphCourse) => course.next?.kind === 'module'
  ? paths.moduleOutline(course.id, course.next.moduleId)
  : nextPath(course);

const ellipsize = (s: string, max: number) => {
  const clean = shortTitle(s).trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.55 ? cut.slice(0, sp) : cut).trim()}…`;
};


export const KnowledgeGraphView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [graph, setGraph] = useState<db.KnowledgeGraph | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | db.MemoryStrength>('all');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'map' | 'courses' | 'bridges'>('map');
  const [params, setParams] = useSearchParams();
  const courseId = params.get('course');
  const focusedCourse = graph?.courses.find(c => c.id === courseId) ?? null;
  const focusedCourseId = focusedCourse?.id ?? null;
  const conceptId = params.get('concept');
  const selected = focusedCourse?.concepts.find(c => c.id === conceptId) ?? null;
  const source = focusedCourse?.modules.find(m => m.id === selected?.moduleId);
  const lessonIndex = source?.lessons.findIndex(l => l.id === selected?.lessonId) ?? -1;
  const locked = !source?.open || lessonIndex < 0 || (lessonIndex > 0 && !selected?.completedAt && !source.lessons[lessonIndex - 1].completedAt);
  const [showAllLinks, setShowAllLinks] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [savingCard, setSavingCard] = useState(false);
  const [saved, setSaved] = useState<Set<string>>(() => new Set());
  const [attempt, setAttempt] = useState(0);

  const svgRef = useRef<SVGSVGElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let live = true;
    setError('');
    db.getKnowledgeGraph()
      .then(result => { if (live) setGraph(result); })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'Could not load your knowledge map.'); });
    return () => { live = false; };
  }, [attempt]);

  const focusCourse = React.useCallback((id: string | null) => {
    setParams(id ? { course: id } : {}, { replace: true });
  }, [setParams]);
  const selectAndCenter = (concept: db.GraphConcept) => {
    if (matches && !matches.has(concept.id)) resetFilters();
    setViewMode('map');
    setParams({ course: concept.planId, concept: concept.id }, { replace: true });
  };
  const changeFilter = (value: typeof filter) => {
    if (selected) focusCourse(focusedCourseId);
    setFilter(value);
  };
  const resetFilters = () => { setQuery(''); setFilter('all'); };
  // A course opened from far down the list starts at its first module. (A concept picked from a list is scrolled to instead.)
  useEffect(() => {
    const el = stageRef.current;
    if (el && focusedCourseId && !selected && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
    // Only when the course changes, not when a concept is picked or cleared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedCourseId]);

  // Leave the fullscreen controls in the same DOM so selections, scroll and
  // keyboard focus survive entry and exit. Keep the covered UI out of the tab order.
  useEffect(() => {
    if (!fullscreen) return;
    const hidden: HTMLElement[] = [];
    let node: HTMLElement | null = workspace.current;
    while (node?.parentElement && node.parentElement !== document.body) {
      for (const other of Array.from(node.parentElement.children)) {
        if (other !== node && other instanceof HTMLElement && !other.inert) {
          other.inert = true;
          hidden.push(other);
        }
      }
      node = node.parentElement;
    }
    return () => { hidden.forEach(el => { el.inert = false; }); };
  }, [fullscreen]);

  // Keyboard shortcuts: Esc leaves fullscreen, then the selected concept, then the course
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.defaultPrevented || tag === 'INPUT' || tag === 'TEXTAREA' || document.querySelector('[role=dialog]')) return;
      if (e.key === 'Escape') {
        if (fullscreen) setFullscreen(false);
        else if (selected) focusCourse(focusedCourseId);
        else if (focusedCourseId) focusCourse(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen, selected, focusedCourseId, focusCourse]);

  const q = query.trim().toLowerCase();
  const filtering = Boolean(q) || filter !== 'all';
  const found = useMemo(
    () => (graph && filtering ? graph.courses : [])
      .filter(c => !focusedCourseId || c.id === focusedCourseId)
      .flatMap(c => c.concepts)
      .filter(n => (filter === 'all' || n.strength === filter)
        && (!q || [n.label, n.planTitle, n.moduleTitle, n.lessonTitle].some(t => t.toLowerCase().includes(q)))),
    [graph, filtering, filter, q, focusedCourseId],
  );
  const matches = useMemo(() => (filtering ? new Set(found.map(n => n.id)) : null), [filtering, found]);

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
      if (filter !== 'all' && a.strength !== filter && b.strength !== filter) continue;
      if (q) {
        const hay = `${e.sharedTerm} ${a.label} ${b.label} ${a.planTitle} ${b.planTitle} ${a.moduleTitle} ${b.moduleTitle} ${a.lessonTitle} ${b.lessonTitle}`.toLowerCase();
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
  }, [graph, conceptById, filter, q]);

  const makeFlashcard = async (c: db.GraphConcept) => {
    setSavingCard(true);
    try {
      await db.addFlashcard({
        front: `Explain "${c.label}" (from ${shortTitle(c.planTitle)})`,
        back: `Lesson: ${c.lessonTitle} — Module: ${c.moduleTitle}`,
        planId: c.planId,
        lessonId: c.lessonId,
      });
      setSaved(previous => new Set(previous).add(c.id));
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
    // The theme's colours live on the page; take them along so the file looks the same on its own.
    const css = getComputedStyle(svg);
    const vars = ['--text', '--muted', '--border', '--surface', '--accent', '--accent-text'];
    clone.setAttribute('style', [...vars.map(v => `${v}:${css.getPropertyValue(v)}`), `background:rgb(${css.getPropertyValue('--surface')})`].join(';'));
    clone.querySelectorAll('.opacity-0').forEach(el => el.remove()); // hover highlights
    const [w, h] = [svg.width.baseVal.value, svg.height.baseVal.value];
    clone.setAttribute('viewBox', `-20 -20 ${w + 40} ${h + 40}`);
    clone.setAttribute('width', String(w + 40));
    clone.setAttribute('height', String(h + 40));
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `knowledge-map-${new Date().toISOString().slice(0, 10)}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

  };

  const scope = focusedCourse?.concepts ?? [...conceptById.values()];
  const counts = { all: scope.length, strong: 0, weak: 0, fading: 0, unstarted: 0 };
  for (const concept of scope) counts[concept.strength]++;
  const due = graph?.summary.dueQuestions ?? 0;
  const missed = graph?.summary.weakQuestions ?? 0;
  const resume = useMemo(() => {
    // Prefer the course with the most recently completed lesson.
    let recent = -1;
    let best: db.GraphCourse | null = null;
    for (const course of graph?.courses ?? []) {
      if (!course.next) continue;
      const last = course.modules.reduce((latest, m) =>
        m.lessons.reduce((time, lesson) => Math.max(time, lesson.completedAt ?? 0), latest), 0);
      if (last > recent) { best = course; recent = last; }
    }
    return best;
  }, [graph]);
  const changeView = (mode: typeof viewMode) => {
    if (mode !== 'map' && focusedCourseId) focusCourse(null);
    setViewMode(mode);
  };

  return (
    <div className="page knowledge-page">
      <PageHeader title="Knowledge map" intro="Explore what you’ve learned and find your next step." onBack={onBack}>
        <MapArtwork />
        {graph && graph.courses.length > 0 && (
          <div className="km-actions flex flex-wrap items-center gap-2">
            {viewMode === 'map' && <Button variant="outline" size="sm" onClick={exportSvg}><Download />Export SVG</Button>}
            <Button asChild variant="outline" size="sm"><Link to={paths.analytics}><ChartNoAxesCombined />Analytics</Link></Button>
          </div>
        )}
      </PageHeader>

      {error ? (
        <Alert variant="destructive"  role="alert"><CircleAlert /><AlertDescription>{error}<Button variant="outline" size="sm" onClick={() => setAttempt(n => n + 1)}>Try again</Button></AlertDescription></Alert>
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
          <div className="km-stats" role="group" aria-label="Filter by memory strength">
            {(['all', ...STRENGTHS] as const).map(key => {
              const count = counts[key];
              const color = key === 'all' ? 'rgb(var(--accent))' : STRENGTH[key].fill;
              return (
                <button key={key} type="button" aria-pressed={filter === key} className="card"
                  onClick={() => changeFilter(filter === key ? 'all' : key)}>
                  <span className="flex items-center gap-2 text-xs font-medium text-brand-text-muted">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />
                    {key === 'all' ? 'Total concepts' : key === 'weak' ? 'Weak concepts' : STRENGTH[key].label}
                  </span>
                  <span className="flex items-baseline gap-2">
                    <strong className="text-2xl font-semibold tabular-nums">{count}</strong>
                    {key === 'all' && scope.length > 0 && <span className="text-xs text-brand-text-muted">{Math.round(counts.strong * 100 / scope.length)}% strong</span>}
                  </span>
                  <span className="km-bar"><span style={{ background: color, width: (scope.length ? count * 100 / scope.length : 0) + '%' }} /></span>
                </button>
              );
            })}
          </div>
          <div className="km-tools flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <ToggleGroup type="single" value={viewMode} aria-label="Knowledge views" variant="segmented" size="auto" className="km-switch">
                {([
                  ['map', 'Map', Network],
                  ['courses', 'By course', Layers],
                  ['bridges', `Bridges (${bridges.length})`, Link2],
                ] as const).map(([mode, label, Icon]) => (
                  <ToggleGroupItem value={mode} key={mode} onClick={() => changeView(mode)}>
                    <Icon />{label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              {viewMode === 'map' && focusedCourse && (
                <button
                  type="button"
                  onClick={() => focusCourse(null)}
                  className="rounded-full border border-brand-gold/50 bg-brand-gold/10 px-3 py-1 text-xs font-medium text-brand-gold-text transition hover:bg-brand-gold/20"
                >
                  ← All courses
                </button>
              )}

              {viewMode === 'map' && !focusedCourse && graph.connections.length > 0 && (
                <Toggle pressed={showAllLinks} size="auto"
                 
                  onClick={() => setShowAllLinks(v => !v)}
                 
                  className="rounded-full border px-3 py-1 text-xs border-brand-border text-brand-text-muted hover:text-brand-text data-[state=on]:border-brand-gold/50 data-[state=on]:bg-brand-gold/10 data-[state=on]:text-brand-gold-text"
                >
                  {showAllLinks ? 'Hide links' : `Show links (${graph.connections.length})`}
                </Toggle>
              )}
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              <InputGroup className="h-8 w-full sm:w-72"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search"
                value={query}
                aria-label="Search concepts, modules, or courses"
                onChange={e => {
                  if (selected && e.target.value) focusCourse(focusedCourseId);
                  setQuery(e.target.value);
                }}
                placeholder="Search concepts and courses"
              /></InputGroup>
              {filtering && <Button size="sm" variant="ghost" className="shrink-0 text-brand-gold-text" onClick={resetFilters}>Reset</Button>}
            </div>
          </div>

          <div ref={workspace} className="km-workspace" data-full={fullscreen} data-results={filtering && !selected && viewMode === 'map'}>
            {/* Left: the map, the concepts by course, or the links between courses */}
            {viewMode === 'map' ? (
              <div
                ref={stageRef}
                className="card km-stage scroll-mt-4 p-3 sm:p-4"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  {fullscreen && focusedCourse && <Button variant="outline" size="sm" onClick={() => focusCourse(null)}>All courses</Button>}
                  <p className="min-w-0 flex-1 text-sm text-brand-text-muted">
                    {focusedCourse
                      ? <><span className="font-semibold text-brand-text">{shortTitle(focusedCourse.title)}</span> · {focusedCourse.percent}% complete</>
                      : 'Pick a course to see its modules and concepts.'}
                  </p>
                  {focusedCourse && <Button asChild variant="outline" size="sm" className="km-route-link">
                    <Link to={paths.courseMap(focusedCourse.id, selected?.moduleId)} aria-label="Course map"><Route /><span>Course map</span></Link>
                  </Button>}
                  <Tooltip><TooltipTrigger asChild><Button variant="outline" size="icon" type="button" className="h-8 w-8 flex-shrink-0"
                    onClick={() => setFullscreen(f => !f)} aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen map'}>
                    {fullscreen ? <Minimize2 /> : <Maximize2 />}
                  </Button></TooltipTrigger><TooltipContent>{fullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen map'}</TooltipContent></Tooltip>
                </div>

                <div className={fullscreen ? 'min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-1' : ''}>
                  <KnowledgeMapCanvas graph={graph} course={focusedCourse} selectedId={selected?.id ?? null} showLinks={showAllLinks} matches={matches} svgRef={svgRef}
                    onCourse={focusCourse} onConcept={selectAndCenter} onNext={c => navigate(continueTo(c))} />
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-brand-border pt-3 text-xs text-brand-text-muted">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    {STRENGTHS.map(k => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={filter === k}
                        onClick={() => changeFilter(filter === k ? 'all' : k)}
                        className={`inline-flex items-center gap-1.5 transition hover:text-brand-text ${filter === k ? 'font-semibold text-brand-text' : ''}`}
                      >
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: STRENGTH[k].fill }} />
                        {STRENGTH[k].label}
                      </button>
                    ))}
                  </div>
                  <span>{focusedCourse ? `${focusedCourse.concepts.length} concepts` : 'Filled · lessons done   /   Dashed · locked'}</span>
                </div>
              </div>
            ) : viewMode === 'bridges' ? (
              /* Cross-Course Bridges View */
              <div className="space-y-3">
                {bridges.length === 0 ? (
                  <div className="card p-8 text-center">
                    <p className="font-semibold">No cross-course bridges found</p>
                    <p className="mt-1 text-sm text-brand-text-muted">
                      {filtering
                        ? 'Clear the filters to see other connections.'
                        : 'As you add more courses, shared concepts across different subjects will appear here automatically.'}
                    </p>
                    {filtering && <Button variant="outline" className="mt-3" onClick={resetFilters}>Clear filters</Button>}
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
                              <span className="h-2 w-2 rounded-full" style={{ background: STRENGTH[a.strength].fill }} />
                              <span>{a.label}</span>
                              <span className="text-brand-text-muted">({ellipsize(a.planTitle, 18)})</span>
                            </button>
                            <span className="text-brand-gold-text">↔</span>
                            <button
                              type="button"
                              onClick={() => selectAndCenter(b)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-surface px-2.5 py-1 font-medium text-brand-text hover:border-brand-gold/60"
                            >
                              <span className="h-2 w-2 rounded-full" style={{ background: STRENGTH[b.strength].fill }} />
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
                {filtering && found.length === 0 && <div className="card p-6 text-center" role="status">
                  <p>No matching concepts</p><Button variant="outline" className="mt-3" onClick={resetFilters}>Clear filters</Button>
                </div>}
                {graph.courses.map(course => {
                  const items = course.concepts.filter(n => !matches || matches.has(n.id));
                  if (!items.length && filtering) return null;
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
                            onClick={() => { setViewMode('map'); focusCourse(course.id); }}
                          >
                            Focus on map
                          </Button>
                          <Button asChild variant="outline" className="px-2.5 py-1 text-xs"><Link to={paths.plan(course.id)}>
                            Open course
                          </Link></Button>
                        </div>
                      </div>

                      <div className="mt-3 flex h-1.5 w-full overflow-hidden rounded-full bg-brand-text/10">
                        <div style={{ width: `${(cStrong / total) * 100}%`, background: STRENGTH.strong.fill }} />
                        <div style={{ width: `${(cFading / total) * 100}%`, background: STRENGTH.fading.fill }} />
                        <div style={{ width: `${(cWeak / total) * 100}%`, background: STRENGTH.weak.fill }} />
                      </div>

                      <div className="mt-3.5 flex flex-wrap gap-1.5">
                        {items.map(item => {
                          const isSel = selected?.id === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => selectAndCenter(item)}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                                isSel
                                  ? 'border-brand-gold bg-brand-gold/15 text-brand-text'
                                  : 'border-brand-border bg-brand-text/[.03] text-brand-text hover:border-brand-text/30'
                              }`}
                            >
                              <span className="h-2 w-2 rounded-full" style={{ background: STRENGTH[item.strength].fill }} />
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
            <aside aria-label="Details" className="card km-details space-y-4 p-4 sm:p-5" data-selected={!!selected} key={selected?.id ?? focusedCourseId ?? 'all'}>
              {selected ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="outline" className={`text-xs font-medium ${STRENGTH[selected.strength].badge}`}>
                      {STRENGTH[selected.strength].label}
                    </Badge>
                    <button onClick={() => focusCourse(focusedCourseId)} className="shrink-0 text-xs text-brand-text-muted hover:text-brand-text">Clear</button>
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold leading-snug">{selected.label}</h2>
                    <p className="mt-1 text-xs font-medium text-brand-text-muted">{shortTitle(selected.planTitle)}</p>
                    <p className="mt-0.5 text-xs text-brand-text-muted">{selected.moduleTitle} · {selected.lessonTitle}</p>
                  </div>
                  <div className="flex flex-col gap-2 pt-1">
                    {locked ? <>
                      <p className="flex items-start gap-2 text-sm text-brand-text-muted"><LockKeyhole className="mt-0.5 size-4 shrink-0" />
                        {source?.open ? 'Finish the previous lesson to unlock this one.' : 'Pass the previous module’s quiz to unlock this lesson.'}
                      </p>
                      <Button asChild><Link to={paths.moduleOutline(selected.planId, selected.moduleId)}>View requirements</Link></Button>
                    </> : <Button asChild><Link to={paths.lesson(selected.planId, selected.lessonId)}><BookOpen />Open lesson</Link></Button>}
                    <Button asChild variant="outline"><Link to={paths.courseMap(selected.planId, selected.moduleId)}><Route />Show module on course map</Link></Button>
                    <Button variant="outline" className="text-sm" disabled={savingCard || saved.has(selected.id)} onClick={() => makeFlashcard(selected)}>
                      {saved.has(selected.id) ? 'Flashcard saved' : savingCard ? 'Saving…' : '+ Add to flashcards'}
                    </Button>
                    {(selected.strength === 'fading' || selected.strength === 'weak') && (
                      <Button asChild variant="outline" className="text-center text-sm"><Link to={selected.strength === 'weak' ? paths.practiceModule(selected.moduleId) : paths.review}>
                        {selected.strength === 'weak' ? 'Practice weak spots' : 'Open review'}
                      </Link></Button>
                    )}
                  </div>

                  {relatedForSelected.length > 0 && (
                    <div className="border-t border-brand-border pt-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
                        Connected concepts ({relatedForSelected.length})
                      </p>
                      <div className="mt-2 space-y-1.5">
                        {relatedForSelected.map(({ concept, term }) => (
                          <button key={concept.id} type="button" onClick={() => selectAndCenter(concept)}
                            className="flex w-full items-start gap-2 rounded-lg border border-brand-border bg-brand-text/[.03] px-2.5 py-1.5 text-left text-xs text-brand-text transition hover:border-brand-gold/60"
                          >
                            <span className="mt-1 h-2 w-2 flex-shrink-0 rounded-full" style={{ background: STRENGTH[concept.strength].fill }} />
                            <span className="min-w-0">
                              <span className="block font-medium">{concept.label}</span>
                              <span className="block text-brand-text-muted">{shortTitle(concept.planTitle)} · both about “{term}”</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : filtering && viewMode === 'map' ? (
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-semibold">{found.length === 1 ? '1 concept found' : `${found.length} concepts found`}</h2>
                    <button onClick={resetFilters} className="shrink-0 text-xs text-brand-text-muted hover:text-brand-text">Clear</button>
                  </div>
                  {found.length === 0 && <p role="status" className="mt-3 text-sm text-brand-text-muted">Try another search or clear the filters.</p>}
                  <ul className="mt-3 max-h-[420px] space-y-1 overflow-y-auto pr-1">
                    {found.slice(0, 60).map(c => (
                      <li key={c.id}>
                        <button type="button" onClick={() => selectAndCenter(c)} className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-brand-surface-light">
                          <span className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full" style={{ background: STRENGTH[c.strength].fill }} />
                          <span className="min-w-0"><span className="block text-brand-text">{c.label}</span><span className="block truncate text-xs text-brand-text-muted">{shortTitle(c.planTitle)}</span></span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {found.length > 60 && <p className="mt-2 text-xs text-brand-text-muted">And {found.length - 60} more. Search to narrow it down.</p>}
                </div>
              ) : focusedCourse ? (
                <div className="space-y-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">Course focus</p>
                    <h2 className="mt-1 text-base font-semibold leading-snug">{shortTitle(focusedCourse.title)}</h2>
                    <div className="km-bar my-3"><span className="bg-brand-gold" style={{ width: focusedCourse.percent + '%' }} /></div>
                    <p className="text-xs text-brand-text-muted">{focusedCourse.modules.filter(m => m.passed).length} of {focusedCourse.modules.length} modules passed</p>
                  </div>
                  {focusedCourse.next && (
                    <div>
                      <p className="text-xs text-brand-text-muted">{focusedCourse.next.kind === 'quiz' ? 'Next: module quiz' : focusedCourse.next.kind === 'lesson' ? 'Next lesson' : 'Next module'}</p>
                      <p className="mt-0.5 text-sm font-medium text-brand-text">{focusedCourse.next.title}</p>
                    </div>
                  )}
                  <div className="flex flex-col gap-2">
                    {focusedCourse.next && <Button asChild className="text-sm"><Link to={continueTo(focusedCourse)}>Continue<ArrowRight /></Link></Button>}
                    <Button asChild variant={focusedCourse.next ? 'outline' : 'default'} className="text-sm"><Link to={paths.plan(focusedCourse.id)}>Open course</Link></Button>
                  </div>
                  {counts.weak + counts.fading > 0 && <div className="space-y-2 border-t border-brand-border pt-3">
                    <h3 className="text-xs font-semibold text-brand-text-muted">Revisit these concepts</h3>
                    {focusedCourse.concepts.filter(n => n.strength === 'weak' || n.strength === 'fading').slice(0,4).map(n =>
                      <button className="flex w-full items-center gap-2 text-left text-sm hover:text-brand-gold-text" key={n.id} onClick={() => selectAndCenter(n)}>
                        <span className="size-2 shrink-0 rounded-full" style={{ background: STRENGTH[n.strength].fill }} />{n.label}
                      </button>)}
                  </div>}
                  <p className="text-xs text-brand-text-muted">Select a concept to find its lesson or save a flashcard.</p>
                </div>
              ) : (
                <div className="space-y-4 text-sm">
                  {(due > 0 || missed > 0 || resume?.next) && <div className="km-next">
                    <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-gold-text">
                      <Route className="size-4" />Study next
                    </h2>
                    {due > 0 || missed > 0 ? <>
                      <p className="text-sm font-medium">{due > 0
                        ? `${due} ${due === 1 ? 'question is' : 'questions are'} due for review.`
                        : `Practice ${missed} missed ${missed === 1 ? 'question' : 'questions'}.`}</p>
                      {due > 0 && <Button asChild size="sm"><Link to={paths.review}>Start review<ArrowRight /></Link></Button>}
                      {missed > 0 && <Button asChild size="sm" variant={due > 0 ? 'outline' : 'default'}><Link to={paths.practiceWeak}>Practice weak spots</Link></Button>}
                    </> : resume?.next && <>
                      <div>
                        <p className="font-semibold">{resume.next.kind === 'quiz' ? 'Quiz · ' : ''}{resume.next.title}</p>
                        <p className="mt-1 text-xs text-brand-text-muted">{shortTitle(resume.title)}</p>
                      </div>
                      <Button asChild size="sm"><Link to={continueTo(resume)}>{resume.next.kind === 'quiz' ? 'Take the quiz' : resume.next.kind === 'module' ? 'Open module' : 'Open lesson'}<ArrowRight /></Link></Button>
                    </>}
                  </div>}

                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">Courses on your map</h2>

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
                              onClick={() => { setViewMode('map'); focusCourse(c.id); }}
                              className="w-full rounded-lg border border-brand-border bg-brand-text/[.03] px-3 py-2.5 text-left transition hover:border-brand-gold/50 hover:bg-brand-surface-light"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="truncate font-medium text-brand-text">{shortTitle(c.title)}</span>
                                <span className="flex-shrink-0 tabular-nums text-brand-text-muted">{c.percent}%</span>
                              </div>
                              <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-brand-text/10">
                                <div style={{ width: `${(cStrong / total) * 100}%`, background: STRENGTH.strong.fill }} />
                                <div style={{ width: `${(cFading / total) * 100}%`, background: STRENGTH.fading.fill }} />
                                <div style={{ width: `${(cWeak / total) * 100}%`, background: STRENGTH.weak.fill }} />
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
