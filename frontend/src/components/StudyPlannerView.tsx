import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { LearningPlan, Lesson } from '../types';
import { paths } from '../lib/paths';
import { lessonsOf, shortTitle } from '../lib/progress';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { notify } from './Toast';

interface StudyPlannerViewProps {
  plans: LearningPlan[];
  onBack: () => void;
}

const PRESETS = [
  { label: '7 days', days: 7 },
  { label: '14 days', days: 14 },
  { label: '30 days', days: 30 },
  { label: '60 days', days: 60 },
];

const addDaysIso = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const daysBetween = (targetIso: string) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const [y, m, day] = targetIso.split('-').map(Number);
  if (!y || !m || !day) return 0;
  const target = new Date(y, m - 1, day).getTime();
  return Math.max(0, Math.round((target - today) / 86_400_000));
};

export const StudyPlannerView: React.FC<StudyPlannerViewProps> = ({ plans, onBack }) => {
  const [schedules, setSchedules] = useState<db.StudySchedule[] | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(() => plans[0]?.id || '');
  const [targetDate, setTargetDate] = useState<string>(() => addDaysIso(21));
  const [minutesPerDay, setMinutesPerDay] = useState<number>(30);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    db.getStudySchedules()
      .then(list => {
        setSchedules(list);
        if (list.length > 0 && !selectedPlanId) setSelectedPlanId(list[0].planId);
      })
      .catch(() => setSchedules([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedPlanId && plans.length > 0) setSelectedPlanId(plans[0].id);
  }, [plans, selectedPlanId]);

  const scheduleMap = useMemo(
    () => new Map((schedules || []).map(s => [s.planId, s])),
    [schedules],
  );

  // Sync form controls when switching selected course
  useEffect(() => {
    const existing = scheduleMap.get(selectedPlanId);
    if (existing) {
      setTargetDate(existing.targetDate);
      setMinutesPerDay(existing.minutesPerDay);
    } else {
      setTargetDate(addDaysIso(21));
      setMinutesPerDay(30);
    }
  }, [selectedPlanId, scheduleMap]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlanId || saving) return;
    setSaving(true);
    try {
      const saved = await db.saveStudySchedule(selectedPlanId, targetDate, minutesPerDay);
      setSchedules(prev => {
        const next = (prev || []).filter(s => s.planId !== saved.planId);
        return [...next, saved].sort((a, b) => a.targetDate.localeCompare(b.targetDate));
      });
      notify('Study schedule saved.');
    } catch (err: any) {
      notify(err?.message || 'Could not save study schedule.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (planId: string) => {
    try {
      await db.deleteStudySchedule(planId);
      setSchedules(prev => (prev || []).filter(s => s.planId !== planId));
      notify('Schedule removed.');
    } catch {
      notify('Could not remove schedule.');
    }
  };

  // Compute live auto-rebalancing plan for every scheduled course
  const computed = useMemo(() => {
    return (schedules || [])
      .map(s => {
        const plan = plans.find(p => p.id === s.planId);
        if (!plan) return null;
        const all = lessonsOf(plan);
        const remaining = all.filter(l => !l.completed);
        const daysLeft = Math.max(1, daysBetween(s.targetDate));
        const perDay = remaining.length ? Math.max(1, Math.ceil(remaining.length / daysLeft)) : 0;
        const lessonMins = plan.preferences?.minutes || 20;
        const estMinutesToday = remaining.slice(0, perDay).length * lessonMins;
        const pace: 'done' | 'comfortable' | 'stretch' | 'overdue' =
          remaining.length === 0
            ? 'done'
            : daysBetween(s.targetDate) === 0
              ? 'overdue'
              : estMinutesToday <= s.minutesPerDay * 1.25
                ? 'comfortable'
                : 'stretch';

        // Build next 7-day rolling buckets
        const days: { dateLabel: string; lessons: Lesson[] }[] = [];
        let cursor = 0;
        for (let d = 0; d < 7 && cursor < remaining.length; d++) {
          const dt = new Date();
          dt.setDate(dt.getDate() + d);
          const lbl = d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
          const slice = remaining.slice(cursor, cursor + perDay);
          cursor += perDay;
          days.push({ dateLabel: lbl, lessons: slice });
        }

        return { schedule: s, plan, remaining, total: all.length, daysLeft, perDay, estMinutesToday, pace, days };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [schedules, plans]);

  return (
    <div className="page space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader
          title="AI Study Planner"
          intro="Set a target finish date for any course — your daily schedule automatically rebalances as you learn."
          onBack={onBack}
        />
        <Link to={paths.analytics} className="btn-quiet px-3.5 py-2 text-xs">
          View Analytics
        </Link>
      </div>

      {schedules === null ? (
        <LoadingSpinner />
      ) : plans.length === 0 ? (
        <div className="card p-8 text-center">
          <h2 className="text-lg font-semibold">No courses to schedule yet</h2>
          <p className="mt-1 text-sm text-brand-text-muted">Create your first course to build a personalized daily study plan.</p>
          <Link to={paths.start()} className="btn-primary mt-5 inline-flex">Set up a course</Link>
        </div>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          {/* Left: Goal Builder */}
          <form onSubmit={handleSave} className="card space-y-4 p-5 lg:sticky lg:top-4">
            <div>
              <h2 className="text-base font-semibold">Set a target date</h2>
              <p className="mt-0.5 text-xs text-brand-text-muted">Pick a course and deadline to auto-calculate your daily pace.</p>
            </div>

            <div>
              <label htmlFor="planner-course" className="mb-1 block text-xs font-medium text-brand-text-muted">Course</label>
              <select
                id="planner-course"
                value={selectedPlanId}
                onChange={e => setSelectedPlanId(e.target.value)}
                className="field-sm w-full"
              >
                {plans.map(p => (
                  <option key={p.id} value={p.id}>{shortTitle(p.title)}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="planner-date" className="mb-1 block text-xs font-medium text-brand-text-muted">Target finish date</label>
              <input
                id="planner-date"
                type="date"
                min={addDaysIso(1)}
                value={targetDate}
                onChange={e => setTargetDate(e.target.value)}
                className="field-sm w-full"
                required
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PRESETS.map(pr => (
                  <button
                    key={pr.days}
                    type="button"
                    onClick={() => setTargetDate(addDaysIso(pr.days))}
                    className="rounded-full border border-brand-border bg-brand-text/[.03] px-2.5 py-0.5 text-[11px] text-brand-text-muted hover:border-brand-accent/60 hover:text-brand-text"
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="planner-mins" className="font-medium text-brand-text-muted">Daily time budget</label>
                <span className="font-semibold text-brand-text">{minutesPerDay} min/day</span>
              </div>
              <input
                id="planner-mins"
                type="range"
                min={15}
                max={120}
                step={15}
                value={minutesPerDay}
                onChange={e => setMinutesPerDay(Number(e.target.value))}
                className="w-full accent-brand-gold"
              />
            </div>

            <button type="submit" disabled={saving} className="btn-primary w-full py-2.5 text-sm">
              {saving ? 'Saving…' : scheduleMap.has(selectedPlanId) ? 'Update schedule' : 'Create daily schedule'}
            </button>
          </form>

          {/* Right: Active Auto-Rebalancing Schedules */}
          <div className="space-y-4">
            {computed.length === 0 ? (
              <div className="card p-10 text-center">
                <p className="text-base font-semibold">No study schedules yet</p>
                <p className="mt-1 text-sm text-brand-text-muted">
                  Pick a course on the left and choose a target date to see your day-by-day study roadmap.
                </p>
              </div>
            ) : (
              computed.map(item => (
                <section key={item.plan.id} className="card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold">{shortTitle(item.plan.title)}</h2>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            item.pace === 'done'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : item.pace === 'comfortable'
                                ? 'bg-brand-accent/15 text-brand-gold-text'
                                : item.pace === 'stretch'
                                  ? 'bg-amber-500/15 text-amber-400'
                                  : 'bg-red-500/15 text-red-400'
                          }`}
                        >
                          {item.pace === 'done'
                            ? 'Completed'
                            : item.pace === 'comfortable'
                              ? 'On track'
                              : item.pace === 'stretch'
                                ? 'Tight pace'
                                : 'Target date reached'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-brand-text-muted">
                        Target: <strong>{item.schedule.targetDate}</strong> ({item.daysLeft}d left) · {item.remaining.length} of {item.total} lessons remaining · ~{item.perDay} {item.perDay === 1 ? 'lesson' : 'lessons'}/day
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemove(item.plan.id)}
                      className="text-xs text-brand-text-muted hover:text-brand-bad"
                    >
                      Remove
                    </button>
                  </div>

                  {item.days.length > 0 && (
                    <div className="mt-4 space-y-2.5">
                      {item.days.map(day => (
                        <div key={day.dateLabel} className="rounded-xl border border-brand-border bg-brand-text/[.03] p-3">
                          <p className={`text-xs font-semibold ${day.dateLabel === 'Today' ? 'text-brand-accent' : 'text-brand-text-muted'}`}>
                            {day.dateLabel}
                          </p>
                          <ul className="mt-1.5 space-y-1">
                            {day.lessons.map(l => (
                              <li key={l.id}>
                                <Link
                                  to={paths.lesson(item.plan.id, l.id)}
                                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-sm text-brand-text transition hover:bg-brand-surface-light hover:text-brand-gold-text"
                                >
                                  <span className="truncate">{l.title}</span>
                                  <span className="flex-shrink-0 text-xs text-brand-text-muted">
                                    {item.plan.preferences?.minutes || 20} min →
                                  </span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
