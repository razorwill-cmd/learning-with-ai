import { useCallback, useEffect, useRef, useState } from 'react';
import * as db from '../services/db';
import { messageOf } from '../lib/attempt';
import { notify } from '../components/Toast';

// The last answer, so that coming back to Home shows it at once while a new one is on its way.
let last: { userId: string; plan: db.StudyPlan } | null = null;

// Today's plan for Home. `stamp` is anything that should fetch it again when it changes.
export const useStudyPlan = (userId: string, wanted: boolean, stamp: unknown) => {
  const [plan, setPlan] = useState<db.StudyPlan | null>(() => (last?.userId === userId ? last.plan : null));
  const [ready, setReady] = useState(plan !== null);
  const seq = useRef(0); // only the newest answer counts

  const run = useCallback(async (request: () => Promise<db.StudyPlan>) => {
    const mine = ++seq.current;
    try {
      const next = await request();
      if (mine !== seq.current) return;
      last = { userId, plan: next };
      setPlan(next);
    } finally {
      if (mine === seq.current) setReady(true);
    }
  }, [userId]);

  useEffect(() => {
    if (!wanted) return;
    // Without an answer Home still works, as it does without a plan.
    const load = () => { run(db.getStudyPlan).catch(() => undefined); };
    load();
    const onShow = () => { if (document.visibilityState === 'visible') load(); }; // perhaps another day by now
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [run, wanted, stamp]);

  const change = useCallback((request: () => Promise<db.StudyPlan>) => {
    run(request).catch(e => notify(messageOf(e, 'Your study plan could not be changed.')));
  }, [run]);

  return { plan, ready, change };
};
