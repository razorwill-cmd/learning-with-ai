import React, { useEffect, useMemo, useState } from 'react';
import { AlarmClock, CalendarDays, ClipboardList, Package, Search, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { AppUser } from '../types';
import type { ScormPackageSummary } from '../services/db';
import { paths } from '../lib/paths';
import {
  filterScormCourses, isScormDone, orderScormCourses, scormDueSoon, scormFilters, scormSorts, scormToDo,
  type ScormFilter, type ScormSort,
} from '../lib/scormCourses';
import { notifyScormChanged, useScormCourses } from '../hooks/useScormCourses';
import { PageHeader } from './Page';
import { ScormCourseCard } from './ScormCourseCard';
import { ScormPlayerModal } from './ScormPlayerModal';
import { Button } from '@/src/components/ui/button';
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/src/components/ui/empty';
import { Input } from '@/src/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select';

const CourseOverview = ({ courses, now, filter, onFilter }: {
  courses: ScormPackageSummary[]; now: number; filter: ScormFilter; onFilter: (next: ScormFilter) => void;
}) => {
  const done = courses.filter(isScormDone).length;
  const percent = Math.round(done * 100 / courses.length);
  const due = scormDueSoon(courses, now);
  const shortcuts = [
    { id: 'assigned', count: scormToDo(courses), icon: ClipboardList, color: 'text-brand-gold-text' },
    { id: 'soon', count: due.count, icon: CalendarDays, color: 'text-brand-amber' },
    { id: 'overdue', count: due.overdue, icon: AlarmClock, color: 'text-brand-bad' },
  ] as const;
  const toggle = (id: ScormFilter) => onFilter(filter === id ? 'all' : id);

  return (
    <section aria-label="Course progress" className="card grid grid-cols-3 gap-1 bg-gradient-to-r from-primary/10 to-transparent p-2 sm:gap-2 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
      <button type="button" aria-pressed={filter === 'done'} onClick={() => toggle('done')}
        className="col-span-3 flex items-center gap-3 rounded-lg p-3 text-left hover:bg-primary/5 aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-primary md:col-span-1">
        <span className="relative grid size-16 shrink-0 place-items-center text-sm font-semibold tabular-nums">
          <svg aria-hidden="true" viewBox="0 0 40 40" className="absolute inset-0 -rotate-90 fill-none stroke-[3]">
            <circle cx="20" cy="20" r="17" className="stroke-primary/15" />
            <circle cx="20" cy="20" r="17" className="stroke-primary" pathLength="100" strokeDasharray={`${done * 100 / courses.length} 100`} />
          </svg>
          {percent}%
        </span>
        <span className="flex flex-col">
          <span className="text-lg font-semibold tabular-nums">{done} of {courses.length}</span>
          <span className="text-xs text-brand-text-muted">Completed</span>
        </span>
      </button>
      {shortcuts.map(({ id, count, icon: Icon, color }) => (
        <button key={id} type="button" aria-pressed={filter === id} onClick={() => toggle(id)}
          className="flex flex-col items-center justify-center gap-1 rounded-lg px-1 py-3 hover:bg-primary/5 aria-pressed:bg-primary/5 aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-primary">
          <span className="flex items-center gap-2 text-xl font-semibold tabular-nums">
            <Icon aria-hidden="true" className={`size-4 ${count ? color : 'text-brand-text-muted'}`} />{count}
          </span>
          <span className="text-xs text-brand-text-muted">{scormFilters[id]}</span>
        </button>
      ))}
    </section>
  );
};

export const ScormCoursesView: React.FC<{ user: AppUser; onBack?: () => void }> = ({ user, onBack }) => {
  const { courses, loaded, failed, reload } = useScormCourses(user.id);
  const [active, setActive] = useState<ScormPackageSummary | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ScormFilter>('all');
  const [sort, setSort] = useState<ScormSort>('priority');
  const [now, setNow] = useState(Date.now);
  useEffect(() => reload(), [user.id]); // eslint-disable-line react-hooks/exhaustive-deps -- fresh each time the page opens
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const ordered = useMemo(() => orderScormCourses(courses, sort), [courses, sort]);
  const visible = filterScormCourses(ordered, filter, search, now);
  const filtered = filter !== 'all' || !!search.trim();
  const clear = () => { setFilter('all'); setSearch(''); };

  return (
    <div className="page">
      {active && (
        <ScormPlayerModal
          pkg={active}
          onClose={() => {
            setActive(null);
            notifyScormChanged();
          }}
        />
      )}
      <PageHeader title="SCORM Courses" intro="Your class assignments and all available SCORM 1.2 and 2004 courses" onBack={onBack}>
        {user.isAdmin && courses.length > 0 && (
          <Button asChild variant="outline"><Link to={paths.admin}><Upload />Manage in Admin</Link></Button>
        )}
      </PageHeader>
      {failed && (
        <div role="alert" className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="font-medium">{loaded ? "Couldn't refresh your courses. Showing the last available list." : "Couldn't load your SCORM courses."}</p>
          <Button variant="outline" type="button" onClick={reload}>Try again</Button>
        </div>
      )}
      {!loaded && !failed && <p role="status" className="text-brand-text-muted">Loading courses…</p>}
      {loaded && !failed && courses.length === 0 && (
        <Empty className="card">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Package /></EmptyMedia>
            <EmptyTitle>No SCORM courses yet.</EmptyTitle>
          </EmptyHeader>
          {user.isAdmin && <EmptyContent>
            <Button asChild variant="outline"><Link to={paths.admin}>Upload one in Admin</Link></Button>
          </EmptyContent>}
        </Empty>
      )}
      {courses.length > 0 && (
        <>
          <CourseOverview courses={courses} now={now} filter={filter} onFilter={setFilter} />
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_9rem]">
            <div className="relative col-span-2 sm:col-span-1">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-2.5 size-4 text-brand-text-muted" />
              <Input type="search" aria-label="Search courses or cohorts" placeholder="Search courses or cohorts" className="pl-9"
                value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <Select value={filter} onValueChange={value => setFilter(value as ScormFilter)}>
              <SelectTrigger aria-label="Filter courses" className="bg-card"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(scormFilters).map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={sort} onValueChange={value => setSort(value as ScormSort)}>
              <SelectTrigger aria-label="Sort courses" className="bg-card"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(scormSorts).map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="my-2 flex min-h-7 flex-wrap items-center justify-between gap-2 text-xs text-brand-text-muted">
            <span role="status">{filtered ? `${visible.length} of ` : ''}{courses.length} {courses.length === 1 ? 'course' : 'courses'}
              {filter === 'soon' && ' · Next 7 days, including overdue'}</span>
            {filtered && <Button type="button" variant="link" className="h-7 px-1 text-xs" onClick={clear}>Clear filters</Button>}
          </div>
          {visible.length === 0 ? (
            <p className="card p-8 text-center text-sm text-brand-text-muted">No courses match these filters.</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map(pkg => (
                <li key={pkg.id} data-scorm-title={pkg.title} className="min-w-0">
                  <ScormCourseCard pkg={pkg} now={now} onOpen={setActive} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
};
