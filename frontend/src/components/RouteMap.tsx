import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, Check, Flag, LockKeyhole, Route } from 'lucide-react';
import type { LearningPlan } from '../types';
import { isUnlocked, quizReady } from '../lib/progress';
import { scrollBehavior } from '../lib/motion';
import { Button } from './ui/button';
import './maps.css';

interface Props {
  plan: LearningPlan;
  targetId: string | null;
  onOpen: (index: number) => void;
}

// Wrap the route back on itself. Visual ordering changes with available space,
// while DOM order, screen reader order and keyboard movement stay sequential.
export function RouteMap({ plan, targetId, onOpen }: Props) {
  const grid = useRef<HTMLOListElement>(null);
  const [columns, setColumns] = useState(1);
  const [preview, setPreview] = useState<number | null>(null);
  const modules = plan.modules;
  const current = modules.findIndex((m, i) => !m.quizPassed && isUnlocked(plan, i));
  const passed = modules.filter(m => m.quizPassed).length;
  const target = targetId ? modules.findIndex(m => m.id === targetId) : -1;
  const count = modules.length;
  const active = preview ?? (target >= 0 ? target : current);
  const chosen = modules[active];
  const focusStop = (i: number) => {
    const button = grid.current?.querySelectorAll('button')[i];
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ behavior: scrollBehavior(), block: 'nearest' });
  };

  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const fit = () => setColumns(Math.max(1, Math.min(4, count, Math.floor((el.clientWidth + 32) / 238))));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [count]);

  useEffect(() => {
    if (target < 0) return;
    const frame = requestAnimationFrame(() => focusStop(target));
    return () => cancelAnimationFrame(frame);
  }, [target]);

  if (!count) return <div className="card p-8 text-center">No modules yet</div>;

  return <section aria-label="Course map" className="card map-route">
    <div className="map-route-head">
      <div className="flex items-center gap-3">
        <Route className="size-6 shrink-0 text-brand-gold-text" />
        <div>
          <h2 className="text-lg font-semibold">Course map</h2>
          <p className="text-xs text-brand-text-muted">{passed} of {count} modules passed</p>
        </div>
      </div>
      {current >= 0 ? <Button variant="outline" size="sm" onClick={() => focusStop(current)}>Find current module</Button>
        : <span className="flex items-center gap-2 text-sm text-brand-good"><Flag className="size-4" />All modules passed</span>}
    </div>
    <ol ref={grid} className="map-trail" style={{ gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` }}>
      {modules.map((m,i) => {
        const row = Math.floor(i / columns);
        const back = row % 2 === 1;
        const turn = (i + 1) % columns === 0;
        const col = back ? columns - i % columns : i % columns + 1;
        const locked = !isUnlocked(plan,i);
        const lessons = m.lessons ?? [];
        const done = lessons.filter(l => l.completed).length;
        const status = m.quizPassed ? 'Passed' : locked ? 'Locked' : quizReady(m) ? 'Quiz ready' : i === current ? 'Current' : 'Available';
        const label = locked ? `locked. Opens when you pass Module ${i}'s quiz` : status.toLowerCase();
        const Arrow = turn ? ArrowDown : back ? ArrowLeft : ArrowRight;
        return <li key={m.id} style={{ gridRow: row + 1, gridColumn: col }} data-passed={!!m.quizPassed}>
          <button type="button" aria-label={`Module ${i+1}: ${m.title}, ${label}`}
            aria-current={current === i ? 'step' : undefined} data-locked={locked}
            className="map-stop" title={m.title}
            onMouseEnter={() => setPreview(i)} onMouseLeave={() => setPreview(null)}
            onFocus={() => setPreview(i)} onBlur={() => setPreview(null)}
            onClick={() => onOpen(i)}
            onKeyDown={e => {
              const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: count - 1 }[e.key];
              if (to !== undefined) { e.preventDefault(); focusStop(Math.max(0, Math.min(count - 1, to))); }
            }}>
            <span className="map-number h-11 w-11">{String(i + 1).padStart(2, '0')}</span>
            <span className="map-status">
              {m.quizPassed ? <Check /> : locked ? <LockKeyhole /> : <Flag />}{status}
            </span>
            <span data-map-label className="map-stop-title">{m.title}</span>
            {!locked && <span className="text-xs text-brand-text-muted">
              {lessons.length ? `${done} of ${lessons.length} ${lessons.length === 1 ? 'lesson' : 'lessons'}` : quizReady(m) ? 'Assessment' : 'Open module'}
              {m.quizPassed && typeof m.quizScore === 'number' && ` · ${m.quizScore}%`}
            </span>}
          </button>
          {i < count - 1 && <span className={'map-step ' + (turn ? 'down' : back ? 'left' : 'right')} aria-hidden="true"><Arrow /></span>}
        </li>;
      })}
    </ol>
    <div className="map-route-foot text-sm text-brand-text-muted">
      {chosen ? <><strong className="text-brand-text">Module {active + 1} · {chosen.title}</strong>
        <p className="mt-1">{!isUnlocked(plan, active) ? `Opens when you pass Module ${active}'s quiz` :
          chosen.description || 'Select the module to view its outline.'}</p></> : 'Select any module to review its outline.'}
    </div>
  </section>;
}
