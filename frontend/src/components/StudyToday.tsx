import React from 'react';
import { Link } from 'react-router-dom';
import { CheckIcon } from 'lucide-react';
import type { StudyEntry, StudyPlan } from '../services/db';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { entryName, entryTime, plural, reviewMinutes } from '../lib/studyCalendar';
import { Button } from '@/src/components/ui/button';

// What to do today, on the Study Planner and on Home.

const entryPath = (e: StudyEntry) => (e.estimated ? paths.plan(e.planId) : e.kind === 'quiz' ? paths.quiz(e.planId, e.moduleId) : paths.lesson(e.planId, e.id!));

const TodayRow: React.FC<{ done?: boolean; title: string; note: string; children?: React.ReactNode }> = ({ done, title, note, children }) => (
  <li data-done={done ? 'true' : 'false'} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
    <span aria-hidden="true" className={`grid h-5 w-5 flex-shrink-0 place-items-center rounded-full border ${done ? 'border-transparent bg-brand-accent text-brand-ink' : 'border-brand-text-muted/60'}`}>
      {done && <CheckIcon className="h-3.5 w-3.5" />}
    </span>
    <div className="min-w-0 flex-1 basis-48">
      <p className={`text-sm font-medium ${done ? 'text-brand-text-muted' : ''}`}>{done && <span className="sr-only">Done: </span>}{title}</p>
      <p className="text-xs text-brand-text-muted">{note}</p>
    </div>
    {children}
  </li>
);

export const TodayTime: React.FC<{ plan: StudyPlan }> = ({ plan }) => {
  const { minutes } = plan.days[0];
  return minutes > 0 || plan.spent > 0
    ? <span className="text-sm tabular-nums text-brand-text-muted">{minutes ? `${plan.spent} of ${minutes} min done` : `${plan.spent} min done`}</span>
    : null;
};

export const StudyToday: React.FC<{ plan: StudyPlan }> = ({ plan }) => {
  const { courses, available, done, days } = plan;
  const name = (id: string) => shortTitle(courses.find(c => c.id === id)?.title ?? '');
  const now = days[0];
  const later = days.slice(1).find(d => d.entries.length)?.entries[0];
  const onNow = now.entries.length > 0 || now.reviews > 0;
  const didToday = done.length > 0 || plan.reviewedToday > 0;
  const weekTotal = plan.week.reduce((a, b) => a + b, 0);
  const startFirst = now.reviews > 0 && plan.reviewsReady > 0 ? 'reviews' : 'entry'; // one main button
  return (
    <>
      {(didToday || onNow) && (
        <ul className="divide-y divide-brand-border">
          {plan.reviewedToday > 0 && <TodayRow done title={`Reviewed ${plural(plan.reviewedToday, 'question')}`} note={`~${reviewMinutes(plan.reviewedToday)} min`} />}
          {done.map((d, i) => <TodayRow key={i} done title={d.kind === 'quiz' ? `Quiz: ${d.title}` : d.title} note={`${shortTitle(d.planTitle)} · ~${d.minutes} min`} />)}
          {now.reviews > 0 && (
            <TodayRow title={`Review ${plural(now.reviews, 'question')}`} note={`~${reviewMinutes(now.reviews)} min${plan.reviewsReady >= now.reviews ? '' : plan.reviewsReady ? ` · ${plan.reviewsReady} ready now, the rest later today` : ' · ready later today'}`}>
              {plan.reviewsReady > 0 && <Button asChild className="px-4 py-2 text-sm"><Link to={paths.review} aria-label="Start reviews">Start</Link></Button>}
            </TodayRow>
          )}
          {now.entries.map((e, i) => (
            <TodayRow key={`${e.planId}:${i}`} title={entryName(e)} note={`${name(e.planId)} · ${entryTime(e)}`}>
              {e.first && <Button asChild variant={startFirst === 'entry' && i === 0 ? 'default' : 'outline'} className="px-4 py-2 text-sm"><Link to={entryPath(e)} aria-label={`Start ${entryName(e)}`}>Start</Link></Button>}
            </TodayRow>
          ))}
        </ul>
      )}
      {!onNow && (
        <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-3 ${didToday ? 'mt-4 border-t border-brand-border pt-4' : ''}`}>
          <div className="min-w-0 flex-1 basis-60">
            <p className="font-medium">{didToday ? 'Done for today' : !courses.length ? 'Nothing planned yet' : !weekTotal ? 'No study time set' : !now.minutes ? 'A day off' : 'Nothing to do today'}</p>
            <p className="text-sm text-brand-text-muted">
              {!courses.length ? (available.length ? 'Add a course below to fill your days.' : 'Start a course, then plan it here.')
                : !weekTotal ? 'Choose some minutes below to make a plan.'
                  : later ? `Next, when you’re ready: ${entryName(later)}` : 'Every planned course is finished.'}
            </p>
          </div>
          {later && weekTotal > 0 && later.first && <Button asChild variant="outline" className="px-4 py-2 text-sm"><Link to={entryPath(later)}>Go ahead</Link></Button>}
          {!courses.length && !available.length && <Button asChild className="px-4 py-2 text-sm"><Link to={paths.start()}>Start a course</Link></Button>}
        </div>
      )}
    </>
  );
};
