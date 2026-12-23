import React, { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router-dom';
import { Sidebar } from './components/Sidebar';
import { SidebarProvider } from '@/src/components/ui/sidebar';
import { TopBar, Crumb } from './components/TopBar';
import { FloatingTutor, TutorProvider, useTutorActions } from './components/TutorContext';
import { LoadingSpinner } from './components/LoadingSpinner';
import { useAiSetup } from './hooks/useAiSetup';
import { useAuth } from './hooks/useAuth';
import { useForum } from './hooks/useForum';
import { useInvitations } from './hooks/useInvitations';
import { useLearning } from './hooks/useLearning';
import { jobPath } from './hooks/useJobs';
import { useNotes } from './hooks/useNotes';
import { modulePageName, pageName, usePageTitle } from './hooks/usePageTitle';
import { useReview } from './hooks/useReview';
import { paths } from './lib/paths';
import { applyAccountLook, saveLookWith } from './lib/theme';
import { lessonsOf, shortTitle } from './lib/progress';
import * as db from './services/db';
import { AppUser } from './types';
import { AuthScreens } from './views/AuthScreens';
import { Search } from './components/Search';
import { DevModeHud } from './components/DevModeHud';
import { ErrorBoundary } from './components/ErrorBoundary';

const MainView = React.lazy(() => import('./views/MainView').then(m => ({ default: m.MainView })));
const DirectMessageDrawer = React.lazy(() => import('./components/DirectMessageDrawer').then(m => ({ default: m.DirectMessageDrawer })));
const ResetApplication = React.lazy(() => import('./components/ResetApplication').then(m => ({ default: m.ResetApplication })));
const PublicCertificate = React.lazy(() => import('./components/Certificate').then(m => ({ default: m.PublicCertificate })));
const PublicTranscript = React.lazy(() => import('./components/Transcript').then(m => ({ default: m.PublicTranscript })));
const SharedCourseView = React.lazy(() => import('./components/SharedCourseView').then(m => ({ default: m.SharedCourseView })));
const PortfolioView = React.lazy(() => import('./components/PortfolioView').then(m => ({ default: m.PortfolioView })));

const readInitialSidebar = () => {
  try { return localStorage.getItem('sidebar') !== 'collapsed'; } catch { return true; }
};
const persistSidebar = (open: boolean) => {
  try { localStorage.setItem('sidebar', open ? 'open' : 'collapsed'); } catch { /* private window */ }
};
const toggleDmEvent = () => { window.dispatchEvent(new Event('lwa:toggle-dm')); };

// Isolates DM drawer open/peer state from App so toggling Messages never re-renders Sidebar, TopBar, or MainView.
const DmHost: React.FC<{ user: AppUser }> = React.memo(({ user }) => {
  const [dmOpen, setDmOpen] = useState(false);
  const [dmPeerId, setDmPeerId] = useState<string | null>(null);
  const closeDm = useCallback(() => { setDmOpen(false); setDmPeerId(null); }, []);

  useEffect(() => {
    const onOpenDm = (e: Event) => {
      const peerId = (e as CustomEvent<{ peerId?: string }>).detail?.peerId || null;
      if (peerId) setDmPeerId(peerId);
      setDmOpen(true);
    };
    const onToggleDm = () => setDmOpen(v => !v);
    window.addEventListener('lwa:open-dm', onOpenDm);
    window.addEventListener('lwa:toggle-dm', onToggleDm);
    return () => {
      window.removeEventListener('lwa:open-dm', onOpenDm);
      window.removeEventListener('lwa:toggle-dm', onToggleDm);
    };
  }, []);

  if (!dmOpen) return null;
  return (
    <Suspense fallback={null}>
      <DirectMessageDrawer user={user} open={dmOpen} initialPeerId={dmPeerId} onClose={closeDm} />
    </Suspense>
  );
});

const TopBarWithTutor: React.FC<Omit<React.ComponentProps<typeof TopBar>, 'onToggleChat'>> = React.memo(props => {
  const { toggleOpen } = useTutorActions();
  return <TopBar {...props} onToggleChat={toggleOpen} />;
});

const PageFallback = <div className="page"><LoadingSpinner /></div>;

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
  const [initialSidebarOpen] = useState(readInitialSidebar);
  const [inboxUnread, setInboxUnread] = useState(0);
  const [convoUnread, setConvoUnread] = useState(0);
  const userId = user?.id;
  useEffect(() => {
    if (!userId) { setInboxUnread(0); setConvoUnread(0); return; }
    let live = true;
    const load = () => {
      db.getInboxUnread().then(r => { if (live) setInboxUnread(r.count); }).catch(() => undefined);
      db.getInboxUnread('conversation').then(r => { if (live) setConvoUnread(r.count); }).catch(() => undefined);
    };
    load();
    window.addEventListener('lwa:inbox-changed', load);
    window.addEventListener('lwa:inbox-pushed', load);
    return () => { live = false; window.removeEventListener('lwa:inbox-changed', load); window.removeEventListener('lwa:inbox-pushed', load); };
  }, [userId]);

  // The plan in the address, or the one last opened, so the tutor keeps its subject while you visit other pages.
  const planInUrl = matchPath('/plans/:planId/*', pathname)?.params.planId;
  const [lastPlan, setLastPlan] = useState<string>();
  const lessonId = matchPath('/plans/:planId/lessons/:lessonId', pathname)?.params.lessonId;
  const [lastLesson, setLastLesson] = useState<string>();
  useEffect(() => {
    if (!userId) { setLastPlan(undefined); setLastLesson(undefined); return; }
    if (planInUrl) { setLastPlan(planInUrl); setLastLesson(lessonId); }
    else if (pathname === paths.home) { setLastPlan(undefined); setLastLesson(undefined); }
  }, [userId, planInUrl, lessonId, pathname]);
  const plan = learning.plans.find(p => p.id === (planInUrl || lastPlan)) || null;
  const lesson = (plan && lessonsOf(plan).find(l => l.id === lessonId)) || null;

  const tutorLesson = lesson || (!planInUrl && plan && lessonsOf(plan).find(l => l.id === lastLesson)) || null;

  const onNotesRoute = pathname.startsWith(paths.notes);
  const onForumRoute = pathname.startsWith(paths.forum);
  const notes = useNotes(user?.id, onNotesRoute);
  const forum = useForum(user, learning.plans, onForumRoute);
  const invitations = useInvitations(user?.id, learning.refreshPlans);
  const { plans: learningPlans, ensureAllFull, openPlan, startLesson } = learning;
  const { notes: userNotes, ensureLoaded: ensureNotesLoaded, beforeLogout } = notes;
  // Hydrate full lesson bodies when visiting Notes (for HighlightsPanel excerpts).
  useEffect(() => {
    if (onNotesRoute && learningPlans.some(p => p.summary)) void ensureAllFull();
  }, [onNotesRoute, learningPlans, ensureAllFull]);
  usePageTitle(user ? pathname : '', plan, lesson, forum.post);  // signed out: just the app name
  // Top bar trail: on a lesson page, just the course title (the lesson title is already the H1 below); elsewhere the page's name.
  const name = pageName(pathname, plan, lesson, forum.post);
  const crumbs = useMemo<Crumb[]>(() => (
    planInUrl && plan
      ? [{ label: shortTitle(plan.title), to: pathname === paths.plan(plan.id) ? undefined : paths.plan(plan.id) }, ...(!lesson && modulePageName(pathname, plan) ? [{ label: modulePageName(pathname, plan)! }] : [])]
      : name ? [{ label: name }] : []
  ), [planInUrl, plan, pathname, lesson, name]);

  const goBack = useCallback(() => (key === 'default' ? navigate(paths.home) : navigate(-1)), [key, navigate]);
  const logout = auth.logout;
  const onLogout = useCallback(async () => {
    if (!await beforeLogout()) return;
    await logout();
    navigate(paths.home);
  }, [beforeLogout, logout, navigate]);
  const onViewProfile = useCallback(() => navigate(paths.profile), [navigate]);
  const onViewSettings = useCallback(() => navigate(paths.settings), [navigate]);
  const onViewAdmin = useCallback(() => navigate(paths.admin), [navigate]);
  const onViewInvitations = useCallback(() => navigate(paths.invitations), [navigate]);
  const onOpenNote = useCallback((n: { id: string }) => navigate(`${paths.notes}?note=${encodeURIComponent(n.id)}`), [navigate]);

  const onOpenSearch = useCallback(() => {
    ensureNotesLoaded();
    if (learningPlans.some(p => p.summary)) void ensureAllFull();
  }, [ensureNotesLoaded, learningPlans, ensureAllFull]);

  const searchNode = useMemo(
    () => (
      <Search
        plans={learningPlans}
        notes={userNotes}
        onOpen={onOpenSearch}
        onOpenCourse={openPlan}
        onOpenLesson={startLesson}
        onOpenNote={onOpenNote}
      />
    ),
    [learningPlans, userNotes, onOpenSearch, openPlan, startLesson, onOpenNote]
  );

  const certificate = matchPath('/certificates/:code', pathname)?.params.code;
  if (certificate) return <Suspense fallback={PageFallback}><PublicCertificate code={certificate} /></Suspense>; // public, signed in or not
  const transcript = matchPath('/transcripts/:code', pathname)?.params.code;
  if (transcript) return <Suspense fallback={PageFallback}><PublicTranscript code={transcript} signedIn={Boolean(user)} /></Suspense>; // public; the owner also gets Copy link and Withdraw
  const shared = matchPath('/shared/:token', pathname)?.params.token;
  if (shared) return <Suspense fallback={PageFallback}><SharedCourseView token={shared} user={user} onCloned={async () => { await learning.refreshPlans(); }} /></Suspense>;
  const portfolio = matchPath('/portfolio/:code', pathname)?.params.code;
  if (portfolio) return <Suspense fallback={PageFallback}><PortfolioView code={portfolio} /></Suspense>;
  if (!auth.isReady) return <div className="h-dvh" />;
  return (
    <div className="relative h-dvh w-full overflow-hidden">
      {!user ? <AuthScreens auth={auth} /> : pathname === paths.reset && user.isAdmin ? (
        <Suspense fallback={PageFallback}>
          <ResetApplication onConfirmReset={async () => { await db.clearEntireDatabase(); window.location.href = '/'; }} onCancel={onViewSettings} />
        </Suspense>
      ) : (
        <TutorProvider user={user} plan={plan} lesson={tutorLesson} pathname={pathname}>
          <SidebarProvider defaultOpen={initialSidebarOpen} onOpenChange={persistSidebar} className="h-full min-h-0">
            <Sidebar reviewsDue={(review.review?.due ?? 0) + (review.review?.flashcardsDue ?? 0)} inboxUnread={inboxUnread} weakSpots={review.review?.weak || 0} user={user} learningPlans={learning.plans} activePlan={plan} onSelectPlan={learning.openPlan} />
            <div className="flex min-w-0 flex-1 flex-col bg-background">
              <TopBarWithTutor
                user={user} crumbs={crumbs} onLogout={onLogout}
                onToggleDm={toggleDmEvent} dmUnread={convoUnread} showDmButton
                job={learning.jobs.jobs.find(j => j.status === 'running' && jobPath(j) !== pathname)} plan={plan} lesson={lesson} onSelectLesson={plan && lesson ? l => learning.startLesson(l, plan) : undefined}
                onViewProfile={onViewProfile} onViewSettings={onViewSettings} onViewAdmin={onViewAdmin}
                pendingInvitationCount={invitations.invitations.length} onViewInvitations={onViewInvitations}
                search={searchNode}
              />
              <main className="relative min-h-0 flex-1">
                <ErrorBoundary resetKey={pathname}>
                  <Suspense fallback={PageFallback}>
                    <MainView {...{ user, auth, learning, notes, forum, invitations, review, setup, plan, goBack }} />
                  </Suspense>
                </ErrorBoundary>
              </main>
            </div>
            <FloatingTutor />
            <DmHost user={user} />
            <DevModeHud user={user} />
          </SidebarProvider>
        </TutorProvider>
      )}
    </div>
  );
};

export default App;
