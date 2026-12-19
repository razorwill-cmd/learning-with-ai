import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert, X } from 'lucide-react';
import * as db from '../services/db';
import { messageOf } from '../lib/attempt';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { entryName, entryTime, plural, planWeeks, reviewMinutes, studyCalendar } from '../lib/studyCalendar';
import { DatePicker } from './DatePicker';
import { Dropdown } from './Dropdown';
import { LoadingSpinner } from './LoadingSpinner';
import { PageHeader } from './Page';
import { StudyToday, TodayTime } from './StudyToday';
import { notify } from './Toast';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { Button } from '@/src/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';

const INTRO = 'Set your time once. See what to do today, and when you’ll finish.';
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const CHOICES = Array.from({ length: 17 }, (_, i) => i * 15); // Off, then up to 4 hours
const CALENDAR_DAYS = 28;
const WEEKS_SHOWN = 8;

const quizzes = (n: number) => `${n} ${n === 1 ? 'quiz' : 'quizzes'}`;
const hours = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
// For sums of estimates: to the quarter hour, and to the hour once there are many.
const roughly = (m: number) => (m < 60 ? `~${m} min` : `~${hours(m < 600 ? Math.round(m / 15) * 15 : Math.round(m / 60) * 60)}`);
// Days arrive as 2026-12-17, already the learner's own: shown as they are, in no time zone.
const dayName = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dateName = (iso: string, today: string) => dayName(iso, { month: 'short', day: 'numeric', ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });

const Section: React.FC<{ title: string; intro?: string; aside?: React.ReactNode; children: React.ReactNode }> = ({ title, intro, aside, children }) => (
  <section aria-label={title} className="card p-5">
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {intro && <p className="text-xs text-brand-text-muted">{intro}</p>}
      </div>
      {aside}
    </div>
    <div className="mt-4">{children}</div>
  </section>
);

export const StudyPlannerView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [plan, setPlan] = useState<db.StudyPlan | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<'days' | 'weeks'>('days');
  const [allWeeks, setAllWeeks] = useState(false);
  const [adding, setAdding] = useState('');

  // Only the newest answer counts: the time can be changed again before the last change has been saved.
  const seq = useRef(0);
  const run = useCallback(async (request: () => Promise<db.StudyPlan>, problem: string) => {
    const mine = ++seq.current;
    try {
      const next = await request();
      if (mine === seq.current) { setPlan(next); setError(''); }
      return true;
    } catch (e) {
      if (mine === seq.current) setError(messageOf(e, problem));
      return false;
    }
  }, []);
  useEffect(() => { run(db.getStudyPlan, 'Your study plan could not be loaded.'); }, [run]);

  if (!plan) {
    return (
      <div className="page">
        <PageHeader title="Study Planner" intro={INTRO} onBack={onBack} />
        {error ? <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert> : <LoadingSpinner />}
      </div>
    );
  }

  const { today, week, courses, available, days } = plan;
  const name = (id: string) => shortTitle(courses.find(c => c.id === id)?.title ?? '');
  const saveWeek = (next: number[]) => {
    const before = plan.week;
    setPlan({ ...plan, week: next });
    run(() => db.saveStudyTime(next), 'Your study time could not be saved.').then(ok => { if (!ok) setPlan(p => p && { ...p, week: before }); });
  };
  const saveCourse = (id: string, target: string) => run(() => db.saveStudyCourse(id, target), 'The course could not be saved.');
  const toAdd = available.some(a => a.id === adding) ? adding : available[0]?.id ?? '';

  const weekTotal = week.reduce((a, b) => a + b, 0);

  const exportCalendar = () => {
    const until = addDays(today, CALENDAR_DAYS);
    const url = URL.createObjectURL(new Blob([studyCalendar(days.filter(d => d.day < until), name, new Date())], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'study-plan.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Downloaded the next 4 weeks. Open the file to add them to your calendar.');
  };

  const weeks = planWeeks(days);

  return (
    <div className="page space-y-4">
      <PageHeader title="Study Planner" intro={INTRO} onBack={onBack}>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" className="px-3.5 py-2 text-xs"><Link to={paths.analytics}>Analytics</Link></Button>
          {courses.length > 0 && <Button variant="outline" className="px-3.5 py-2 text-xs" onClick={exportCalendar}>Add to calendar</Button>}
        </div>
      </PageHeader>
      {error && <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}

      <Section title={`Today, ${dayName(today, { weekday: 'long' })}`}
        aside={<TodayTime plan={plan} />}>
        <StudyToday plan={plan} />
      </Section>

      <Section title="My study time" intro={`Shared by all your courses. ${weekTotal ? `${hours(weekTotal)} a week` : 'Nothing set'}${plan.weekSaved ? '' : ', until you choose your own'}.`}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {WEEKDAYS.map((d, i) => (
            <div key={d}>
              <label htmlFor={`study-${d}`} className="mb-1 block text-xs font-medium text-brand-text-muted">{d}</label>
              <Dropdown id={`study-${d}`} className="w-full" value={week[i]} onChange={e => saveWeek(week.map((m, j) => (j === i ? Number(e.target.value) : m)))}>
                {CHOICES.map(m => <option key={m} value={m}>{m ? hours(m) : 'Off'}</option>)}
              </Dropdown>
            </div>
          ))}
        </div>
      </Section>

      <Section title="My courses" intro="Several courses take turns. One with a tight target goes first.">
        {courses.length > 0 && (
          <ul className="divide-y divide-brand-border">
            {courses.map(c => {
              const extra = c.moreTime ? c.moreTime.reduce((a, b) => a + b, 0) - weekTotal : 0;
              const left = [c.lessonsLeft && plural(c.lessonsLeft, 'lesson'), c.quizzesLeft && quizzes(c.quizzesLeft)].filter(Boolean).join(' and ');
              return (
                <li key={c.id} data-course={c.id} className="py-4 first:pt-0">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                    <div className="min-w-0 flex-1 basis-60">
                      <Link to={paths.plan(c.id)} className="text-sm font-medium hover:underline">{shortTitle(c.title)}</Link>
                      <p className="text-xs text-brand-text-muted">{left ? `${c.estimated ? 'About ' : ''}${left} left, ${roughly(c.minutesLeft)}` : 'Finished'}</p>
                      {left && <p className="mt-1 text-sm">{c.finish ? <>Finishes around <strong className="font-semibold">{dateName(c.finish, today)}</strong></> : weekTotal ? 'More than 3 years at this pace' : 'Set some study time to see when you’ll finish'}</p>}
                    </div>
                    <div className="flex items-end gap-2">
                      {left && (
                        <div>
                          <span id={`target-${c.id}-label`} className="mb-1 block text-xs text-brand-text-muted">Target date<span className="sr-only"> for {shortTitle(c.title)}</span></span>
                          <div className="flex gap-1">
                            <DatePicker id={`target-${c.id}`} small className="w-44" placeholder="None" min={addDays(today, 1)} value={c.target} onChange={v => { if (v) saveCourse(c.id, v); }} aria-labelledby={`target-${c.id}-label`} />
                            {c.target && <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label={`Clear the target for ${shortTitle(c.title)}`} onClick={() => saveCourse(c.id, '')}><X className="h-4 w-4" /></Button>}
                          </div>
                        </div>
                      )}
                      <Button variant="ghost" className="h-8 px-2 text-xs text-muted-foreground" aria-label={`Remove ${shortTitle(c.title)} from the plan`} onClick={() => run(() => db.dropStudyCourse(c.id), 'The course could not be removed.')}>Remove</Button>
                    </div>
                  </div>
                  {c.late > 0 && weekTotal > 0 && (
                    <div data-late className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-amber-500/10 px-3 py-2.5 text-sm">
                      <CircleAlert className="h-4 w-4 flex-shrink-0 text-brand-amber" aria-hidden="true" />
                      <p className="min-w-0 flex-1 basis-48">{c.finish ? `That’s ${plural(c.late, 'day')} after your target.` : 'That’s after your target.'}</p>
                      <div className="flex flex-wrap gap-2">
                        {c.moreTime && <Button variant="outline" className="px-3 py-1.5 text-xs" onClick={() => saveWeek(c.moreTime!)}>Study {hours(extra)} more a week</Button>}
                        {c.finish && <Button variant="outline" className="px-3 py-1.5 text-xs" onClick={() => saveCourse(c.id, c.finish!)}>Move target to {dateName(c.finish, today)}</Button>}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {available.length > 0 && (
          <div className={`flex flex-wrap items-end gap-2 ${courses.length ? 'border-t border-brand-border pt-4' : ''}`}>
            <div className="min-w-0 flex-1 basis-60 sm:max-w-md">
              <label htmlFor="planner-add" className="mb-1 block text-xs font-medium text-brand-text-muted">Add a course</label>
              <Dropdown id="planner-add" className="w-full" value={toAdd} onChange={e => setAdding(e.target.value)}>
                {available.map(a => <option key={a.id} value={a.id}>{shortTitle(a.title)}</option>)}
              </Dropdown>
            </div>
            <Button variant={courses.length ? 'outline' : 'default'} className="px-4 text-sm" onClick={() => saveCourse(toAdd, '')}>Add to plan</Button>
          </div>
        )}
        {!courses.length && !available.length && <p className="text-sm text-brand-text-muted">You have no unfinished courses.</p>}
      </Section>

      {courses.length > 0 && weekTotal > 0 && (
        <Section title="The plan" intro="It moves by itself when you finish early or miss a day." aside={
          <ToggleGroup type="single" value={view} onValueChange={v => { if (v) setView(v as 'days' | 'weeks'); }} variant="segmented" size="auto" aria-label="Show" className="inline-flex gap-0 rounded-full bg-brand-text/[.06] p-0.5 text-xs">
            <ToggleGroupItem value="days" className="rounded-full px-3.5 py-1 font-medium">Next 7 days</ToggleGroupItem>
            <ToggleGroupItem value="weeks" className="rounded-full px-3.5 py-1 font-medium">Whole plan</ToggleGroupItem>
          </ToggleGroup>}>
          {view === 'days' ? (
            <ol className="divide-y divide-brand-border">
              {Array.from({ length: 7 }, (_, i) => addDays(today, i + 1)).map((iso, i) => {
                const d = days.find(x => x.day === iso);
                const off = !week[(new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7];
                return (
                  <li key={iso} data-day={iso} className="grid gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[9rem_minmax(0,1fr)]">
                    <p className="text-sm font-medium">{i ? dayName(iso, { weekday: 'short', month: 'short', day: 'numeric' }) : 'Tomorrow'}</p>
                    {d && (d.entries.length > 0 || d.reviews > 0) ? (
                      <ul className="space-y-1 text-sm">
                        {d.reviews > 0 && <li className="flex justify-between gap-3"><span>Review {plural(d.reviews, 'question')}</span><span className="flex-shrink-0 text-xs tabular-nums text-brand-text-muted">~{reviewMinutes(d.reviews)} min</span></li>}
                        {d.entries.map((e, j) => (
                          <li key={j} className="flex justify-between gap-3">
                            <span className="min-w-0">{e.before > 0 && 'Carry on: '}{entryName(e)} <span className="text-xs text-brand-text-muted">· {name(e.planId)}</span></span>
                            <span className="flex-shrink-0 text-xs tabular-nums text-brand-text-muted">{entryTime(e)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="text-sm text-brand-text-muted">{off ? 'Off' : 'Free'}</p>}
                  </li>
                );
              })}
            </ol>
          ) : (
            <>
              <ol className="divide-y divide-brand-border">
                {(allWeeks ? weeks : weeks.slice(0, WEEKS_SHOWN)).map(w => (
                  <li key={w.from} data-week={w.from} className="grid gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[9rem_minmax(0,1fr)]">
                    <div>
                      <p className="text-sm font-medium">{w.from <= today ? 'This week' : `Week of ${dateName(w.from, today)}`}</p>
                      <p className="text-xs tabular-nums text-brand-text-muted">{roughly(w.minutes)}</p>
                    </div>
                    <ul className="space-y-1 text-sm">
                      {w.courses.map(c => (
                        <li key={c.planId}>
                          {name(c.planId)}: {[c.lessons && plural(c.lessons, 'lesson'), c.quizzes && quizzes(c.quizzes)].filter(Boolean).join(' and ') || 'part of a lesson'}
                          <span className="block text-xs text-brand-text-muted">{c.modules.join(' · ')}</span>
                        </li>
                      ))}
                      {!w.courses.length && <li>Reviews</li>}
                    </ul>
                  </li>
                ))}
              </ol>
              {weeks.length > WEEKS_SHOWN && <Button variant="outline" className="mt-3 px-3 py-1.5 text-xs" aria-expanded={allWeeks} onClick={() => setAllWeeks(v => !v)}>{allWeeks ? 'Show fewer' : `Show all ${weeks.length} weeks`}</Button>}
              {courses.some(c => c.estimated) && <p className="mt-3 text-xs text-brand-text-muted">Modules that aren’t written yet are counted from the length of the ones that are, so later weeks may move.</p>}
            </>
          )}
        </Section>
      )}
    </div>
  );
};
