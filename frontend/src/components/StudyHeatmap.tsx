import React, { useEffect, useState } from 'react';
import * as db from '../services/db';

const GOAL_KEY = 'lwa-daily-goal';
const GOALS = [1, 3, 5] as const;

export const StudyHeatmap: React.FC = () => {
  const [data, setData] = useState<db.HeatmapData | null>(null);
  const [goal, setGoal] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(GOAL_KEY));
      return GOALS.includes(saved as any) ? saved : 3;
    } catch {
      return 3;
    }
  });

  useEffect(() => {
    let alive = true;
    db.getActivityHeatmap().then(d => { if (alive) setData(d); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  if (!data) return null;

  const chooseGoal = (g: number) => {
    setGoal(g);
    try { localStorage.setItem(GOAL_KEY, String(g)); } catch { /* ignore */ }
  };

  const pct = Math.min(100, Math.round((data.todayCount / goal) * 100));
  const r = 18;
  const circ = 2 * Math.PI * r;
  const dash = circ * (1 - pct / 100);

  // Group 84 days into 12 columns of 7 rows (GitHub-style)
  const weeks: { day: string; count: number }[][] = [];
  for (let i = 0; i < data.cells.length; i += 7) {
    weeks.push(data.cells.slice(i, i + 7));
  }

  const levelClass = (count: number) => {
    if (count <= 0) return 'bg-brand-text/[.08]';
    if (count === 1) return 'bg-brand-accent/35';
    if (count === 2) return 'bg-brand-accent/65';
    return 'bg-brand-accent';
  };

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="relative grid h-12 w-12 place-items-center" aria-label={`Daily goal ${pct}% complete`}>
            <svg className="h-12 w-12 -rotate-90" viewBox="0 0 44 44">
              <circle cx="22" cy="22" r={r} fill="none" stroke="currentColor" strokeWidth="4" className="text-brand-text/10" />
              <circle
                cx="22" cy="22" r={r} fill="none" stroke="currentColor" strokeWidth="4"
                strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={dash}
                className="text-brand-accent transition-all duration-300"
              />
            </svg>
            <span className="absolute text-[11px] font-semibold">{pct}%</span>
          </div>
          <div>
            <h2 className="text-sm font-semibold">Study activity · last 12 weeks</h2>
            <p className="text-xs text-brand-text-muted">
              {data.todayCount} of {goal} today · {data.activeDays} active {data.activeDays === 1 ? 'day' : 'days'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          <span className="text-brand-text-muted">Daily goal:</span>
          {GOALS.map(g => (
            <button
              key={g}
              type="button"
              onClick={() => chooseGoal(g)}
              className={`rounded-full border px-2.5 py-0.5 transition ${
                goal === g
                  ? 'border-brand-accent bg-brand-accent/15 text-brand-text'
                  : 'border-brand-border text-brand-text-muted hover:border-brand-text/40'
              }`}
            >
              {g}/day
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 overflow-x-auto pb-1">
        <div className="inline-flex gap-1.5" role="grid" aria-label="12-week study activity heatmap">
          {weeks.map((week, wi) => (
            <div key={wi} className="flex flex-col gap-1.5" role="row">
              {week.map(cell => (
                <div
                  key={cell.day}
                  role="gridcell"
                  title={`${cell.day}: ${cell.count} ${cell.count === 1 ? 'activity' : 'activities'}`}
                  className={`h-3.5 w-3.5 rounded-[3px] transition ${levelClass(cell.count)}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
