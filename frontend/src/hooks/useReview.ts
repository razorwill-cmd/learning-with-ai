import { useCallback, useEffect, useRef, useState } from 'react';
import * as db from '../services/db';

// How many questions are waiting. The review page loads its own session.
export const useReview = (userId?: string) => {
  const [review, setReview] = useState<db.Review | null>(null);
  const latest = useRef(userId);
  const requestId = useRef(0);
  latest.current = userId;

  const refresh = useCallback(async () => {
    if (!userId || latest.current !== userId) return;
    const id = ++requestId.current;
    try {
      const fresh = await db.getReview();
      if (latest.current === userId && id === requestId.current) setReview(fresh);
    } catch (error) {
      console.error('Loading review failed', error);
    }
  }, [userId]);

  useEffect(() => {
    setReview(null);
    refresh();
    // Questions become due while the app is open in the background.
    const onFocus = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onFocus);
    const timer = setInterval(refresh, 10 * 60 * 1000);
    return () => { document.removeEventListener('visibilitychange', onFocus); clearInterval(timer); };
  }, [refresh]);

  return { review, refresh };
};
export type ReviewState = ReturnType<typeof useReview>;
