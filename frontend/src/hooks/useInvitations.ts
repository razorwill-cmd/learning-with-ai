import { useEffect, useRef, useState } from 'react';
import { Invitation } from '../types';
import * as db from '../services/db';
import { attempt } from '../lib/attempt';

export const useInvitations = (userId: string | undefined, onAccepted: () => Promise<void>) => {
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const latestUser = useRef(userId);
  latestUser.current = userId;
  const refresh = () => {
    const owner = latestUser.current;
    return db.getInvitations().then(list => { if (latestUser.current === owner) setInvitations(list); }).catch(error => console.error('Loading invitations failed', error));
  };

  useEffect(() => {
    setInvitations([]);
    if (userId) refresh();
  }, [userId]);

  const respond = (id: string, status: 'accepted' | 'declined') => attempt('Answering the invitation', async () => {
    await db.respondToInvitation(id, status);
    await refresh();
    if (status === 'accepted') await onAccepted();
  });

  return { invitations, respond };
};
export type Invitations = ReturnType<typeof useInvitations>;
