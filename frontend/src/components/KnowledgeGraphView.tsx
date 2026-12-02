import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { notify } from './Toast';

const COLORS: Record<db.MemoryStrength, { fill: string; ring: string; label: string; badge: string }> = {
  strong: { fill: '#10b981', ring: 'rgba(16,185,129,0.25)', label: 'Strong', badge: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' },
  fading: { fill: '#f59e0b', ring: 'rgba(245,158,11,0.28)', label: 'Fading soon', badge: 'bg-amber-500/15 text-amber-500 border-amber-500/30' },
  weak: { fill: '#ef4444', ring: 'rgba(239,68,68,0.28)', label: 'Weak spot', badge: 'bg-red-500/15 text-red-500 border-red-500/30' },
  unstarted: { fill: '#94a3b8', ring: 'rgba(148,163,184,0.18)', label: 'Not started', badge: 'bg-brand-text/10 text-brand-text-muted border-brand-border' },
};

export const KnowledgeGraphView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [graph, setGraph] = useState<db.KnowledgeGraph | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | db.MemoryStrength>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<db.GraphConcept | null>(null);
  const [savingCard, setSavingCard] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    db.getKnowledgeGraph()
      .then(setGraph)
      .catch((e: any) => setError(e?.message || 'Could not load your knowledge map.'));
  }, []);

  const layout = useMemo(() => {
    type HubNode = { id: string; title: string; percent: number; x: number; y: number };
    type LayoutConcept = db.GraphConcept & { x: number; y: number; hx: number; hy: number };
    if (!graph) return { width: 920, height: 620, hubs: [] as HubNode[], nodes: [] as LayoutConcept[], pos: new Map<string, { x: number; y: number }>() };
    const W = 920;
    const H = 620;
    const cx = W / 2;
    const cy = H / 2;
    const n = Math.max(1, graph.courses.length);
    const ringR = n === 1 ? 0 : Math.min(210, 110 + n * 18);
    const hubs: HubNode[] = [];
    const nodes: LayoutConcept[] = [];
    const pos = new Map<string, { x: number; y: number }>();

    graph.courses.forEach((c, ci) => {
      const angle = (ci / n) * Math.PI * 2 - Math.PI / 2;
      const hx = cx + Math.cos(angle) * ringR;
      const hy = cy + Math.sin(angle) * ringR;
      hubs.push({ id: c.id, title: c.title, percent: c.percent, x: hx, y: hy });

      const m = Math.max(1, c.concepts.length);
      const orbitR = n === 1 ? 175 : Math.min(115, 62 + m * 4);
      c.concepts.forEach((concept, ki) => {
        const ca = angle + ((ki / m) * Math.PI * 2);
        const x = Math.max(36, Math.min(W - 36, hx + Math.cos(ca) * orbitR));
        const y = Math.max(36, Math.min(H - 36, hy + Math.sin(ca) * orbitR));
        nodes.push({ ...concept, x, y, hx, hy });
        pos.set(concept.id, { x, y });
      });
    });

    return { width: W, height: H, hubs, nodes, pos };
  }, [graph]);

  const q = query.trim().toLowerCase();
  const visibleNodes = useMemo(
    () => layout.nodes.filter(n => (filter === 'all' || n.strength === filter) && (!q || n.label.toLowerCase().includes(q) || n.planTitle.toLowerCase().includes(q))),
    [layout.nodes, filter, q],
  );
  const visibleIds = useMemo(() => new Set(visibleNodes.map(n => n.id)), [visibleNodes]);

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
          {/* Summary + filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {([
                ['all', `All (${graph.summary.totalConcepts})`],
                ['strong', `Strong (${graph.summary.strong})`],
                ['fading', `Fading (${graph.summary.fading})`],
                ['weak', `Weak (${graph.summary.weak})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setFilter(key)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${filter === key ? 'border-brand-gold bg-brand-gold/15 text-brand-text' : 'border-brand-border bg-brand-surface text-brand-text-muted hover:text-brand-text'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Filter concepts…"
              className="field-sm w-full sm:w-56"
            />
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* Interactive SVG constellation */}
            <div className="card overflow-hidden p-3">
              <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="h-auto w-full select-none" role="img" aria-label="Personal knowledge graph">
                {/* Cross-course connections */}
                {graph.connections.map((e, i) => {
                  if (!visibleIds.has(e.from) || !visibleIds.has(e.to)) return null;
                  const a = layout.pos.get(e.from);
                  const b = layout.pos.get(e.to);
                  if (!a || !b) return null;
                  return (
                    <line
                      key={`x-${i}`}
                      x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                      stroke="rgb(var(--accent))" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="4 4"
                    >
                      <title>Shared concept: {e.sharedTerm}</title>
                    </line>
                  );
                })}

                {/* Spokes from course hub to its concepts */}
                {visibleNodes.map(n => (
                  <line key={`s-${n.id}`} x1={n.hx} y1={n.hy} x2={n.x} y2={n.y} stroke="currentColor" strokeOpacity="0.12" strokeWidth="1" />
                ))}

                {/* Course hubs */}
                {layout.hubs.map(h => (
                  <g key={h.id} className="cursor-pointer" onClick={() => navigate(paths.plan(h.id))}>
                    <circle cx={h.x} cy={h.y} r="22" fill="rgb(var(--surface-2))" stroke="rgb(var(--accent))" strokeWidth="2" />
                    <text x={h.x} y={h.y + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">{h.percent}%</text>
                    <text x={h.x} y={h.y + 36} textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor" opacity="0.85">
                      {shortTitle(h.title).slice(0, 26)}
                    </text>
                    <title>{h.title} ({h.percent}% complete)</title>
                  </g>
                ))}

                {/* Concept nodes */}
                {visibleNodes.map(n => {
                  const style = COLORS[n.strength];
                  const isSel = selected?.id === n.id;
                  return (
                    <g key={n.id} className="cursor-pointer" onClick={() => setSelected(n)}>
                      <circle cx={n.x} cy={n.y} r={isSel ? 13 : 9} fill={style.ring} />
                      <circle cx={n.x} cy={n.y} r={isSel ? 7.5 : 5.5} fill={style.fill} stroke={isSel ? 'currentColor' : 'none'} strokeWidth="1.5" />
                      <title>{`${n.label} — ${style.label} (${n.planTitle})`}</title>
                    </g>
                  );
                })}
              </svg>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-brand-border px-2 pt-2 text-xs text-brand-text-muted">
                <div className="flex flex-wrap items-center gap-3">
                  {(['strong', 'fading', 'weak', 'unstarted'] as db.MemoryStrength[]).map(k => (
                    <span key={k} className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[k].fill }} />
                      {COLORS[k].label}
                    </span>
                  ))}
                </div>
                <span>Dashed lines link related concepts across courses</span>
              </div>
            </div>

            {/* Inspector panel */}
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
                    <p className="mt-1 text-xs text-brand-text-muted">{selected.planTitle}</p>
                    <p className="mt-0.5 text-xs text-brand-text-muted">{selected.moduleTitle} · {selected.lessonTitle}</p>
                  </div>
                  <div className="flex flex-col gap-2 pt-2">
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
                </>
              ) : (
                <div className="space-y-3 text-sm">
                  <h2 className="font-semibold">Click any concept node</h2>
                  <p className="text-brand-text-muted">Inspect its memory strength, jump straight to its lesson, or turn it into a flashcard.</p>
                  {graph.summary.weak + graph.summary.fading > 0 && (
                    <div className="rounded-lg border border-brand-border bg-brand-surface-light/40 p-3">
                      <p className="font-medium">{graph.summary.weak + graph.summary.fading} concepts need a quick refresh</p>
                      <Link to={paths.review} className="mt-2 inline-block text-xs font-medium text-brand-gold-text hover:underline">Start Today’s review →</Link>
                    </div>
                  )}
                </div>
              )}
            </aside>
          </div>
        </div>
      )}
    </div>
  );
};
