import React from 'react';
import { ArrowRight, CalendarDays, CircleCheck, Clock3, Layers, Users } from 'lucide-react';
import type { ScormPackageSummary } from '../services/db';
import { isScormDone, matchesScormFilter } from '../lib/scormCourses';
import { Badge } from '@/src/components/ui/badge';

const shortDate = (time: number, now: number) => new Date(time).toLocaleDateString(undefined, {
  month: 'short', day: 'numeric', year: new Date(time).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric',
});

export const ScormCourseCard: React.FC<{
  pkg: ScormPackageSummary; now: number; onOpen: (pkg: ScormPackageSummary) => void;
}> = ({ pkg, now, onOpen }) => {
  const status = pkg.myStatus || 'not attempted';
  const done = isScormDone(pkg);
  const overdue = matchesScormFilter(pkg, 'overdue', now);
  const soon = matchesScormFilter(pkg, 'soon', now);
  const due = pkg.cohort?.dueAt;
  const saved = pkg.myLastSavedAt;
  const action = done ? 'Review' : status === 'not attempted' ? 'Launch' : 'Resume';
  const tone = done ? 'bg-brand-good/10 text-brand-good' : status === 'failed' ? 'bg-brand-bad/10 text-brand-bad'
    : status === 'not attempted' ? 'bg-brand-well text-brand-text-muted' : 'bg-primary/10 text-brand-gold-text';

  return (
    <button type="button" onClick={() => onOpen(pkg)}
      className="card group flex h-full w-full flex-col gap-3 p-4 text-left transition-colors hover:border-primary focus-visible:ring-2 focus-visible:ring-ring">
      <span className="flex w-full flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-medium text-brand-text-muted">
          <Layers aria-hidden="true" className="size-4 text-brand-gold-text" /> SCORM {pkg.version}
        </span>
        <Badge variant="secondary" className={`capitalize ${tone}`}>{done && <CircleCheck aria-hidden="true" />}{status}</Badge>
      </span>
      <span className="w-full flex-1">
        <span className="block font-semibold leading-snug [overflow-wrap:anywhere]">{pkg.title}</span>
        {pkg.cohort && (
          <span className="mt-2 flex items-start gap-1.5 text-xs text-brand-text-muted [overflow-wrap:anywhere]">
            <Users aria-hidden="true" className="size-4 shrink-0" />{pkg.cohort.name}
          </span>
        )}
      </span>
      <span className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-brand-text-muted">
        {due != null && Number.isFinite(new Date(due).getTime()) && (
          <span className={`flex items-center gap-1.5 font-medium ${overdue ? 'text-brand-bad' : soon ? 'text-brand-amber' : ''}`}>
            <CalendarDays aria-hidden="true" className="size-3.5" />
            <time dateTime={new Date(due).toISOString()} title={new Date(due).toLocaleString()}>
              {overdue ? `Overdue (${shortDate(due, now)})` : `Due ${shortDate(due, now)}`}
            </time>
          </span>
        )}
        {saved != null && Number.isFinite(new Date(saved).getTime()) && (
          <span className="flex items-center gap-1.5">
            <Clock3 aria-hidden="true" className="size-3.5" />
            <time dateTime={new Date(saved).toISOString()} title={new Date(saved).toLocaleString()}>
              Saved {shortDate(saved, now)}
            </time>
          </span>
        )}
      </span>
      <span className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-brand-border pt-3 text-sm">
        <span className="inline-flex items-center gap-1.5 font-semibold text-brand-gold-text group-hover:underline">
          {action} <ArrowRight aria-hidden="true" className="size-4" />
        </span>
        {pkg.myScore != null && <span className="text-xs text-brand-text-muted">Score <strong className="text-sm tabular-nums text-brand-text">{Math.round(pkg.myScore)}%</strong></span>}
      </span>
    </button>
  );
};
