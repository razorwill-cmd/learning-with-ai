import type { ScormPackageSummary } from '../services/db';

const SOON = 7 * 24 * 60 * 60 * 1000;

export const isScormDone = (pkg: ScormPackageSummary): boolean => pkg.myStatus === 'passed' || pkg.myStatus === 'completed';

export const scormFilters = {
  all: 'All courses', assigned: 'Open assignments', soon: 'Due soon', overdue: 'Overdue',
  new: 'Not started', active: 'In progress', failed: 'Failed', done: 'Completed',
};
export const scormSorts = { priority: 'Priority', recent: 'Last saved', newest: 'Newest', title: 'Title A–Z' };
export type ScormFilter = keyof typeof scormFilters;
export type ScormSort = keyof typeof scormSorts;

export const matchesScormFilter = (pkg: ScormPackageSummary, filter: ScormFilter, now: number): boolean => {
  const done = isScormDone(pkg);
  const due = pkg.cohort?.dueAt;
  switch (filter) {
    case 'all': return true;
    case 'assigned': return !!pkg.cohort && !done;
    // Include overdue assignments, just like the dashboard.
    case 'soon': return !done && due != null && due <= now + SOON;
    case 'overdue': return !done && due != null && due < now;
    case 'new': return pkg.myStatus === 'not attempted';
    case 'active': return pkg.myStatus === 'incomplete' || pkg.myStatus === 'browsed';
    case 'failed': return pkg.myStatus === 'failed';
    case 'done': return done;
  }
};

/** Priority keeps unfinished, dated assignments first. Stable ties retain server order. */
export const orderScormCourses = (list: ScormPackageSummary[], sort: ScormSort = 'priority'): ScormPackageSummary[] =>
  [...list].sort((a, b) => {
    switch (sort) {
      case 'title': return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
      case 'newest': return b.createdAt - a.createdAt;
      case 'recent': return (b.myLastSavedAt ?? 0) - (a.myLastSavedAt ?? 0);
      case 'priority':
        if (isScormDone(a) || isScormDone(b)) return Number(isScormDone(a)) - Number(isScormDone(b));
        return (a.cohort?.dueAt ?? Number.MAX_SAFE_INTEGER) - (b.cohort?.dueAt ?? Number.MAX_SAFE_INTEGER);
    }
  });

export const filterScormCourses = (list: ScormPackageSummary[], filter: ScormFilter, search: string, now: number) => {
  const query = search.trim().toLowerCase();
  return list.filter(p => matchesScormFilter(p, filter, now) &&
    (!query || p.title.toLowerCase().includes(query) || p.cohort?.name.toLowerCase().includes(query)));
};

export const scormToDo = (list: ScormPackageSummary[]): number => list.filter(p => p.cohort && !isScormDone(p)).length;

export const scormDueSoon = (list: ScormPackageSummary[], now: number): { count: number; overdue: number } => {
  const due = list.filter(p => matchesScormFilter(p, 'soon', now));
  return { count: due.length, overdue: due.filter(p => matchesScormFilter(p, 'overdue', now)).length };
};
