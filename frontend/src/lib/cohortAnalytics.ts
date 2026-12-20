import type { CohortMemberProgress, CohortSummary, LearnerActivity } from '../services/db';
import type { AppUser } from '../types';

type Assignment = { cohort: CohortSummary; member: CohortMemberProgress };
export interface Learner {
  id: string; name: string; email: string;
  assignments: Assignment[]; completed: number; overdue: number; retries: number;
  latest: number | null; score: number | null;
}
export const statusNames = { completed: 'Completed', in_progress: 'In progress', not_started: 'Not started', overdue: 'Overdue' };

export function learnerRows(users: Pick<AppUser, 'id' | 'name' | 'email' | 'isAdmin'>[], cohorts: CohortSummary[], cohortId = '') {
  const records = new Map<string, Learner>();
  function person(id: string, name: string, email: string) {
    if (!records.has(id)) records.set(id, {
      id, name, email, assignments: [], completed: 0, overdue: 0, retries: 0, latest: null, score: null,
    });
    return records.get(id)!;
  }
  if (!cohortId) for (const u of users) if (!u.isAdmin) person(u.id, u.name, u.email);
  for (const cohort of cohorts) {
    if (cohortId && cohort.id !== cohortId) continue;
    for (const member of cohort.members) {
      const row = person(member.userId, member.name, member.email);
      row.assignments.push({ cohort, member });
      if (member.status === 'completed') row.completed++;
      if (member.status === 'overdue') row.overdue++;
      if (member.needsRetry) row.retries++;
      if (member.lastActivityAt && member.lastActivityAt > (row.latest || 0)) row.latest = member.lastActivityAt;
    }
  }
  for (const row of records.values()) {
    // Two deadlines for one course are separate assignments, but share one assessment record.
    const scores = new Map<string, number>();
    for (const { cohort, member } of row.assignments) {
      if (member.avgScore != null) scores.set(cohort.planId || cohort.scormPackageId || cohort.id, member.avgScore);
    }
    if (scores.size) row.score = Math.round([...scores.values()].reduce((n, score) => n + score, 0) / scores.size);
    row.assignments.sort((a, b) => rank(a.member) - rank(b.member) || (a.cohort.dueAt ?? Infinity) - (b.cohort.dueAt ?? Infinity));
  }
  return [...records.values()];
}

const rank = (m: CohortMemberProgress) => m.status === 'overdue' ? 0 : m.needsRetry ? 1 : m.status === 'completed' ? 3 : 2;
export const finished = (r: Learner) => r.assignments.length > 0 && r.completed === r.assignments.length;
export function matches(r: Learner, filter: string) {
  switch (filter) {
    case 'completed': return finished(r);
    case 'overdue': return r.overdue > 0;
    case 'retry': return r.retries > 0;
    case 'unassigned': return !r.assignments.length;
    case 'not_started': case 'in_progress': return r.assignments.some(a => a.member.status === filter);
    default: return true;
  }
}
export function filterLearners(rows: Learner[], search: string, filter: string, sort: string) {
  const query = search.trim().toLowerCase();
  const byName = (a: Learner, b: Learner) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email);
  return rows.filter(r => matches(r, filter) && [r.name, r.email].some(s => s.toLowerCase().includes(query))).sort((a, b) => {
    if (sort === 'name') return byName(a, b);
    if (sort === 'recent') return (b.latest || 0) - (a.latest || 0) || byName(a, b);
    if (sort === 'score') return (a.score ?? 101) - (b.score ?? 101) || byName(a, b);
    return b.overdue - a.overdue || b.retries - a.retries || Number(finished(a)) - Number(finished(b)) || byName(a, b);
  });
}

export function step(m: CohortMemberProgress) {
  if (m.status === 'completed') return 'Completed';
  if (m.scormStatus) return m.needsRetry ? 'Retry SCORM assessment' : m.scormStatus === 'not attempted' ? 'Start package' : 'Resume package';
  const next = m.nextModule;
  if (!next) return 'No modules yet';
  const action = next.done < next.total ? 'Continue' : m.needsRetry ? 'Retry quiz' : next.total || next.hasQuiz ? 'Take quiz' : 'Start module';
  return action + ' · ' + next.title;
}

function cell(value: unknown) {
  const text = String(value ?? '');
  const safe = /^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}
export function reportCsv(rows: Learner[], activity: Map<string, LearnerActivity>) {
  const lines = ['Learner,Email,Cohort,Course,Status,Due UTC,Progress %,Score %,Lessons done,Lessons available,Quizzes passed,Modules,Last progress UTC,Next step,Account study days (30d),Account lessons (30d),Account review answers (30d),Account correct answers (30d)'];
  for (const r of rows) {
    const stats = activity.get(r.id);
    const assignments = r.assignments.length ? r.assignments : [null];
    for (const a of assignments) {
      const m = a?.member, c = a?.cohort;
      const course = m && !m.scormStatus ? m : null;
      lines.push([r.name, r.email, c?.name, c?.planTitle, m ? statusNames[m.status] : 'Unassigned',
        c?.dueAt ? new Date(c.dueAt).toISOString() : '', m?.percent, m?.avgScore,
        course?.lessonsDone, course?.lessonsTotal, course?.quizzesPassed, course?.modulesTotal,
        m?.lastActivityAt ? new Date(m.lastActivityAt).toISOString() : '', m ? step(m) : '', stats?.activeDays, stats?.lessons, stats?.answers, stats?.correct,
      ].map(cell).join(','));
    }
  }
  return lines.join('\r\n');
}
