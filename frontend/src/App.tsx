import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router-dom';
import { ChatWidget } from './components/ChatWidget';
import { DirectMessageDrawer } from './components/DirectMessageDrawer';
import { ResetApplication } from './components/ResetApplication';
import { Sidebar } from './components/Sidebar';
import { SidebarProvider } from '@/src/components/ui/sidebar';
import { TopBar } from './components/TopBar';
import { useAiSetup } from './hooks/useAiSetup';
import { useAuth } from './hooks/useAuth';
import { useAutoUpdate } from './hooks/useAutoUpdate';
import { useForum } from './hooks/useForum';
import { useInvitations } from './hooks/useInvitations';
import { useLearning } from './hooks/useLearning';
import { jobPath } from './hooks/useJobs';
import { useNotes } from './hooks/useNotes';
import { modulePageName, pageName, usePageTitle } from './hooks/usePageTitle';
import { useReview } from './hooks/useReview';
import { useTutor } from './hooks/useTutor';
import { paths } from './lib/paths';
import { applyAccountLook, saveLookWith } from './lib/theme';
import { lessonsOf, shortTitle } from './lib/progress';
import { Crumb } from './components/TopBar';
import * as db from './services/db';
import { AuthScreens } from './views/AuthScreens';
import { MainView } from './views/MainView';
import { PublicCertificate } from './components/Certificate';
import { PublicTranscript } from './components/Transcript';
import { SharedCourseView } from './components/SharedCourseView';
import { PortfolioView } from './components/PortfolioView';
import { Search } from './components/Search';

const App: React.FC = () => {
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  const auth = useAuth();
  const { user } = auth;
  const review = useReview(user?.id);
  const setup = useAiSetup(user);
  // Your look follows your account: what it saved is applied when you sign in or the app opens, and what you
  // choose in the Appearance pop-up is saved to it. Once per signed-in account, not on every profile change.
  // Before paint, so a new device never shows its own look for a frame first.
  useLayoutEffect(() => {
    if (!user) return;
    saveLookWith(look => db.updateUser(user.id, look).then(r => { if (!r.success) throw new Error(r.message); }), user.id);
    applyAccountLook(user);
    return () => saveLookWith(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);
  const learning = useLearning(user, review.refresh);
  const [sidebarOpen, setSidebarOpen] = useState(() => { try { return localStorage.getItem('sidebar') !== 'collapsed'; } catch { return true; } });
  const keepSidebar = (open: boolean) => { setSidebarOpen(open); try { localStorage.setItem('sidebar', open ? 'open' : 'collapsed'); } catch { /* private window */ } };
  const [dmOpen, setDmOpen] = useState(false);
  const [dmPeerId, setDmPeerId] = useState<string | null>(null);
  const [inboxUnread, setInboxUnread] = useState(0);
  const [convoUnread, setConvoUnread] = useState(0);
  const closeDm = useCallback(() => { setDmOpen(false); setDmPeerId(null); }, []);
  useEffect(() => {
    if (!user) return;
    let live = true;
    const load = () => {
      db.getInboxUnread().then(r => { if (live) setInboxUnread(r.count); }).catch(() => undefined);
      db.getInboxUnread('conversation').then(r => { if (live) setConvoUnread(r.count); }).catch(() => undefined);
    };
    load();
    window.addEventListener('lwa:inbox-changed', load);
    window.addEventListener('lwa:inbox-pushed', load);
    return () => { live = false; window.removeEventListener('lwa:inbox-changed', load); window.removeEventListener('lwa:inbox-pushed', load); };
  }, [user?.id]);
  useEffect(() => {
    const onOpenDm = (e: Event) => {
      const peerId = (e as CustomEvent<{ peerId?: string }>).detail?.peerId || null;
      if (peerId) setDmPeerId(peerId);
      setDmOpen(true);
    };
    window.addEventListener('lwa:open-dm', onOpenDm);
    return () => window.removeEventListener('lwa:open-dm', onOpenDm);
  }, []);

  // The plan in the address, or the one last opened, so the tutor keeps its subject while you visit other pages.
  const planInUrl = matchPath('/plans/:planId/*', pathname)?.params.planId;
  const [lastPlan, setLastPlan] = useState<string>();
  const lessonId = matchPath('/plans/:planId/lessons/:lessonId', pathname)?.params.lessonId;
  const [lastLesson, setLastLesson] = useState<string>();
  useEffect(() => {
    if (planInUrl) { setLastPlan(planInUrl); setLastLesson(lessonId); }
    else if (pathname === paths.home) { setLastPlan(undefined); setLastLesson(undefined); }
  }, [planInUrl, lessonId, pathname]);
  const plan = learning.plans.find(p => p.id === (planInUrl || lastPlan)) || null;
  const lesson = (plan && lessonsOf(plan).find(l => l.id === lessonId)) || null;

  const tutorLesson = lesson || (!planInUrl && plan && lessonsOf(plan).find(l => l.id === lastLesson)) || null;

  const tutor = useTutor(user, plan, tutorLesson);
  const notes = useNotes(user?.id);
  const forum = useForum(user, learning.plans);
  const invitations = useInvitations(user?.id, learning.refreshPlans);
  useAutoUpdate(pathname, tutor.messages.length === 0 && !/^\/start|\/results$|^\/review$/.test(pathname));
  usePageTitle(user ? pathname : '', plan, lesson, forum.post);  // signed out: just the app name
  // Top bar trail: on a lesson page, just the course title (the lesson title is already the H1 below); elsewhere the page's name.
  const name = pageName(pathname, plan, lesson, forum.post);
  const crumbs: Crumb[] = planInUrl && plan
    ? [{ label: shortTitle(plan.title), to: pathname === paths.plan(plan.id) ? undefined : paths.plan(plan.id) }, ...(!lesson && modulePageName(pathname, plan) ? [{ label: modulePageName(pathname, plan)! }] : [])]
    : name ? [{ label: name }] : [];

  const go = (path: string) => () => navigate(path);
  const goBack = () => (key === 'default' ? navigate(paths.home) : navigate(-1));

  const certificate = matchPath('/certificates/:code', pathname)?.params.code;
  if (certificate) return <PublicCertificate code={certificate} />; // public, signed in or not
  const transcript = matchPath('/transcripts/:code', pathname)?.params.code;
  if (transcript) return <PublicTranscript code={transcript} signedIn={Boolean(user)} />; // public; the owner also gets Copy link and Withdraw
  const shared = matchPath('/shared/:token', pathname)?.params.token;
  if (shared) return <SharedCourseView token={shared} user={user} onCloned={async () => { await learning.refreshPlans(); }} />;
  const portfolio = matchPath('/portfolio/:code', pathname)?.params.code;
  if (portfolio) return <PortfolioView code={portfolio} />;
  if (!auth.isReady) return <div className="h-dvh" />;
  return (
    <div className="relative h-dvh w-full overflow-hidden">
      {!user ? <AuthScreens auth={auth} /> : pathname === paths.reset && user.isAdmin ? (
        <ResetApplication onConfirmReset={async () => { await db.clearEntireDatabase(); window.location.href = '/'; }} onCancel={go(paths.settings)} />
      ) : (
        <SidebarProvider open={sidebarOpen} onOpenChange={keepSidebar} className="h-full min-h-0">
          <Sidebar reviewsDue={review.review?.due || 0} inboxUnread={inboxUnread} weakSpots={review.review?.weak || 0} user={user} learningPlans={learning.plans} activePlan={plan} onSelectPlan={learning.openPlan} />
          <div className="flex min-w-0 flex-1 flex-col bg-background">
            <TopBar
              user={user} crumbs={crumbs} onLogout={async () => { await auth.logout(); navigate(paths.home); }} onToggleChat={() => tutor.setOpen(v => !v)}
              onToggleDm={() => setDmOpen(v => !v)} dmUnread={convoUnread} showDmButton
              job={learning.jobs.jobs.find(j => j.status === 'running' && jobPath(j) !== pathname)} plan={plan} lesson={lesson} onSelectLesson={plan && lesson ? l => learning.startLesson(l, plan) : undefined}
              onViewProfile={go(paths.profile)} onViewSettings={go(paths.settings)} onViewAdmin={go(paths.admin)}
              pendingInvitationCount={invitations.invitations.length} onViewInvitations={go(paths.invitations)}
              search={<Search plans={learning.plans} notes={notes.notes} onOpenCourse={learning.openPlan} onOpenLesson={learning.startLesson} onOpenNote={n => navigate(`${paths.notes}?note=${encodeURIComponent(n.id)}`)} />}
            />
            <main className="relative min-h-0 flex-1">
              <MainView {...{ user, auth, learning, tutor, notes, forum, invitations, review, setup, plan, goBack }} />
            </main>
          </div>
          <ChatWidget
            isOpen={tutor.isOpen} onClose={() => tutor.setOpen(false)} subject={tutor.subject} messages={tutor.messages} isSending={tutor.isSending}
            onSendMessage={tutor.send} onReset={tutor.reset} onViewFullChat={() => { navigate(paths.tutor); tutor.setOpen(false); }}
          />
          <DirectMessageDrawer
            user={user}
            open={dmOpen}
            initialPeerId={dmPeerId}
            onClose={closeDm}
          />
        </SidebarProvider>
      )}
    </div>
  );
};

export default App;
