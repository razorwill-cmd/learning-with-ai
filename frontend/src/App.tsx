import React, { useEffect } from 'react';
import { ChatWidget } from './components/ChatWidget';
import { ResetApplication } from './components/ResetApplication';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { useAuth } from './hooks/useAuth';
import { useForum } from './hooks/useForum';
import { useInvitations } from './hooks/useInvitations';
import { useLearning } from './hooks/useLearning';
import { View, useNavigation } from './hooks/useNavigation';
import { useNotes } from './hooks/useNotes';
import { useProgress } from './hooks/useProgress';
import { useTutor } from './hooks/useTutor';
import * as db from './services/db';
import { AuthScreens } from './views/AuthScreens';
import { MainView } from './views/MainView';

const App: React.FC = () => {
  const auth = useAuth();
  const { user } = auth;
  const nav = useNavigation();
  const progress = useProgress(nav);
  const learning = useLearning(user, nav, progress);
  const tutor = useTutor(user, learning.plan);
  const notes = useNotes(user?.id);
  const forum = useForum(user, learning.plans);
  const invitations = useInvitations(user?.id, learning.refreshPlans);

  useEffect(() => nav.reset(), [user?.id, nav.reset]);

  const { plan, lesson } = learning;
  const go = (view: View) => () => nav.openOverlay(view, Boolean(plan));

  if (!auth.isReady) return <div className="h-dvh" />;
  return (
    <div className="relative h-dvh w-full overflow-hidden">
      {!user ? <AuthScreens auth={auth} /> : auth.authView === 'RESET' ? (
        <ResetApplication onConfirmReset={async () => { await db.clearEntireDatabase(); window.location.href = '/'; }} onCancel={() => auth.changeAuthView('LANDING')} />
      ) : (
        <div className="mx-auto flex h-full w-full max-w-[1720px]">
          <Sidebar
            isOpen={nav.isSidebarOpen} onClose={() => nav.setSidebarOpen(false)} user={user}
            learningPlans={learning.plans} activePlan={plan} activeView={nav.view}
            onSelectPlan={learning.openPlan} onStartNewPlan={learning.goHome}
            onViewNotes={go('VIEWING_NOTES')} onViewForum={go('VIEWING_FORUM')} onViewLiveChat={go('VIEWING_LIVE_CHAT')}
            forumPosts={forum.posts} onViewForumPost={p => { forum.open(p); go('VIEWING_FORUM_POST')(); }}
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <TopBar
              user={user} onLogout={auth.logout} onOpenSidebar={() => nav.setSidebarOpen(true)} onToggleChat={() => tutor.setOpen(v => !v)}
              plan={plan} lesson={lesson}
              onSelectLesson={plan && ['VIEWING_LESSON', 'VIEWING_CHAT'].includes(nav.view) ? l => learning.startLesson(l, plan) : undefined}
              onViewProfile={go('VIEWING_PROFILE')} onViewSettings={go('VIEWING_SETTINGS')} onViewAdmin={go('VIEWING_ADMIN')}
              pendingInvitationCount={invitations.invitations.length} onViewInvitations={go('VIEWING_INVITATIONS')}
            />
            <main className="relative min-h-0 flex-1">
              <MainView {...{ user, auth, nav, progress, learning, tutor, notes, forum, invitations }} />
            </main>
          </div>
          <ChatWidget
            isOpen={tutor.isOpen} onClose={() => tutor.setOpen(false)} messages={tutor.messages} isSending={tutor.isSending}
            onSendMessage={tutor.send} onViewFullChat={() => { go('VIEWING_CHAT')(); tutor.setOpen(false); }}
          />
        </div>
      )}
    </div>
  );
};

export default App;
