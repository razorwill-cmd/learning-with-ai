import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as db from '../services/db';
import { DOT_R, layoutCourses, layoutModules, Measure, PAD } from '../lib/knowledgeMapLayout';
import { shortTitle } from '../lib/progress';
import { STRENGTH } from '../lib/memoryColors';

interface Props {
  graph: db.KnowledgeGraph;
  course: db.GraphCourse | null; // null shows every course
  selectedId: string | null;
  showLinks: boolean;
  matches: Set<string> | null; // concepts the search and filter leave; null when neither is in use
  svgRef: React.RefObject<SVGSVGElement | null>;
  onCourse: (id: string) => void;
  onConcept: (c: db.GraphConcept) => void;
  onNext: (c: db.GraphCourse) => void;
}

interface End {
  x: number; y: number; course: string;
  card: { x: number; y: number; w: number; h: number };
}

// Leave each dot between rows, then follow the card gutters to keep links
// clear of the labels, even in a single column on a phone.
function connectionPath(a: End, b: End, index: number) {
  const offset = (index % 3 - 1) * 3;
  const lane = (end: End, other: End) => end.card.x < other.card.x
    ? end.card.x + end.card.w + 8 + offset : end.card.x - 8 + offset;
  const start = lane(a,b), finish = lane(b,a);
  const bridge = a.card.y < b.card.y ? a.card.y + a.card.h + 8 : a.card.y - 8;
  const across = start === finish ? '' : ` V${bridge + offset} H${finish}`;
  return `M${a.x} ${a.y} v15.5 H${start}${across} V${b.y + 15.5} H${b.x} V${b.y}`;
}

const DARK = '#0b1220'; // text on a strength colour: readable on all four
const ctx = document.createElement('canvas').getContext('2d');

const Lines: React.FC<{ lines: string[]; x: number; y: number; step: number } & React.SVGProps<SVGTextElement>> = ({ lines, x, y, step, ...rest }) => (
  <text x={x} y={y} {...rest}>{lines.map((l, i) => <tspan key={i} x={x} y={y + i * step}>{l}</tspan>)}</text>
);

const ModuleDot: React.FC<{ m: db.GraphModule; n: number; x: number; y: number; next: boolean; faded: boolean }> = ({ m, n, x, y, next, faded }) => {
  const color = STRENGTH[m.strength].fill;
  const done = m.passed || (m.lessonsTotal > 0 && m.lessonsDone === m.lessonsTotal);
  return (
    <g opacity={faded ? 0.25 : 1}>
      {next && <circle cx={x} cy={y} r={DOT_R + 3} fill="none" stroke="rgb(var(--accent))" strokeWidth="2" />}
      <circle cx={x} cy={y} r={DOT_R - 1} fill={done ? color : 'rgb(var(--surface))'} stroke={color} strokeWidth="2" strokeDasharray={m.open ? undefined : '3 3'} />
      <text x={x} y={y + 3.5} textAnchor="middle" fontSize="10" fontWeight="600" fill={done ? DARK : 'rgb(var(--text))'}>{n}</text>
    </g>
  );
};

export const KnowledgeMapCanvas: React.FC<Props> = ({ graph, course, selectedId, showLinks, matches, svgRef, onCourse, onConcept, onNext }) => {
  const glass = React.useId();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [family, setFamily] = useState('system-ui, sans-serif');
  const [fontsReady, setFontsReady] = useState(false);
  const [near, setNear] = useState<string | null>(null); // the course under the pointer or keyboard
  const [at, setAt] = useState<string | null>(null); // the one item Tab stops on

  useLayoutEffect(() => {
    const el = box.current!;
    setFamily(getComputedStyle(el).fontFamily);
    setWidth(Math.floor(el.clientWidth));
    const ro = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)));
    ro.observe(el);
    let live = true;
    document.fonts?.ready.then(() => { if (live) setFontsReady(true); });
    return () => { live = false; ro.disconnect(); };
  }, []);

  const layout = useMemo(() => {
    const measure: Measure = (text, size, weight) => {
      if (!ctx) return text.length * size * 0.6;
      ctx.font = `${weight} ${size}px ${family}`;
      return ctx.measureText(text).width;
    };
    if (width < 80) return null;
    return course ? { course: layoutModules(course, width, measure), all: null } : { course: null, all: layoutCourses(graph.courses, width, measure, shortTitle) };
    // fontsReady: text is measured again once the app's font has loaded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, course, width, family, fontsReady]);

  const linkCount = useMemo(() => {
    const n = new Map<string, number>();
    for (const e of graph.connections) for (const id of [e.from, e.to]) n.set(id, (n.get(id) ?? 0) + 1);
    return n;
  }, [graph]);

  // Links between courses, gathered into one line per pair of modules.
  const lines = useMemo(() => {
    if (!layout?.all) return [];
    const dots = new Map<string, End>(layout.all.cards.flatMap(c => c.dots.map((d): [string, End] => [d.module.id, { x: d.x, y: d.y, course: c.course.id, card: c }])));
    const concepts = new Map<string, db.GraphConcept>(graph.courses.flatMap(c => c.concepts.map((x): [string, db.GraphConcept] => [x.id, x])));
    const out = new Map<string, { key: string; a: End; b: End; terms: string[] }>();
    for (const e of graph.connections) {
      const from = concepts.get(e.from), to = concepts.get(e.to);
      const a = from && dots.get(from.moduleId), b = to && dots.get(to.moduleId);
      if (!from || !to || !a || !b || (matches && !matches.has(from.id) && !matches.has(to.id))) continue;
      const key = [from.moduleId, to.moduleId].sort().join(' ');
      const line = out.get(key) ?? { key, a, b, terms: [] };
      line.terms.push(e.sharedTerm);
      out.set(key, line);
    }
    return [...out.values()];
  }, [layout, graph, matches]);

  // Every item that can be pressed, in reading order.
  const order = useMemo<string[]>(() => (layout?.all ? layout.all.cards.map(c => c.course.id)
    : layout?.course.boxes.flatMap(b => [...(b.next ? ['next'] : []), ...b.rows.map(r => r.concept.id)]) ?? []), [layout]);
  const stop = at && order.includes(at) ? at : selectedId && order.includes(selectedId) ? selectedId : order[0];
  const go = (id: string | undefined) => {
    if (id) svgRef.current?.querySelector<SVGGElement>(`[data-item="${CSS.escape(id)}"]`)?.focus();
  };
  const onKeyDown: React.KeyboardEventHandler = e => {
    hadKeyboard.current = true;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const i = order.indexOf(stop ?? '');
    const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: order.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(order[Math.max(0, Math.min(order.length - 1, to))]);
  };

  // Going in or out of a course replaces the item that had the keyboard: give it to the matching one.
  const shown = useRef<string | null>(course?.id ?? null);
  const hadKeyboard = useRef(false);
  useEffect(() => {
    const before = shown.current;
    if (before === (course?.id ?? null)) return;
    shown.current = course?.id ?? null;
    if (hadKeyboard.current) go(course ? (course.next ? 'next' : order[0]) : before ?? order[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course, order]);

  // A concept picked from a list beside the map may be off screen (on a phone, its details cover the lower half).
  useEffect(() => {
    const el = selectedId && svgRef.current?.querySelector(`[data-item="${CSS.escape(selectedId)}"]`);
    if (!el) return;
    const { top, bottom } = el.getBoundingClientRect();
    if (top < 80 || bottom > window.innerHeight * (window.innerWidth < 1024 ? 0.55 : 1)) el.scrollIntoView({ block: window.innerWidth < 1024 ? 'start' : 'center' });
  }, [selectedId, svgRef, layout]);

  const item = (id: string, label: string, act: () => void, pressed?: boolean) => ({
    'data-item': id, role: 'button', tabIndex: id === stop ? 0 : -1, 'aria-label': label, 'aria-pressed': pressed,
    className: 'cursor-pointer outline-offset-2',
    onClick: act,
    onFocus: () => { setAt(id); if (!course) setNear(id); },
    onBlur: () => setNear(null),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } },
  });

  const muted = 'rgb(var(--muted))', text = 'rgb(var(--text))', border = 'rgb(var(--border))', accent = 'rgb(var(--accent))';
  const size = layout?.all ?? layout?.course;
  return (
    <div ref={box} className="min-w-0"
      onPointerDown={() => { hadKeyboard.current = false; }}
      onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) hadKeyboard.current = false; }}>
      {layout && size && (
        <svg ref={svgRef} width={size.width} height={size.height} viewBox={`0 0 ${size.width} ${size.height}`} fontFamily={family}
          className="block select-none overflow-visible km-canvas" role="group" onKeyDown={onKeyDown}
          aria-label={course ? `${course.title}: modules in learning order. Use the arrow keys to move.` : 'Your courses. Use the arrow keys to move.'}>
          <defs>
            <linearGradient id={glass} x1="0" x2="1" y1="0" y2=".78">
              <stop stopColor={accent} stopOpacity=".12" />
              <stop offset=".6" stopColor={accent} stopOpacity=".035" />
              <stop offset="1" stopColor={muted} stopOpacity=".04" />
            </linearGradient>
          </defs>
          {layout.all && (
            <>
              {layout.all.cards.map(c => (
                <rect key={c.course.id} x={c.x + 0.5} y={c.y + 0.5} width={c.w - 1} height={c.h - 1} rx="15" fill={`url(#${glass})`} stroke={near === c.course.id ? accent : border} />
              ))}
              <g fill="none" stroke={accent} strokeDasharray="6 4" strokeLinecap="round" strokeLinejoin="round" data-links="">
                {lines.filter(l => showLinks || l.a.course === near || l.b.course === near).map(({ key, a, b, terms }, index) => {
                  const hot = a.course === near || b.course === near;
                  return (
                    <path key={key} d={connectionPath(a,b,index)}
                      strokeWidth={Math.min(4, 1 + terms.length * 0.6)} strokeOpacity={hot ? 0.9 : near ? 0.15 : 0.68}>
                      <title>{`Shared: ${[...new Set(terms)].join(', ')}`}</title>
                    </path>
                  );
                })}
              </g>
              {layout.all.cards.map(c => {
                const found = matches ? c.course.concepts.filter(x => matches.has(x.id)) : [];
                const hit = new Set(found.map(x => x.moduleId));
                const inner = c.w - PAD * 2;
                return (
                  <g key={c.course.id} {...item(c.course.id, `${c.course.title}, ${c.course.percent}% complete, ${c.course.modules.length} modules, ${c.course.concepts.length} concepts. ${c.foot}${matches ? `. ${found.length} found` : ''}`, () => onCourse(c.course.id))}
                    onMouseEnter={() => setNear(c.course.id)} onMouseLeave={() => setNear(null)}>
                    <rect x={c.x} y={c.y} width={c.w} height={c.h} rx="15" fill="transparent" />
                    <g opacity={matches && !found.length ? 0.35 : 1}>
                      <Lines lines={c.title} x={c.x + PAD} y={c.y + PAD + 13} step={20} fontSize="15" fontWeight="600" fill={text} data-course-title="" />
                      <text x={c.x + c.w - PAD} y={c.y + PAD + 13} textAnchor="end" fontSize="13" fontWeight="600" fill="rgb(var(--accent-text))">{c.course.percent}%</text>
                      <rect x={c.x + PAD} y={c.barY} width={inner} height="4" rx="2" fill="rgb(var(--text) / .1)" />
                      {c.course.percent > 0 && <rect x={c.x + PAD} y={c.barY} width={Math.max(4, (inner * c.course.percent) / 100)} height="4" rx="2" fill={accent} />}
                      {c.dots.slice(1).map((d, i) => d.y === c.dots[i].y && (
                        <line key={d.module.id} x1={c.dots[i].x + DOT_R} x2={d.x - DOT_R} y1={d.y} y2={d.y} stroke={border} strokeWidth="2" />
                      ))}
                      {c.dots.map(d => (
                        <g key={d.module.id} data-module-dot="">
                          <title>{`Module ${d.n}: ${d.module.title} (${STRENGTH[d.module.strength].label})`}</title>
                          <ModuleDot m={d.module} n={d.n} x={d.x} y={d.y} next={c.course.next?.moduleId === d.module.id} faded={Boolean(matches) && !hit.has(d.module.id)} />
                        </g>
                      ))}
                      <text x={c.x + PAD} y={c.footY} fontSize="12" fontWeight="500" fill={muted}>{matches ? `${found.length} found` : c.foot}</text>
                    </g>
                  </g>
                );
              })}
            </>
          )}
          {layout.course && course && (
            <>
              <defs>
                <marker id="km-arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M 0 0 L 8 4 L 0 8 z" fill={muted} /></marker>
              </defs>
              {layout.course.arrows.map((d, i) => <path key={i} d={d} fill="none" stroke={muted} strokeWidth="1.5" strokeLinejoin="round" markerEnd="url(#km-arrow)" />)}
              {layout.course.boxes.map(b => (
                <g key={b.module.id} data-module-box="">
                  <rect x={b.x + 0.5} y={b.y + 0.5} width={b.w - 1} height={b.h - 1} rx="15" fill={`url(#${glass})`} stroke={b.next ? accent : border} strokeWidth={b.next ? 1.5 : 1} strokeDasharray={b.module.open ? undefined : '5 4'} />
                  <ModuleDot m={b.module} n={b.n} x={b.x + PAD + DOT_R - 1} y={b.y + PAD + 10} next={false} faded={false} />
                  <Lines lines={b.title} x={b.x + PAD + 32} y={b.y + PAD + 14} step={18} fontSize="14" fontWeight="600" fill={text} />
                  <text x={b.x + PAD + 32} y={b.subY} fontSize="11" fill={muted}>{b.sub}</text>
                  {b.next && (
                    <g {...item('next', b.next.lines.join(' '), () => onNext(course))}>
                      <rect x={b.next.x} y={b.next.y} width={b.next.w} height={b.next.h} rx="8" fill="rgb(var(--accent) / .14)" />
                      <Lines lines={b.next.lines} x={b.next.x + 10} y={b.next.y + 18} step={16} fontSize="12" fontWeight="600" fill="rgb(var(--accent-text))" />
                    </g>
                  )}
                  {b.captions.map(c => <text key={c.lessonId} x={b.x + PAD} y={c.y} fontSize="11" fontWeight="500" fill={muted}>{c.text}</text>)}
                  {b.note.length > 0 && <Lines lines={b.note} x={b.x + PAD} y={b.noteY} step={16} fontSize="12" fill={muted} />}
                  {b.rows.map(({ concept: c, lines: label, x, y, w, h }) => {
                    const links = linkCount.get(c.id) ?? 0, on = selectedId === c.id;
                    return (
                      <g key={c.id} {...item(c.id, `${c.label}, ${STRENGTH[c.strength].label}${links ? `, linked to ${links} in other courses` : ''}`, () => onConcept(c), on)}
                        className="group cursor-pointer scroll-mt-24 outline-offset-0" opacity={matches && !matches.has(c.id) ? 0.25 : 1}>
                        <rect x={x} y={y} width={w} height={h} rx="7" className={on ? '' : 'opacity-0 group-hover:opacity-100'} fill={on ? 'rgb(var(--accent) / .16)' : 'rgb(var(--text) / .06)'} stroke={on ? accent : 'none'} />
                        <circle cx={x + 12} cy={y + 13} r="5" fill={STRENGTH[c.strength].fill} />
                        <Lines lines={label} x={x + 24} y={y + 17} step={16} fontSize="12.5" fontWeight="500" fill={text} />
                        {links > 0 && <text x={x + w - 8} y={y + 17} textAnchor="end" fontSize="11" fill={muted}>↔{links}</text>}
                      </g>
                    );
                  })}
                </g>
              ))}
            </>
          )}
        </svg>
      )}
    </div>
  );
};
