// SCORM courses: which are done, which a class assigned and are still to do, which are due soon, and the order
// they are listed in (what needs doing first).
import type { ScormPackageSummary } from '../services/db';

const SOON = 7 * 24 * 60 * 60 * 1000;

export const isScormDone = (pkg: ScormPackageSummary): boolean => pkg.myStatus === 'passed' || pkg.myStatus === 'completed';

/** Not done with a due date (soonest first, so overdue ones lead), then not done without one, then done. Ties keep
 *  the order given (the server's: newest first). */
export const orderScormCourses = (list: ScormPackageSummary[]): ScormPackageSummary[] => {
  const rank = (p: ScormPackageSummary) => (isScormDone(p) ? 2 : p.cohort?.dueAt ? 0 : 1);
  return list
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || (rank(a.p) === 0 ? a.p.cohort!.dueAt! - b.p.cohort!.dueAt! : 0) || a.i - b.i)
    .map(x => x.p);
};

/** Courses a class assigned that are not passed or completed yet. */
export const scormToDo = (list: ScormPackageSummary[]): number => list.filter(p => p.cohort && !isScormDone(p)).length;

/** Assigned, not done, and due within 7 days of `now` (overdue ones included, and counted apart too). */
export const scormDueSoon = (list: ScormPackageSummary[], now: number): { count: number; overdue: number } => {
  const due = list.filter(p => p.cohort?.dueAt && !isScormDone(p) && p.cohort.dueAt <= now + SOON);
  return { count: due.length, overdue: due.filter(p => p.cohort!.dueAt! < now).length };
};
