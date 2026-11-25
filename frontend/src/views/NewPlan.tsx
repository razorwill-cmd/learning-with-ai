import React, { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Learning } from '../hooks/useLearning';
import { paths } from '../lib/paths';
import * as db from '../services/db';

// The address of a course being built. Shown only when it is no longer running: goes to the result.
export const NewPlan: React.FC<{ learning: Learning }> = ({ learning }) => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { isLoaded } = learning.jobs;
  useEffect(() => {
    if (!isLoaded) return;
    let stopped = false;
    db.getJob(id).catch(() => null).then(async job => {
      if (stopped || job?.status === 'running') return;
      if (job?.planId) await learning.refreshPlans();
      if (!stopped) navigate(job?.planId ? paths.plan(job.planId) : paths.home, { replace: true });
    });
    return () => { stopped = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isLoaded]);
  return <div className="page"><LoadingSpinner /></div>;
};
