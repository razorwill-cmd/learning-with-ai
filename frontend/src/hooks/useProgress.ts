import { useRef, useState } from 'react';
import { ProgressStep } from '../types';
import { messageOf } from '../lib/attempt';
import { Navigation, View } from './useNavigation';

interface Job {
  title: string;
  steps: string[];
  failBack: View; // where "Continue" goes after a failure
  // `step(i)` marks step i as running and the ones before it as done.
  // `isCurrent()` is false once another job, or another plan, has taken over.
  work: (step: (i: number) => void, isCurrent: () => boolean) => Promise<View>;
}

export const useProgress = (nav: Navigation) => {
  const [title, setTitle] = useState('');
  const [steps, setSteps] = useState<ProgressStep[]>([]);
  const [error, setError] = useState('');
  const job = useRef(0);

  const cancel = () => { job.current += 1; };

  const run = async ({ title: name, steps: names, failBack, work }: Job) => {
    const id = ++job.current;
    const isCurrent = () => job.current === id;
    const show = (i: number) => {
      if (isCurrent()) setSteps(names.map((n, k) => ({ name: n, status: k < i ? 'complete' : k === i ? 'in-progress' : 'pending' })));
    };
    nav.setPrevious(failBack);
    setTitle(name);
    setError('');
    show(0);
    nav.setView('SHOWING_PROGRESS');
    try {
      const next = await work(show, isCurrent);
      show(names.length);
      // Only move on if this job is still the one on screen.
      setTimeout(() => { if (isCurrent()) nav.setView(v => (v === 'SHOWING_PROGRESS' ? next : v)); }, 500);
    } catch (e) {
      console.error(`${name} failed`, e);
      if (!isCurrent()) return;
      setError(messageOf(e, 'The AI could not finish. Please try again.'));
      setSteps(prev => prev.map(s => (s.status === 'in-progress' ? { ...s, status: 'error' } : s)));
    }
  };

  return { title, steps, error, run, cancel };
};
export type Progress = ReturnType<typeof useProgress>;
