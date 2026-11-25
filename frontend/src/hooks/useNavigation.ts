import { useCallback, useState } from 'react';

export type View =
  | 'WELCOME' | 'SHOWING_PROGRESS' | 'VIEWING_PLAN' | 'VIEWING_LESSON' | 'TAKING_QUIZ' | 'VIEWING_QUIZ_RESULTS'
  | 'VIEWING_PROFILE' | 'VIEWING_SETTINGS' | 'VIEWING_ADMIN' | 'VIEWING_CHAT' | 'VIEWING_NOTES'
  | 'VIEWING_FORUM' | 'VIEWING_FORUM_POST' | 'VIEWING_INVITATIONS' | 'VIEWING_LIVE_CHAT';

// Pages opened on top of whatever you were studying. Back returns there.
const OVERLAYS: View[] = ['VIEWING_PROFILE', 'VIEWING_SETTINGS', 'VIEWING_ADMIN', 'VIEWING_CHAT', 'VIEWING_NOTES', 'VIEWING_FORUM', 'VIEWING_FORUM_POST', 'VIEWING_INVITATIONS', 'VIEWING_LIVE_CHAT'];

export const useNavigation = () => {
  const [view, setView] = useState<View>('WELCOME');
  const [previous, setPrevious] = useState<View>('WELCOME');
  const [isSidebarOpen, setSidebarOpen] = useState(false);

  const openOverlay = (next: View, hasPlan: boolean) => {
    if (view === 'SHOWING_PROGRESS') setPrevious(hasPlan ? 'VIEWING_PLAN' : 'WELCOME');
    else if (!OVERLAYS.includes(view)) setPrevious(view);
    setView(next);
    setSidebarOpen(false);
  };
  const reset = useCallback(() => {
    setView('WELCOME');
    setPrevious('WELCOME');
    setSidebarOpen(false);
  }, []);

  return { view, setView, setPrevious, openOverlay, reset, back: () => setView(previous), isSidebarOpen, setSidebarOpen };
};
export type Navigation = ReturnType<typeof useNavigation>;
