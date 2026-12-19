import React, { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import * as db from '../services/db';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';

const GOAL_KEY = 'lwa-daily-goal';
const GOALS = [1, 3, 5] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface GridCell {
  day: string;
  count: number;
  inRange: boolean;
}

const formatDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};

// With `days`, only the most recent of them, and without the daily goal: the small calendar in Learning Analytics.
export const StudyHeatmap: React.FC<{ days?: number }> = React.memo(({ days }) => {
  const [full, setFull] = useState<db.HeatmapData | null>(null);
  const data = useMemo(() => {
    if (!full || !days) return full;
    const cells = full.cells.slice(-days);
    return { ...full, cells, activeDays: cells.filter(c => c.count > 0).length };
  }, [full, days]);
  const [goal, setGoal] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(GOAL_KEY));
      return Number.isFinite(saved) && saved >= 1 && saved <= 10 ? Math.round(saved) : 3;
    } catch {
      return 3;
    }
  });

  useEffect(() => {
    let alive = true;
    db.getActivityHeatmap().then(d => { if (alive) setFull(d); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  // Align cells to Sunday..Saturday columns so rows match real weekdays and month headers line up cleanly.
  const { weeks, monthLabels, weekTotal, totalActivities } = useMemo(() => {
    if (!data || data.cells.length === 0) {
      return { weeks: [] as GridCell[][], monthLabels: [] as (string | null)[], weekTotal: 0, totalActivities: 0 };
    }
    const first = data.cells[0];
    const firstDow = new Date(`${first.day}T00:00:00Z`).getUTCDay(); // 0 = Sun
    const padded: GridCell[] = [];
    for (let i = 0; i < firstDow; i++) {
      padded.push({ day: `pad-start-${i}`, count: 0, inRange: false });
    }
    for (const c of data.cells) {
      padded.push({ day: c.day, count: c.count, inRange: true });
    }
    while (padded.length % 7 !== 0) {
      padded.push({ day: `pad-end-${padded.length}`, count: 0, inRange: false });
    }

    const cols: GridCell[][] = [];
    for (let i = 0; i < padded.length; i += 7) {
      cols.push(padded.slice(i, i + 7));
    }

    // Label the first column where each month appears (skip if too close to previous label).
    const labels: (string | null)[] = cols.map(() => null);
    let lastMonth = -1;
    let lastLabelCol = -4;
    cols.forEach((col, ci) => {
      const firstReal = col.find(c => c.inRange);
      if (!firstReal) return;
      const m = Number(firstReal.day.slice(5, 7)) - 1;
      if (m !== lastMonth) {
        if (ci - lastLabelCol >= 3) {
          labels[ci] = MONTHS[m];
          lastLabelCol = ci;
        }
        lastMonth = m;
      }
    });

    const last7 = data.cells.slice(-7);
    const wTotal = last7.reduce((sum, c) => sum + c.count, 0);
    const allTotal = data.cells.reduce((sum, c) => sum + c.count, 0);
    return { weeks: cols, monthLabels: labels, weekTotal: wTotal, totalActivities: allTotal };
  }, [data]);

  if (!data) return null;

  const chooseGoal = (g: number) => {
    setGoal(g);
    try { localStorage.setItem(GOAL_KEY, String(g)); } catch { /* ignore */ }
  };

  const pct = Math.min(100, Math.round((data.todayCount / goal) * 100));
  const r = 20;
  const circ = 2 * Math.PI * r;
  const dash = circ * (1 - pct / 100);
  const goalMet = data.todayCount >= goal;

  const levelClass = (count: number) => {
    if (count <= 0) return 'bg-brand-text/[.10] dark:bg-brand-text/[.08]';
    if (count === 1) return 'bg-brand-accent/35';
    if (count <= 3) return 'bg-brand-accent/65';
    return 'bg-brand-accent';
  };

  const numWeeks = weeks.length;
  const spanLabel = days ? `last ${Math.round(days / 7)} weeks` : numWeeks >= 48 ? 'past year' : `last ${numWeeks} weeks`;

  return (
    <section className={days ? 'card p-5' : 'card p-5 sm:p-6'} aria-label={days ? 'Study days' : 'Study activity'}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {!days && <div className="relative grid h-14 w-14 flex-shrink-0 place-items-center" aria-label={`Daily goal ${pct}% complete`}>
            <svg className="h-14 w-14 -rotate-90" viewBox="0 0 48 48">
              <circle cx="24" cy="24" r={r} fill="none" stroke="currentColor" strokeWidth="4" className="text-brand-text/10" />
              <circle
                cx="24" cy="24" r={r} fill="none" stroke="currentColor" strokeWidth="4"
                strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={dash}
                className="text-brand-accent transition-all duration-300"
              />
            </svg>
            <span className={`absolute text-xs font-semibold ${goalMet ? 'text-brand-gold-text' : 'text-brand-text'}`}>{pct}%</span>
          </div>}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold">{days ? 'Study days' : 'Study activity'}</h2>
              <Badge variant="secondary" className="bg-brand-text/[.07] text-[11px] font-medium text-brand-text-muted">{spanLabel}</Badge>
            </div>
            <p className="mt-0.5 text-xs text-brand-text-muted">
              {!days && <><span className="font-medium text-brand-text">{data.todayCount} of {goal}</span> today{' · '}
              <span className="font-medium text-brand-text">{weekTotal}</span> this week{' · '}</>}
              <span className="font-medium text-brand-text">{data.activeDays}</span> active {data.activeDays === 1 ? 'day' : 'days'}
              {!days && totalActivities > 0 && (
                <>
                  {' · '}
                  <span className="font-medium text-brand-text">{totalActivities}</span> total
                </>
              )}
            </p>
          </div>
        </div>

        {!days && <div className="flex items-center gap-1.5 text-xs">
          <span className="mr-1 text-brand-text-muted">Daily goal</span>
          <ToggleGroup type="single" value={String(goal)} variant="segmented" size="auto" className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 gap-0">
            {GOALS.map(g => (
              <ToggleGroupItem value={String(g)}
               
                key={g}
               
                onClick={() => chooseGoal(g)}
                className="rounded-full px-2.5 py-1 text-xs font-medium"
              >
                {g}/day
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>}
      </div>

      {/* Full-width responsive calendar grid */}
      <div className="mt-5 overflow-x-auto pb-1">
        <div className={days ? undefined : 'min-w-[640px]'} style={days ? { maxWidth: numWeeks * 26 + 36 } : undefined}>
          {/* Month labels row */}
          <div className="mb-1.5 flex items-center gap-2">
            <div className="w-7 flex-shrink-0" />
            <div
              className="grid flex-1 gap-[3px]"
              style={{ gridTemplateColumns: `repeat(${numWeeks}, minmax(0, 1fr))` }}
            >
              {monthLabels.map((lbl, i) => (
                <span key={i} className="overflow-visible whitespace-nowrap text-[10px] leading-none text-brand-text-muted">
                  {lbl || ''}
                </span>
              ))}
            </div>
          </div>

          {/* Weekday labels + cells */}
          <div className="flex gap-2">
            <div className="grid w-7 flex-shrink-0 grid-rows-7 gap-[3px] text-[10px] leading-none text-brand-text-muted">
              <span />
              <span className="flex items-center">Mon</span>
              <span />
              <span className="flex items-center">Wed</span>
              <span />
              <span className="flex items-center">Fri</span>
              <span />
            </div>

            <div
              className="grid flex-1 gap-[3px]"
              style={{ gridTemplateColumns: `repeat(${numWeeks}, minmax(0, 1fr))` }}
              role="grid"
              aria-label="Study activity heatmap"
            >
              {weeks.map((week, wi) => (
                <div key={wi} className="grid grid-rows-7 gap-[3px]" role="row">
                  {week.map(cell => {
                    if (!cell.inRange) {
                      return <div key={cell.day} className="aspect-square w-full" aria-hidden="true" />;
                    }
                    const isToday = cell.day === data.today;
                    const label = `${formatDay(cell.day)}: ${cell.count} ${cell.count === 1 ? 'activity' : 'activities'}${isToday ? ' (Today)' : ''}`;
                    return (
                      <div
                        key={cell.day}
                        role="gridcell"
                        title={label}
                        aria-label={label}
                        className={`aspect-square w-full rounded-[3px] transition-colors ${levelClass(cell.count)} ${
                          isToday ? 'ring-1 ring-brand-text/60 ring-offset-1 ring-offset-brand-surface' : ''
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-brand-text-muted">
        <span>{days ? 'A lesson, quiz or review makes it a study day.' : 'Lessons finished, quizzes taken, and reviews completed count toward your daily goal.'}</span>
        <div className="flex items-center gap-1.5">
          <span>Less</span>
          <span className="h-3 w-3 rounded-[3px] bg-brand-text/[.10] dark:bg-brand-text/[.08]" />
          <span className="h-3 w-3 rounded-[3px] bg-brand-accent/35" />
          <span className="h-3 w-3 rounded-[3px] bg-brand-accent/65" />
          <span className="h-3 w-3 rounded-[3px] bg-brand-accent" />
          <span>More</span>
        </div>
      </div>
    </section>
  );
});
