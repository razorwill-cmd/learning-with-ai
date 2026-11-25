import React, { useMemo } from 'react';
import { LearningPlan } from '../types';
import { isUnlocked } from '../lib/progress';
import { CheckIcon } from './icons/CheckIcon';
import { LockClosedIcon } from './icons/LockClosedIcon';

const W = 1000, H = 520;

// Small seeded generator, so each plan always gets the same map.
const seeded = (text: string) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; }; };

export const RouteMap: React.FC<{ plan: LearningPlan; onOpen: () => void }> = ({ plan, onOpen }) => {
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
    const n = plan.modules.length;
    const stops = plan.modules.map((_, i) => ({ x: n === 1 ? W / 2 : 90 + (i * (W - 180)) / (n - 1), y: n === 1 ? H / 2 : H * 0.45 + Math.sin((i / (n - 1)) * Math.PI * 2.4 + 0.7) * H * 0.27 }));
    return { streets, stops };
  }, [plan.id, plan.modules.length]);

  const here = plan.modules.findIndex(m => !m.quizPassed);
  const at = here === -1 ? plan.modules.length - 1 : here;
  const line = (pts: { x: number; y: number }[]) => pts.map((p, i) => { if (!i) return `M${p.x} ${p.y}`; const q = pts[i - 1], m = (q.x + p.x) / 2; return `C${m} ${q.y} ${m} ${p.y} ${p.x} ${p.y}`; }).join('');

  return (
    <div className="card relative flex min-h-[440px] max-h-[860px] flex-col overflow-hidden">
      <div className="relative flex-1">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
          {streets.map((s, i) => <path key={i} d={s.d} fill="none" stroke="rgb(var(--text))" strokeOpacity={s.w > 8 ? 0.085 : s.w > 3 ? 0.065 : 0.05} strokeWidth={s.w} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
          <path d={line(stops)} fill="none" stroke="rgb(var(--muted))" strokeOpacity=".55" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <path d={line(stops.slice(0, at + 1))} fill="none" stroke="rgb(var(--accent))" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {plan.modules.map((m, i) => {
          const s = stops[i], now = i === here, open = isUnlocked(plan, i);
          return (
            <button key={m.id} onClick={onOpen} title={m.title} aria-label={`Module ${i + 1}: ${m.title}, ${m.quizPassed ? 'passed' : now ? 'current' : open ? 'open' : 'locked'}`}
              className="group absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${(s.x / W) * 100}%`, top: `${(s.y / H) * 100}%` }}>
              {now && <span className="absolute left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-gold/10" />}
              <span className={`relative grid h-11 w-11 place-items-center rounded-full border text-sm font-medium transition group-hover:scale-110 ${m.quizPassed ? 'border-brand-violet bg-brand-surface text-brand-violet' : now ? 'border-transparent bg-brand-gold text-brand-ink' : 'border-brand-border bg-brand-surface text-brand-text-muted'}`}>
                {m.quizPassed ? <CheckIcon className="h-5 w-5" /> : open ? i + 1 : <LockClosedIcon className="h-4 w-4" />}
              </span>
              <span className={`absolute left-1/2 top-full mt-2.5 hidden w-[clamp(84px,7vw,150px)] -translate-x-1/2 text-center text-xs leading-snug md:block ${now ? 'font-medium text-brand-text' : 'text-brand-text-muted'}`}><span className="line-clamp-3 rounded-lg bg-brand-surface/85 px-1 py-0.5">{m.title}</span></span>
            </button>
          );
        })}
      </div>
      <p className="flex items-center justify-between gap-4 border-t border-brand-border/60 px-6 py-4 text-sm text-brand-text-muted"><span>Select a stop to open the plan</span><span>{plan.modules.filter(m => m.quizPassed).length} of {plan.modules.length} modules passed</span></p>
    </div>
  );
};
