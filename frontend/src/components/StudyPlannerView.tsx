import React, { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Dropdown } from './Dropdown';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { LearningPlan, Lesson } from '../types';
import { paths } from '../lib/paths';
import { lessonsOf, shortTitle } from '../lib/progress';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';
import { Slider } from '@/src/components/ui/slider';
import { DatePicker } from './DatePicker';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/src/components/ui/empty';
import { CalendarDays, CalendarClock } from 'lucide-react';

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
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const daysBetween = (targetIso: string) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const [y, m, day] = targetIso.split('-').map(Number);
  if (!y || !m || !day) return 0;
  const target = new Date(y, m - 1, day).getTime();
  return Math.max(0, Math.round((target - today) / 86_400_000));
};

const formatIcsDate = (d: Date) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

const escapeIcs = (text: string) =>
  text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

export const StudyPlannerView: React.FC<StudyPlannerViewProps> = ({ plans, onBack }) => {
  const [schedules, setSchedules] = useState<db.StudySchedule[] | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(() => plans[0]?.id || '');
  const [targetDate, setTargetDate] = useState<string>(() => addDaysIso(21));
  const [minutesPerDay, setMinutesPerDay] = useState<number>(30);
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewMode] = useState<'courses' | 'agenda'>('courses');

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

  // Live preview for the course currently selected in the left Goal Builder
  const formPreview = useMemo(() => {
    const plan = plans.find(p => p.id === selectedPlanId);
    if (!plan) return null;
    const all = lessonsOf(plan);
    const remaining = all.filter(l => !l.completed).length;
    const lessonMins = plan.preferences?.minutes || 20;
    const daysLeft = Math.max(1, daysBetween(targetDate));
    const totalMins = remaining * lessonMins;
    const avgMins = remaining ? Math.max(1, Math.round(totalMins / daysLeft)) : 0;
    const perDay = remaining ? Math.max(1, Math.ceil(remaining / daysLeft)) : 0;
    const perWeek = remaining ? Math.max(1, Math.round((remaining / daysLeft) * 7)) : 0;
    const pace: 'done' | 'comfortable' | 'stretch' =
      remaining === 0 ? 'done' : avgMins <= minutesPerDay * 1.15 ? 'comfortable' : 'stretch';
    const recommendedDays = remaining ? Math.max(1, Math.ceil(totalMins / Math.max(10, minutesPerDay))) : 1;
    const recommendedDate = addDaysIso(recommendedDays);
    return { remaining, total: all.length, lessonMins, daysLeft, perDay, perWeek, avgMins, pace, recommendedDate, recommendedDays };
  }, [plans, selectedPlanId, targetDate, minutesPerDay]);

  // Compute live auto-rebalancing plan for every scheduled course
  const computed = useMemo(() => {
    return (schedules || [])
      .map(s => {
        const plan = plans.find(p => p.id === s.planId);
        if (!plan) return null;
        const all = lessonsOf(plan);
        const remaining = all.filter(l => !l.completed);
        const completedCount = all.length - remaining.length;
        const pct = all.length ? Math.round((completedCount / all.length) * 100) : 0;
        const rawDays = daysBetween(s.targetDate);
        const daysLeft = Math.max(1, rawDays);
        const perDay = remaining.length ? Math.max(1, Math.ceil(remaining.length / daysLeft)) : 0;
        const lessonMins = plan.preferences?.minutes || 20;
        const avgMinsPerDay = remaining.length ? Math.max(1, Math.round((remaining.length * lessonMins) / daysLeft)) : 0;
        const estMinutesToday = remaining.slice(0, perDay).length * lessonMins;
        const pace: 'done' | 'comfortable' | 'stretch' | 'overdue' =
          remaining.length === 0
            ? 'done'
            : rawDays === 0
              ? 'overdue'
              : avgMinsPerDay <= s.minutesPerDay * 1.15
                ? 'comfortable'
                : 'stretch';

        // Build next 7-day rolling buckets (evenly spaced across daysLeft, starting Today)
        const days: { offset: number; dateIso: string; dateLabel: string; lessons: Lesson[]; mins: number }[] = [];
        for (let d = 0; d < 7; d++) {
          const startIdx = Math.min(remaining.length, Math.ceil((d * remaining.length) / daysLeft));
          const endIdx = Math.min(remaining.length, Math.ceil(((d + 1) * remaining.length) / daysLeft));
          if (startIdx >= remaining.length) break;
          const slice = remaining.slice(startIdx, endIdx);
          if (slice.length === 0) continue;
          const dt = new Date();
          dt.setDate(dt.getDate() + d);
          const lbl =
            d === 0
              ? 'Today'
              : d === 1
                ? 'Tomorrow'
                : dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
          days.push({
            offset: d,
            dateIso: addDaysIso(d),
            dateLabel: lbl,
            lessons: slice,
            mins: slice.length * lessonMins,
          });
        }

        return {
          schedule: s,
          plan,
          remaining,
          completedCount,
          total: all.length,
          pct,
          rawDays,
          daysLeft,
          perDay,
          lessonMins,
          estMinutesToday,
          pace,
          days,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [schedules, plans]);

  // Unified 7-day agenda across all scheduled courses
  const unifiedAgenda = useMemo(() => {
    const buckets: {
      offset: number;
      dateLabel: string;
      totalMins: number;
      entries: { plan: LearningPlan; lesson: Lesson; mins: number }[];
    }[] = [];

    for (let d = 0; d < 7; d++) {
      const dt = new Date();
      dt.setDate(dt.getDate() + d);
      const lbl =
        d === 0
          ? 'Today'
          : d === 1
            ? 'Tomorrow'
            : dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

      const entries: { plan: LearningPlan; lesson: Lesson; mins: number }[] = [];
      for (const item of computed) {
        const day = item.days.find(x => x.offset === d);
        if (day) {
          for (const l of day.lessons) {
            entries.push({ plan: item.plan, lesson: l, mins: item.lessonMins });
          }
        }
      }
      if (entries.length > 0) {
        buckets.push({
          offset: d,
          dateLabel: lbl,
          totalMins: entries.reduce((sum, e) => sum + e.mins, 0),
          entries,
        });
      }
    }
    return buckets;
  }, [computed]);

  // KPI metrics
  const kpis = useMemo(() => {
    const todayBucket = unifiedAgenda.find(b => b.offset === 0);
    const todayLessons = todayBucket?.entries.length || 0;
    const todayMins = todayBucket?.totalMins || 0;
    const totalRemaining = computed.reduce((s, c) => s + c.remaining.length, 0);
    const totalLessons = computed.reduce((s, c) => s + c.total, 0);
    const completedAll = totalLessons - totalRemaining;
    const overallPct = totalLessons ? Math.round((completedAll / totalLessons) * 100) : 0;
    const onTrackCount = computed.filter(c => c.pace === 'comfortable' || c.pace === 'done').length;
    const activeUpcoming = computed
      .filter(c => c.remaining.length > 0)
      .sort((a, b) => a.schedule.targetDate.localeCompare(b.schedule.targetDate));
    const nextDeadline = activeUpcoming[0] || null;
    return {
      todayLessons,
      todayMins,
      todayFirst: todayBucket?.entries[0] || null,
      totalRemaining,
      totalLessons,
      overallPct,
      onTrackCount,
      nextDeadline,
    };
  }, [computed, unifiedAgenda]);

  // Export next 14 days of study sessions as an .ics calendar file
  const handleExportIcs = () => {
    if (computed.length === 0) return;
    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Learning With AI//Study Planner//EN',
      'CALSCALE:GREGORIAN',
    ];
    const stamp = `${formatIcsDate(new Date())}T090000Z`;

    for (const item of computed) {
      let cursor = 0;
      for (let d = 0; d < 14 && cursor < item.remaining.length; d++) {
        const slice = item.remaining.slice(cursor, cursor + item.perDay);
        cursor += item.perDay;
        if (slice.length === 0) continue;
        const dt = new Date();
        dt.setDate(dt.getDate() + d);
        const dtEnd = new Date(dt);
        dtEnd.setDate(dtEnd.getDate() + 1);
        const summary = `Study: ${shortTitle(item.plan.title)} (${slice.length} ${slice.length === 1 ? 'lesson' : 'lessons'})`;
        const desc = slice.map((l, idx) => `${idx + 1}. ${l.title}`).join('\n');
        lines.push(
          'BEGIN:VEVENT',
          `UID:lwa-${item.plan.id}-${formatIcsDate(dt)}@learning-with-ai`,
          `DTSTAMP:${stamp}`,
          `DTSTART;VALUE=DATE:${formatIcsDate(dt)}`,
          `DTEND;VALUE=DATE:${formatIcsDate(dtEnd)}`,
          `SUMMARY:${escapeIcs(summary)}`,
          `DESCRIPTION:${escapeIcs(desc)}`,
          'END:VEVENT',
        );
      }
    }
    lines.push('END:VCALENDAR');

    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'study-planner.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Exported 14-day study schedule (.ics).');
  };

  return (
    <div className="page space-y-6">
      <PageHeader
        title="AI Study Planner"
        intro="Set a target finish date for any course — your daily roadmap automatically rebalances as you complete lessons."
        onBack={onBack}
      >
        <div className="flex flex-wrap items-center gap-2">
          {computed.length > 0 && (
            <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={handleExportIcs}>
              Export .ics
            </Button>
          )}
          <Button asChild variant="outline" className="px-3 py-1.5 text-xs"><Link to={paths.analytics}>
            Analytics →
          </Link></Button>
        </div>
      </PageHeader>

      {schedules === null ? (
        <LoadingSpinner />
      ) : plans.length === 0 ? (
        <Empty className="card">
          <EmptyHeader>
            <EmptyMedia variant="icon"><CalendarDays /></EmptyMedia>
            <EmptyTitle role="heading" aria-level={2}>No courses to schedule yet</EmptyTitle>
            <EmptyDescription>Create your first course to build an auto-rebalancing daily study plan.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent><Button asChild className="inline-flex"><Link to={paths.start()}>
            Set up a course
          </Link></Button></EmptyContent>
        </Empty>
      ) : (
        <>
          {/* 4-Stat KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="card p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Today&apos;s queue</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {kpis.todayLessons} {kpis.todayLessons === 1 ? 'lesson' : 'lessons'}
              </p>
              <p className="mt-0.5 text-xs text-brand-text-muted">
                {kpis.todayMins > 0 ? `~${kpis.todayMins} min estimated` : 'All caught up today'}
              </p>
            </div>
            <div className="card p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Active schedules</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{computed.length}</p>
              <p className="mt-0.5 text-xs text-brand-text-muted">
                {computed.length > 0 ? `${kpis.onTrackCount} of ${computed.length} on track` : `of ${plans.length} courses`}
              </p>
            </div>
            <div className="card p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Lessons remaining</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{kpis.totalRemaining}</p>
              <p className="mt-0.5 text-xs text-brand-text-muted">
                {kpis.totalLessons > 0 ? `${kpis.overallPct}% complete overall` : 'Add a schedule to track'}
              </p>
            </div>
            <div className="card p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Next deadline</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {kpis.nextDeadline ? `${kpis.nextDeadline.rawDays}d` : '—'}
              </p>
              <p className="mt-0.5 truncate text-xs text-brand-text-muted">
                {kpis.nextDeadline ? `${shortTitle(kpis.nextDeadline.plan.title)}` : 'No active target'}
              </p>
            </div>
          </div>

          {/* Today's Focus Banner */}
          {kpis.todayFirst && (
            <section className="card overflow-hidden border-brand-gold/35 bg-gradient-to-br from-brand-surface-light/80 via-brand-surface to-brand-surface p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="bg-brand-gold/15 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-brand-gold-text">
                      Today&apos;s focus
                    </Badge>
                    <span className="text-xs text-brand-text-muted">
                      {kpis.todayLessons} {kpis.todayLessons === 1 ? 'lesson' : 'lessons'} · ~{kpis.todayMins} min across{' '}
                      {computed.filter(c => c.days.some(d => d.offset === 0)).length}{' '}
                      {computed.filter(c => c.days.some(d => d.offset === 0)).length === 1 ? 'course' : 'courses'}
                    </span>
                  </div>
                  <h2 className="mt-2 truncate text-lg font-semibold">{kpis.todayFirst.lesson.title}</h2>
                  <p className="mt-0.5 text-xs text-brand-text-muted">
                    Up next in <strong>{shortTitle(kpis.todayFirst.plan.title)}</strong> · ~{kpis.todayFirst.mins} min
                  </p>
                </div>
                <Button asChild className="flex-shrink-0 px-5 py-2.5 text-sm"><Link
                  to={paths.lesson(kpis.todayFirst.plan.id, kpis.todayFirst.lesson.id)}
                >
                  Start today&apos;s lesson →
                </Link></Button>
              </div>
            </section>
          )}

          <div className="grid items-start gap-5 lg:grid-cols-[350px_minmax(0,1fr)]">
            {/* Left: Goal Builder with Live Pace Preview */}
            <form onSubmit={handleSave} className="card space-y-4 p-5 lg:sticky lg:top-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">
                  Goal builder
                </p>
                <h2 className="mt-0.5 text-base font-semibold">Set a target finish date</h2>
                <p className="mt-0.5 text-xs text-brand-text-muted">
                  Pick a course and deadline — pace updates live before you save.
                </p>
              </div>

              <div>
                <label htmlFor="planner-course" className="mb-1 block text-xs font-medium text-brand-text-muted">
                  Course
                </label>
                <Dropdown
                  id="planner-course"
                  value={selectedPlanId}
                  onChange={e => setSelectedPlanId(e.target.value)}
                  className="field-sm w-full"
                >
                  {plans.map(p => (
                    <option key={p.id} value={p.id}>
                      {shortTitle(p.title)} {scheduleMap.has(p.id) ? '✓' : ''}
                    </option>
                  ))}
                </Dropdown>
              </div>

              <div>
                <label id="planner-date-label" htmlFor="planner-date" className="mb-1 block text-xs font-medium text-brand-text-muted">
                  Target finish date
                </label>
                <DatePicker id="planner-date" small required min={addDaysIso(1)} value={targetDate} onChange={setTargetDate} aria-labelledby="planner-date-label" />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {PRESETS.map(pr => {
                    const presetIso = addDaysIso(pr.days);
                    const isSelected = targetDate === presetIso;
                    return (
                      <button
                        key={pr.days}
                        type="button"
                        onClick={() => setTargetDate(presetIso)}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                          isSelected
                            ? 'border-brand-gold bg-brand-gold/15 text-brand-gold-text'
                            : 'border-brand-border bg-brand-text/[.03] text-brand-text-muted hover:border-brand-accent/60 hover:text-brand-text'
                        }`}
                      >
                        {pr.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label id="planner-mins-label" htmlFor="planner-mins" className="font-medium text-brand-text-muted">
                    Daily time budget
                  </label>
                  <span className="font-semibold tabular-nums text-brand-text">{minutesPerDay} min/day</span>
                </div>
                <Slider min={15} max={120} step={15} value={[minutesPerDay]} onValueChange={([v]) => setMinutesPerDay(v)} id="planner-mins" aria-labelledby="planner-mins-label" className="w-full" />
                <div className="mt-1 flex justify-between text-[10px] tabular-nums text-brand-text-muted">
                  <span>15m</span>
                  <span>45m</span>
                  <span>75m</span>
                  <span>120m</span>
                </div>
              </div>

              {/* Live Pace Feasibility Preview */}
              {formPreview && (
                <div className="rounded-xl border border-brand-border bg-brand-text/[.03] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-brand-text-muted">Live pace preview</span>
                    <Badge variant="secondary"
                      className={`text-[10px] font-semibold ${ formPreview.pace === 'done' ? 'bg-emerald-500/15 text-emerald-400' : formPreview.pace === 'comfortable' ? 'bg-sky-500/15 text-sky-400' : 'bg-amber-500/15 text-amber-400' }`}
                    >
                      {formPreview.pace === 'done'
                        ? 'Completed'
                        : formPreview.pace === 'comfortable'
                          ? 'Comfortable pace'
                          : 'Tight for budget'}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-brand-text">
                    <strong>{formPreview.remaining}</strong> of {formPreview.total} lessons left →{' '}
                    <strong>
                      {formPreview.remaining >= formPreview.daysLeft
                        ? `~${formPreview.perDay} ${formPreview.perDay === 1 ? 'lesson' : 'lessons'}/day`
                        : `~${formPreview.perWeek} ${formPreview.perWeek === 1 ? 'lesson' : 'lessons'}/wk`}
                    </strong>{' '}
                    (~{formPreview.avgMins} min/day)
                  </p>
                  {formPreview.pace === 'stretch' && formPreview.recommendedDays > formPreview.daysLeft && (
                    <button
                      type="button"
                      onClick={() => setTargetDate(formPreview.recommendedDate)}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-gold-text hover:underline"
                    >
                      Match my {minutesPerDay}m budget → {formPreview.recommendedDate} ({formPreview.recommendedDays}d)
                    </button>
                  )}
                </div>
              )}

              <Button className="w-full py-2.5 text-sm" type="submit" disabled={saving}>
                {saving
                  ? 'Saving…'
                  : scheduleMap.has(selectedPlanId)
                    ? 'Update schedule'
                    : 'Create daily schedule'}
              </Button>
            </form>

            {/* Right: Active Auto-Rebalancing Schedules */}
            <div className="space-y-4">
              {computed.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <ToggleGroup type="single" value={viewMode} variant="segmented" size="auto" className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-xs gap-0">
                    <ToggleGroupItem value="courses"
                     
                     
                      onClick={() => setViewMode('courses')}
                      className="rounded-full px-3.5 py-1 font-medium"
                    >
                      By course ({computed.length})
                    </ToggleGroupItem>
                    <ToggleGroupItem value="agenda"
                     
                     
                      onClick={() => setViewMode('agenda')}
                      className="rounded-full px-3.5 py-1 font-medium"
                    >
                      7-day agenda ({unifiedAgenda.length})
                    </ToggleGroupItem>
                  </ToggleGroup>
                  <span className="text-xs text-brand-text-muted">
                    Auto-rebalances whenever you finish a lesson
                  </span>
                </div>
              )}

              {computed.length === 0 ? (
                <Empty className="card">
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><CalendarClock /></EmptyMedia>
                    <EmptyTitle>No study schedules yet</EmptyTitle>
                    <EmptyDescription>Pick a course on the left, set a finish date and daily time budget, and your 7-day rolling roadmap will appear here.</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : viewMode === 'agenda' ? (
                unifiedAgenda.length === 0 ? (
                  <div className="card p-8 text-center">
                    <p className="font-semibold">All scheduled courses are complete!</p>
                    <p className="mt-1 text-sm text-brand-text-muted">
                      Great work — add another course on the left to keep your streak going.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {unifiedAgenda.map(day => (
                      <section
                        key={day.dateLabel}
                        className={`card p-4 ${day.offset === 0 ? 'border-brand-gold/45' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <h3
                              className={`text-sm font-semibold ${
                                day.offset === 0 ? 'text-brand-gold-text' : 'text-brand-text'
                              }`}
                            >
                              {day.dateLabel}
                            </h3>
                            <Badge variant="secondary" className="bg-brand-text/[.06] text-[11px] tabular-nums text-brand-text-muted">
                              {day.entries.length} {day.entries.length === 1 ? 'lesson' : 'lessons'}
                            </Badge>
                          </div>
                          <span className="text-xs font-medium tabular-nums text-brand-text-muted">
                            ~{day.totalMins} min total
                          </span>
                        </div>
                        <ul className="mt-3 space-y-1.5">
                          {day.entries.map(({ plan, lesson, mins }) => (
                            <li key={`${plan.id}-${lesson.id}`}>
                              <Link
                                to={paths.lesson(plan.id, lesson.id)}
                                className="flex items-center justify-between gap-3 rounded-xl border border-brand-border/60 bg-brand-text/[.02] px-3 py-2 text-sm transition hover:border-brand-gold/50 hover:bg-brand-surface-light"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-brand-text">{lesson.title}</p>
                                  <p className="truncate text-[11px] text-brand-text-muted">
                                    {shortTitle(plan.title)}
                                  </p>
                                </div>
                                <span className="flex-shrink-0 text-xs font-medium tabular-nums text-brand-gold-text">
                                  ~{mins} min →
                                </span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                )
              ) : (
                computed.map(item => (
                  <section key={item.plan.id} className="card p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold">{shortTitle(item.plan.title)}</h2>
                          <Badge variant="secondary"
                            className={`text-[11px] font-semibold ${ item.pace === 'done' ? 'bg-emerald-500/15 text-emerald-400' : item.pace === 'comfortable' ? 'bg-sky-500/15 text-sky-400' : item.pace === 'stretch' ? 'bg-amber-500/15 text-amber-400' : 'bg-red-500/15 text-red-400' }`}
                          >
                            {item.pace === 'done'
                              ? 'Completed'
                              : item.pace === 'comfortable'
                                ? 'On track'
                                : item.pace === 'stretch'
                                  ? 'Tight pace'
                                  : 'Target date reached'}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-brand-text-muted">
                          Target: <strong>{item.schedule.targetDate}</strong> ({item.rawDays}d left) ·{' '}
                          {item.remaining.length} of {item.total} lessons left · ~{item.perDay}{' '}
                          {item.perDay === 1 ? 'lesson' : 'lessons'}/day ({item.schedule.minutesPerDay}m budget)
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedPlanId(item.plan.id)}
                          className="text-xs font-medium text-brand-gold-text hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemove(item.plan.id)}
                          className="text-xs text-brand-text-muted hover:text-brand-bad"
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    {/* Course completion progress bar */}
                    <div className="mt-3 flex items-center gap-2.5 text-[11px] text-brand-text-muted">
                      <Progress value={item.pct} className="h-1.5 flex-1" />
                      <span className="tabular-nums font-medium">
                        {item.completedCount}/{item.total} ({item.pct}%)
                      </span>
                    </div>

                    {item.days.length > 0 && (
                      <div className="mt-4 space-y-2.5">
                        {item.days.map(day => (
                          <div
                            key={day.dateLabel}
                            className={`rounded-xl border p-3 ${
                              day.offset === 0
                                ? 'border-brand-gold/40 bg-brand-gold/[.04]'
                                : 'border-brand-border bg-brand-text/[.03]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p
                                className={`text-xs font-semibold ${
                                  day.offset === 0 ? 'text-brand-gold-text' : 'text-brand-text-muted'
                                }`}
                              >
                                {day.dateLabel}
                              </p>
                              <span className="text-[11px] tabular-nums text-brand-text-muted">
                                ~{day.mins} min
                              </span>
                            </div>
                            <ul className="mt-1.5 space-y-1">
                              {day.lessons.map(l => (
                                <li key={l.id}>
                                  <Link
                                    to={paths.lesson(item.plan.id, l.id)}
                                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-sm text-brand-text transition hover:bg-brand-surface-light hover:text-brand-gold-text"
                                  >
                                    <span className="truncate">{l.title}</span>
                                    <span className="flex-shrink-0 text-xs tabular-nums text-brand-text-muted">
                                      {item.lessonMins} min →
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
        </>
      )}
    </div>
  );
};
