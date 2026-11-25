import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ProgressStep } from '../types';
import { messageOf } from '../lib/attempt';

interface Job { title: string; steps: ProgressStep[]; error: string; failTo: string }
interface Request {
  path: string; // the address this work belongs to; the progress screen shows only there
  title: string;
  steps: string[];
  failTo: string; // where "Continue" goes after a failure
  work: (step: (i: number) => void, setFailTo: (path: string) => void) => Promise<string>; // returns where to go next
}

// Long AI work. Each job belongs to an address, so you can leave, come back and still see it,
// and starting the same one twice does nothing.
export const useProgress = () => {
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const running = useRef(new Set<string>());
  const navigate = useNavigate();
  const shown = useLocation().pathname;
  // The browser's own address: it changes at once, while React may show the new page a moment later.
  const here = () => window.location.pathname;

  const change = (path: string, update: (job: Job) => Job) =>
    setJobs(prev => (prev[path] ? { ...prev, [path]: update(prev[path]) } : prev));
  const remove = (path: string) => setJobs(prev => { const { [path]: _, ...rest } = prev; return rest; });

  // Moves on from a job's page. The job is dropped only once the new page shows,
  // otherwise its address would briefly have nothing to show and redirect home.
  const leaving = useRef(new Set<string>());
  const leave = (path: string, to: string) => {
    if (to === path) { remove(path); return; }
    leaving.current.add(path);
    if (here() === path) navigate(to, { replace: true });
    else if (shownNow.current !== path) tidy();
  };
  const shownNow = useRef(shown);
  shownNow.current = shown;
  const tidy = () => leaving.current.forEach(path => {
    if (path === shownNow.current) return;
    leaving.current.delete(path);
    remove(path);
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(tidy, [shown]);

  const run = async ({ path, title, steps, failTo, work }: Request) => {
    if (running.current.has(path)) { navigate(path); return; }
    running.current.add(path);
    const show = (i: number): ProgressStep[] => steps.map((name, k) => ({ name, status: k < i ? 'complete' : k === i ? 'in-progress' : 'pending' }));
    setJobs(prev => ({ ...prev, [path]: { title, steps: show(0), error: '', failTo } }));
    navigate(path); // after the job exists, so its page has something to show
    try {
      const next = await work(i => change(path, j => ({ ...j, steps: show(i) })), to => change(path, j => ({ ...j, failTo: to })));
      leave(path, next);
    } catch (error) {
      console.error(`${title} failed`, error);
      change(path, j => ({ ...j, error: messageOf(error, 'The AI could not finish. Please try again.'), steps: j.steps.map(s => (s.status === 'in-progress' ? { ...s, status: 'error' } : s)) }));
    } finally {
      running.current.delete(path);
    }
  };

  const dismiss = (path: string) => {
    leave(path, jobs[path]?.failTo || '/');
  };

  return { jobs, run, dismiss, clear: () => setJobs({}) };
};
export type Progress = ReturnType<typeof useProgress>;
