import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { attempt } from '../lib/attempt';
import { paths } from '../lib/paths';

// What each kind of work is called, and the address where it is shown.
const KINDS: Record<db.JobKind, { title: (t: string) => string; steps: string[]; path: (j: db.Job) => string }> = {
  plan: { title: () => 'Building your learning plan', steps: ['Drafting the outline', 'Saving the plan', 'Writing lessons for module 1', 'Putting it together'], path: j => paths.building(j.id) },
  lessons: { title: t => `Writing lessons: ${t}`, steps: ['Planning the lessons', 'Saving them'], path: j => paths.plan(j.planId!) },
  content: { title: t => `Preparing: ${t}`, steps: ['Finding sources', 'Writing the lesson', 'Checking it', 'Saving it'], path: j => paths.lesson(j.planId!, j.targetId!) },
  refresh: { title: t => `Updating: ${t}`, steps: ['Finding sources', 'Rewriting the lesson', 'Checking it', 'Saving it'], path: j => paths.lesson(j.planId!, j.targetId!) },
  exercises: { title: () => 'Building your knowledge check', steps: ['Writing the exercises', 'Saving them'], path: j => paths.lesson(j.planId!, j.targetId!) },
  quiz: { title: () => 'Building your quiz', steps: ['Writing the questions', 'Saving them'], path: j => paths.quiz(j.planId!, j.targetId!) },
};
export const jobTitle = (j: db.Job) => KINDS[j.kind].title(j.title);
export const jobSteps = (j: db.Job) => KINDS[j.kind].steps.map((name, i) => ({ name, status: i < j.step ? 'complete' as const : i > j.step ? 'pending' as const : j.status === 'failed' ? 'error' as const : 'in-progress' as const }));
export const jobPath = (j: db.Job) => KINDS[j.kind].path(j);
const afterPath = (j: db.Job) => (j.kind === 'plan' ? (j.planId ? paths.plan(j.planId) : paths.home) : j.status === 'failed' && j.kind !== 'exercises' && j.kind !== 'refresh' && j.planId ? paths.plan(j.planId) : jobPath(j));

const sameJobs = (a: db.Job[], b: db.Job[]) =>
  a.length === b.length && a.every((x, i) => x.id === b[i].id && x.status === b[i].status && x.step === b[i].step && x.error === b[i].error && x.planId === b[i].planId);

// Follows AI work running on the server. Closing or refreshing the page does not affect it.
export const useJobs = (userId: string | undefined, onSaved: (planId: string) => Promise<unknown>) => {
  const [jobs, setJobs] = useState<db.Job[]>([]);
  const [isLoaded, setLoaded] = useState(false);
  const navigate = useNavigate();
  const known = useRef<db.Job[]>([]);
  const finishing = useRef(new Set<string>());
  const user = useRef(userId);
  user.current = userId;
  const saved = useRef(onSaved);
  saved.current = onSaved;

  const show = (next: db.Job[]) => {
    if (sameJobs(known.current, next)) return;
    known.current = next;
    setJobs(next);
  };

  // Loads what was saved first, then moves on, so there is always something to show.
  const finish = async (job: db.Job, owner = user.current) => {
    if (job.planId) await saved.current(job.planId).catch(error => console.error('Loading the result failed', error));
    if (user.current !== owner) return;
    const path = jobPath(job), to = afterPath(job);
    if (to !== path && window.location.pathname === path) navigate(to, { replace: true });
    // Dropped a moment later, once the new page is on screen.
    setTimeout(() => { if (user.current === owner) show(known.current.filter(j => j.id !== job.id)); }, to === path ? 0 : 60);
  };

  const poll = useCallback(async () => {
    const owner = user.current;
    if (!owner) return;
    const fresh = await db.getJobs();
    if (user.current !== owner) return;
    const ended = known.current.filter(j => j.status === 'running' && !fresh.some(f => f.id === j.id));
    // Finished jobs stay on screen until their result has loaded.
    show([...fresh, ...ended]);
    setLoaded(true);
    for (const job of ended) {
      if (finishing.current.has(job.id)) continue;
      finishing.current.add(job.id);
      const last = await db.getJob(job.id).catch(() => null);
      if (user.current !== owner) { finishing.current.delete(job.id); return; }
      if (last) await finish(last, owner);
      else show(known.current.filter(j => j.id !== job.id)); // its plan was deleted
      finishing.current.delete(job.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    show([]);
    setLoaded(false);
    finishing.current.clear();
    if (!userId) return;
    poll().catch(error => { console.error('Loading jobs failed', error); setLoaded(true); });
  }, [userId, poll]);

  // Check often while something runs, and now and then otherwise (skip polling while tab is hidden).
  const isRunning = jobs.some(j => j.status === 'running');
  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const again = () => {
      timer = setTimeout(async () => {
        if (!document.hidden) await poll().catch(error => console.error('Checking jobs failed', error));
        if (!stopped) again();
      }, isRunning ? 1200 : 20000);
    };
    const onVisible = () => {
      if (!document.hidden && !stopped) void poll().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisible);
    again();
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [userId, isRunning, poll]);

  const start = (request: db.JobRequest) => attempt('Starting', async () => {
    const job = await db.startJob(request);
    // A new try replaces an earlier failure of the same thing.
    const old = known.current.filter(j => j.status === 'failed' && j.kind === job.kind && j.targetId === job.targetId && job.kind !== 'plan');
    old.forEach(j => { db.dismissJob(j.id).catch(() => undefined); });
    show([...known.current.filter(j => j.id !== job.id && !old.includes(j)), job]);
    // A knowledge check is written on the lesson you're on: replace, so Back still leaves the lesson.
    navigate(jobPath(job), { replace: jobPath(job) === window.location.pathname });
  });

  // Prepares what comes after the page being read. Never moves the reader, and never complains.
  const ahead = useCallback(async (planId: string, at: { lessonId?: string; moduleId?: string }) => {
    const owner = user.current;
    const job = await db.prepareAhead(planId, at).catch(error => { console.error('Preparing ahead failed', error); return null; });
    if (job && job.status === 'running' && user.current === owner && !known.current.some(j => j.id === job.id)) show([...known.current, job]);
  }, []);
  // The step something is on right now, as on the wait screen, or empty if it is not being worked on.
  const doing = (kind: db.JobKind, targetId?: string): string => {
    const job = targetId ? jobs.find(j => j.status === 'running' && j.kind === kind && j.targetId === targetId) : undefined;
    const { steps } = KINDS[kind];
    return job ? `${steps[Math.min(job.step, steps.length - 1)]}…` : '';
  };

  const dismiss = async (job: db.Job) => {
    db.dismissJob(job.id).catch(error => console.error('Dismissing failed', error));
    await finish(job);
  };

  return {
    jobs,
    isLoaded,
    start,
    ahead,
    doing,
    dismiss,
    // Lesson content, rewrites and knowledge checks stream or run in place inside LessonView.
    at: (path: string) =>
      jobs.find(j => j.kind !== 'exercises' && j.kind !== 'content' && j.kind !== 'refresh' && jobPath(j) === path),
  };
};
export type Jobs = ReturnType<typeof useJobs>;
