import React, { Suspense, createContext, useCallback, useContext, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppUser, LearningPlan, Lesson } from '../types';
import { Tutor, useTutor } from '../hooks/useTutor';
import { useAutoUpdate } from '../hooks/useAutoUpdate';
import { paths } from '../lib/paths';

const ChatWidget = React.lazy(() => import('./ChatWidget').then(m => ({ default: m.ChatWidget })));

interface TutorActions {
  toggleOpen: () => void;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  send: (text: string, image?: string) => Promise<void>;
  reset: () => void;
}

const TutorStateContext = createContext<Tutor | null>(null);
const TutorActionsContext = createContext<TutorActions | null>(null);

// Isolates tutor state (open/closed + streaming chunks) from App.tsx so toggling the floating tutor
// or streaming tokens never re-renders Sidebar, TopBar, MainView, or the active page.
export const TutorProvider: React.FC<{
  user: AppUser | null;
  plan: LearningPlan | null;
  lesson: Lesson | null;
  pathname: string;
  children: React.ReactNode;
}> = ({ user, plan, lesson, pathname, children }) => {
  const tutor = useTutor(user, plan, lesson);
  const latest = useRef(tutor);
  latest.current = tutor;

  useAutoUpdate(pathname, tutor.messages.length === 0 && !/^\/start|\/results$|^\/review$/.test(pathname));

  const toggleOpen = useCallback(() => latest.current.setOpen(v => !v), []);
  const setOpen: React.Dispatch<React.SetStateAction<boolean>> = useCallback(v => latest.current.setOpen(v), []);
  const send = useCallback((text: string, image?: string) => latest.current.send(text, image), []);
  const reset = useCallback(() => latest.current.reset(), []);

  const actions = useMemo<TutorActions>(() => ({ toggleOpen, setOpen, send, reset }), [toggleOpen, setOpen, send, reset]);
  const state = useMemo<Tutor>(
    () => ({
      subject: tutor.subject,
      isOpen: tutor.isOpen,
      setOpen,
      messages: tutor.messages,
      isSending: tutor.isSending,
      send,
      reset,
    }),
    [tutor.subject, tutor.isOpen, tutor.messages, tutor.isSending, setOpen, send, reset]
  );

  return (
    <TutorActionsContext.Provider value={actions}>
      <TutorStateContext.Provider value={state}>{children}</TutorStateContext.Provider>
    </TutorActionsContext.Provider>
  );
};

export const useTutorState = (): Tutor => {
  const ctx = useContext(TutorStateContext);
  if (!ctx) throw new Error('useTutorState must be used within TutorProvider');
  return ctx;
};

export const useTutorActions = (): TutorActions => {
  const ctx = useContext(TutorActionsContext);
  if (!ctx) throw new Error('useTutorActions must be used within TutorProvider');
  return ctx;
};

export const FloatingTutor: React.FC = React.memo(() => {
  const tutor = useTutorState();
  const navigate = useNavigate();
  const onClose = useCallback(() => tutor.setOpen(false), [tutor]);
  const onViewFullChat = useCallback(() => {
    navigate(paths.tutor);
    tutor.setOpen(false);
  }, [navigate, tutor]);

  if (!tutor.isOpen) return null;

  return (
    <Suspense fallback={null}>
      <ChatWidget
        isOpen={tutor.isOpen}
        onClose={onClose}
        subject={tutor.subject}
        messages={tutor.messages}
        isSending={tutor.isSending}
        onSendMessage={tutor.send}
        onReset={tutor.reset}
        onViewFullChat={onViewFullChat}
      />
    </Suspense>
  );
});
