import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LearningPlan } from '../types';
import { isUnlocked } from '../lib/progress';
import { CheckIcon } from './icons/CheckIcon';
import { LockClosedIcon } from './icons/LockClosedIcon';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

const W = 1000, H = 520;

// Small seeded generator, so each plan always gets the same map.
const seeded = (text: string) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; }; };

// onOpen gets the index of the module whose stop was chosen.
export const RouteMap: React.FC<{ plan: LearningPlan; onOpen: (index: number) => void; hint?: string }> = ({ plan, onOpen, hint = 'Select a stop to see its lessons' }) => {
  const n = plan.modules.length;
  const { streets, stops } = useMemo(() => {
    const rnd = seeded(plan.id);
    // A town plan: a bent grid of avenues and cross streets, with short lanes inside the blocks.
    const cols = 11, rows = 7, tilt = (rnd() - 0.5) * 0.5;
    const grid = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => {
      const x = (c / (cols - 1)) * W * 1.3 - W * 0.15 + (rnd() - 0.5) * 46, y = (r / (rows - 1)) * H * 1.6 - H * 0.3 + (rnd() - 0.5) * 34;
      return [Math.round(x + (y - H / 2) * tilt), Math.round(y - (x - W / 2) * tilt * 0.7)];
    }));
    const path = (pts: number[][]) => pts.map((q, k) => `${k ? 'L' : 'M'}${q[0]} ${q[1]}`).join('');
    const streets: { d: string; w: number }[] = [];
    grid.forEach((row, r) => streets.push({ d: path(row), w: r % 3 === 1 ? 11 : 4 }));
    for (let c = 0; c < cols; c++) streets.push({ d: path(grid.map(row => row[c])), w: c % 4 === 2 ? 9 : 4 });
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      if (rnd() < 0.45) continue;
      const f = 0.3 + rnd() * 0.4, [a, b] = rnd() > 0.5 ? [[grid[r][c], grid[r][c + 1]], [grid[r + 1][c], grid[r + 1][c + 1]]] : [[grid[r][c], grid[r + 1][c]], [grid[r][c + 1], grid[r + 1][c + 1]]];
      const mid = (p: number[], q: number[]) => [Math.round(p[0] + (q[0] - p[0]) * f), Math.round(p[1] + (q[1] - p[1]) * f)];
      streets.push({ d: path([mid(a[0], a[1]), mid(b[0], b[1])]), w: 2 });
    }
    const stops = Array.from({ length: n }, (_, i) => ({ x: n === 1 ? W / 2 : 90 + (i * (W - 180)) / (n - 1), y: n === 1 ? H / 2 : H * 0.45 + Math.sin((i / (n - 1)) * Math.PI * 2.4 + 0.7) * H * 0.27 }));
    return { streets, stops };
  }, [plan.id, n]);

  const here = plan.modules.findIndex(m => !m.quizPassed);
  const at = here === -1 ? plan.modules.length - 1 : here;
  // Place each name below, above, right or left of its stop, wherever it overlaps no other name or stop.
  // Names that fit nowhere stay hidden; the stop's tooltip still shows them.
  const box = useRef<HTMLDivElement>(null);
  const labels = useRef<(HTMLSpanElement | null)[]>([]);
  const [place, setPlace] = useState<({ x: number; y: number } | null)[]>([]);
  const titles = plan.modules.map(m => m.title).join('\n');
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const layout = () => {
      const cw = el.clientWidth, ch = el.clientHeight, R = 22, GAP = 8, PAD = 6;
      const pts = stops.map(s => ({ x: (s.x / W) * cw, y: (s.y / H) * ch }));
      const taken = pts.map(p => ({ l: p.x - R, t: p.y - R, r: p.x + R, b: p.y + R }));
      const hits = (a: typeof taken[0]) => taken.some(t => a.l < t.r + PAD && t.l < a.r + PAD && a.t < t.b + PAD && t.t < a.b + PAD);
      const rank = (i: number) => (i === at ? -2 : i === pts.length - 1 ? -1 : i); // current stop, then the finish, then in order
      const order = pts.map((_, i) => i).sort((a, b) => rank(a) - rank(b));
      const out: ({ x: number; y: number } | null)[] = pts.map(() => null);
      for (const i of order) {
        const w = labels.current[i]?.offsetWidth ?? 0, h = labels.current[i]?.offsetHeight ?? 0, p = pts[i];
        if (!w) continue;
        const below = p.y + R + GAP, above = p.y - R - GAP - h, mid = p.y - h / 2;
        for (const [x, y] of [[p.x - w / 2, below], [p.x - w / 2, above], [p.x + R + GAP, mid], [p.x - R - GAP - w, mid],
          [p.x - R, below], [p.x + R - w, below], [p.x - R, above], [p.x + R - w, above]]) {
          const r = { l: x, t: y, r: x + w, b: y + h };
          if (x < 6 || y < 6 || r.r > cw - 6 || r.b > ch - 6 || hits(r)) continue;
          taken.push(r); out[i] = { x, y }; break;
        }
      }
      setPlace(prev => (JSON.stringify(prev) === JSON.stringify(out) ? prev : out));
    };
    const ro = new ResizeObserver(layout);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stops, at, titles]);

  const [hovered, setHovered] = useState<number | null>(null);
  const line = (pts: { x: number; y: number }[]) => pts.map((p, i) => { if (!i) return `M${p.x} ${p.y}`; const q = pts[i - 1], m = (q.x + p.x) / 2; return `C${m} ${q.y} ${m} ${p.y} ${p.x} ${p.y}`; }).join('');

  return (
    <div className={`card relative flex flex-col overflow-hidden ${n >= 9 ? 'min-h-[520px]' : 'min-h-[440px]'}`}>
      <div ref={box} className="relative flex-1">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
          {streets.map((s, i) => <path key={i} d={s.d} fill="none" stroke="rgb(var(--text))" strokeOpacity={s.w > 8 ? 0.085 : s.w > 3 ? 0.065 : 0.05} strokeWidth={s.w} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
          <path d={line(stops)} fill="none" stroke="rgb(var(--muted))" strokeOpacity=".55" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <path d={line(stops.slice(0, at + 1))} fill="none" stroke="rgb(var(--accent))" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {plan.modules.map((m, i) => {
          const s = stops[i], now = i === here, open = isUnlocked(plan, i);
          return (
            <Tooltip key={m.id}><TooltipTrigger asChild><button onClick={() => onOpen(i)} onMouseEnter={() => setHovered(i)} onMouseLeave={() => setHovered(h => (h === i ? null : h))} onFocus={() => setHovered(i)} onBlur={() => setHovered(h => (h === i ? null : h))}
              aria-label={`Module ${i + 1}: ${m.title}, ${m.quizPassed ? 'passed' : now ? 'current' : open ? 'open' : `locked. Opens when you pass Module ${i}'s quiz`}`}
              className="group absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${(s.x / W) * 100}%`, top: `${(s.y / H) * 100}%` }}>
              {now && <span className="absolute left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-gold/10" />}
              <span className={`relative grid h-11 w-11 place-items-center rounded-full border text-sm font-medium transition group-hover:scale-110 ${m.quizPassed ? 'border-brand-gold bg-brand-surface text-brand-gold-text' : now ? 'border-transparent bg-brand-gold text-brand-ink' : 'border-brand-border bg-brand-surface text-brand-text-muted'}`}>
                {m.quizPassed ? <CheckIcon className="h-5 w-5" /> : open ? i + 1 : <LockClosedIcon className="h-4 w-4" />}
              </span>
            </button></TooltipTrigger><TooltipContent>{open ? m.title : `${m.title} — Opens when you pass Module ${i}'s quiz`}</TooltipContent></Tooltip>
          );
        })}
        {plan.modules.map((m, i) => (
          <span key={m.id} ref={el => { labels.current[i] = el; }} aria-hidden="true" data-map-label
            className={`pointer-events-none absolute hidden w-[clamp(84px,7vw,150px)] text-center text-xs leading-snug md:block ${i === here ? 'font-medium text-brand-text' : 'text-brand-text-muted'}`}
            style={place[i] ? { left: place[i]!.x, top: place[i]!.y } : { left: 0, top: 0, visibility: 'hidden' }}>
            <span className="line-clamp-3 rounded-lg bg-brand-surface/85 px-1 py-0.5">{m.title}</span>
          </span>
        ))}
        {hovered !== null && plan.modules[hovered] && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 max-w-[90%] -translate-x-1/2 rounded-lg border border-brand-border bg-brand-surface/95 px-3 py-1.5 text-center text-xs shadow-lg backdrop-blur">
            <span className="font-medium text-brand-text">Module {hovered + 1}: {plan.modules[hovered].title}</span>
            {!isUnlocked(plan, hovered) && <span className="ml-2 text-brand-text-muted">(Locked)</span>}
          </div>
        )}
      </div>
      <p className="flex items-center justify-between gap-4 border-t border-brand-border/60 px-6 py-4 text-sm text-brand-text-muted"><span>{hint}</span><span>{plan.modules.filter(m => m.quizPassed).length} of {plan.modules.length} modules passed</span></p>
    </div>
  );
};
