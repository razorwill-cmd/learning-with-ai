import { useCallback, useEffect, useState } from 'react';
import { AppUser } from '../types';
import * as db from '../services/db';

const LATER = 'lwa-setup-later';
const readLater = () => { try { return sessionStorage.getItem(LATER) === '1'; } catch { return false; } };

// Admins only: whether the Claude key still has to be added (null while unknown, and for everyone else),
// and whether they chose "Do this later" in this browser session, so the setup screen stops opening by itself.
export const useAiSetup = (user: AppUser | null) => {
  const [needsKey, setNeedsKey] = useState<boolean | null>(null);
  const [later, setLaterState] = useState(readLater);
  const admin = Boolean(user?.isAdmin), id = user?.id;

  useEffect(() => {
    setNeedsKey(null);
    if (!admin) return;
    let live = true;
    db.getAiStatus().then(s => { if (live) setNeedsKey(!s.configured); }).catch(() => { if (live) setNeedsKey(false); }); // unknown: don't hold the dashboard
    return () => { live = false; };
  }, [admin, id]);

  const setLater = useCallback(() => {
    try { sessionStorage.setItem(LATER, '1'); } catch { /* private window: it just opens again next time */ }
    setLaterState(true);
  }, []);
  const saved = useCallback((s: db.AiStatus) => setNeedsKey(!s.configured), []);
  return { needsKey, later, setLater, saved };
};
export type AiSetup = ReturnType<typeof useAiSetup>;
