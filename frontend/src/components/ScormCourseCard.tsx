import React from 'react';
import type { ScormPackageSummary } from '../services/db';
import { Button } from '@/src/components/ui/button';
import { Badge } from '@/src/components/ui/badge';

// One SCORM course: its title, version, your status and score, and the class that assigned it with its due date.
// Opens the course when chosen.
export const ScormCourseCard: React.FC<{ pkg: ScormPackageSummary; onOpen: (pkg: ScormPackageSummary) => void }> = ({ pkg, onOpen }) => {
  const st = pkg.myStatus || 'not attempted';
  const isDone = st === 'passed' || st === 'completed';
  const isFail = st === 'failed';
  return (
    <button
      type="button"
      onClick={() => onOpen(pkg)}
      className="card flex h-full w-full items-center justify-between gap-3 p-4 text-left transition hover:bg-brand-surface-light"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="line-clamp-2 font-medium leading-snug text-brand-text">{pkg.title}</span>
        </span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-brand-text-muted">
          <span className="rounded bg-brand-well px-1.5 py-0.5 font-mono text-[10px]">
            SCORM {pkg.version}
          </span>
          <Badge variant="secondary"
            className={`text-[11px] font-medium capitalize ${ isDone ? 'bg-brand-good/15 text-brand-good' : isFail ? 'bg-brand-bad/15 text-brand-bad' : 'bg-brand-well text-brand-text-muted' }`}
          >
            {st}
          </Badge>
          {pkg.myScore !== null && (
            <span className="font-semibold text-brand-text">{Math.round(pkg.myScore)}%</span>
          )}
        </span>
        {pkg.cohort && (() => {
          const overdue = Boolean(!isDone && pkg.cohort.dueAt && Date.now() > pkg.cohort.dueAt);
          const dueShort = pkg.cohort.dueAt
            ? new Date(pkg.cohort.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
            : null;
          return (
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
              <Badge variant="outline" className="border-brand-gold/40 bg-brand-gold/10 font-semibold text-brand-gold-text">
                Cohort: {pkg.cohort.name}
              </Badge>
              {dueShort && (
                <Badge variant="secondary"
                  className={`font-medium ${ overdue ? 'bg-brand-bad/15 text-brand-bad' : isDone ? 'bg-brand-good/15 text-brand-good' : 'bg-brand-well text-brand-text-muted' }`}
                >
                  {overdue ? `Overdue (${dueShort})` : `Due ${dueShort}`}
                </Badge>
              )}
            </span>
          );
        })()}
      </span>
      <Button asChild variant="outline" className="flex-shrink-0 px-3 py-1.5 text-xs"><span>
        {st === 'not attempted' ? '▶ Launch' : isDone ? '▶ Review' : '▶ Resume'}
      </span></Button>
    </button>
  );
};
