import React, { Suspense, useCallback } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AppUser, LearningPlan } from '../types';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { WelcomeScreen } from '../components/WelcomeScreen';
import { FinishSetup } from '../components/SetupView';
import { useTutorState } from '../components/TutorContext';
import { AiSetup } from '../hooks/useAiSetup';
import { useAuth } from '../hooks/useAuth';
import { Forum } from '../hooks/useForum';
import { Invitations } from '../hooks/useInvitations';
import { Learning } from '../hooks/useLearning';
import { Notes } from '../hooks/useNotes';
import { jobSteps, jobTitle } from '../hooks/useJobs';
import { ReviewState } from '../hooks/useReview';
import { exportBackup, importBackup } from '../lib/backup';
import * as db from '../services/db';
import { notify } from '../components/Toast';
import { paths } from '../lib/paths';
import { Notice } from './Notice';

// Lazy-load non-home routes so initial Dashboard load only downloads and parses what is rendered.
const AdminView = React.lazy(() => import('../components/AdminView').then(m => ({ default: m.AdminView })));
const ChatView = React.lazy(() => import('../components/ChatView').then(m => ({ default: m.ChatView })));
const ForumView = React.lazy(() => import('../components/ForumView').then(m => ({ default: m.ForumView })));
const InvitationsView = React.lazy(() => import('../components/InvitationsView').then(m => ({ default: m.InvitationsView })));
const InboxView = React.lazy(() => import('../components/InboxView').then(m => ({ default: m.InboxView })));
const LiveChatView = React.lazy(() => import('../components/LiveChatView').then(m => ({ default: m.LiveChatView })));
const LiveProgressView = React.lazy(() => import('../components/LiveProgressView').then(m => ({ default: m.LiveProgressView })));
const NotesView = React.lazy(() => import('../components/NotesView').then(m => ({ default: m.NotesView })));
const ProfileView = React.lazy(() => import('../components/ProfileView').then(m => ({ default: m.ProfileView })));
const SettingsView = React.lazy(() => import('../components/SettingsView').then(m => ({ default: m.SettingsView })));
const IssueTranscript = React.lazy(() => import('../components/IssueTranscript').then(m => ({ default: m.IssueTranscript })));
const StartPlan = React.lazy(() => import('../components/StartPlan').then(m => ({ default: m.StartPlan })));
const ReviewView = React.lazy(() => import('../components/ReviewView').then(m => ({ default: m.ReviewView })));
const WeakSpotsView = React.lazy(() => import('../components/WeakSpotsView').then(m => ({ default: m.WeakSpotsView })));
const KnowledgeGraphView = React.lazy(() => import('../components/KnowledgeGraphView').then(m => ({ default: m.KnowledgeGraphView })));
const AnalyticsView = React.lazy(() => import('../components/AnalyticsView').then(m => ({ default: m.AnalyticsView })));
const StudyPlannerView = React.lazy(() => import('../components/StudyPlannerView').then(m => ({ default: m.StudyPlannerView })));
const ProjectsLibraryView = React.lazy(() => import('../components/ProjectsLibraryView').then(m => ({ default: m.ProjectsLibraryView })));
const PodcastsLibraryView = React.lazy(() => import('../components/PodcastsLibraryView').then(m => ({ default: m.PodcastsLibraryView })));
const ScormCoursesView = React.lazy(() => import('../components/ScormCoursesView').then(m => ({ default: m.ScormCoursesView })));
const SetupView = React.lazy(() => import('../components/SetupView').then(m => ({ default: m.SetupView })));
const SampleCourseView = React.lazy(() => import('../components/SampleCourseView').then(m => ({ default: m.SampleCourseView })));
const HelpDeskView = React.lazy(() => import('../components/HelpDesk').then(m => ({ default: m.HelpDeskView })));
const HelpReportView = React.lazy(() => import('../components/HelpDesk').then(m => ({ default: m.HelpReportView })));
const ForumPostPage = React.lazy(() => import('./ForumPostPage').then(m => ({ default: m.ForumPostPage })));
const NewPlan = React.lazy(() => import('./NewPlan').then(m => ({ default: m.NewPlan })));
const PlanLayout = React.lazy(() => import('./PlanPages').then(m => ({ default: m.PlanLayout })));
const PlanPage = React.lazy(() => import('./PlanPages').then(m => ({ default: m.PlanPage })));
const LessonPage = React.lazy(() => import('./PlanPages').then(m => ({ default: m.LessonPage })));
const QuizPage = React.lazy(() => import('./PlanPages').then(m => ({ default: m.QuizPage })));
const ResultsPage = React.lazy(() => import('./PlanPages').then(m => ({ default: m.ResultsPage })));
const ProjectPage = React.lazy(() => import('./PlanPages').then(m => ({ default: m.ProjectPage })));
const BookPage = React.lazy(() => import('./PlanPages').then(m => ({ default: m.BookPage })));
const MyCertificatePage = React.lazy(() => import('./PlanPages').then(m => ({ default: m.MyCertificatePage })));

const RouteFallback = <div className="page"><LoadingSpinner /></div>;

const TutorRoute: React.FC<{ onBack: () => void; activePlan: LearningPlan | null }> = ({ onBack, activePlan }) => {
  const tutor = useTutorState();
  return (
    <ChatView
      subject={tutor.subject}
      messages={tutor.messages}
      isSending={tutor.isSending}
      onSendMessage={tutor.send}
      onReset={tutor.reset}
      onBack={onBack}
      activePlan={activePlan}
    />
  );
};

interface Props {
  user: AppUser;
  auth: ReturnType<typeof useAuth>;
  learning: Learning;
  notes: Notes;
  forum: Forum;
  invitations: Invitations;
  review: ReviewState;
  setup: AiSetup; // admins: whether the Claude key still has to be added
  plan: LearningPlan | null; // what the tutor is helping with
  goBack: () => void;
}

// Matches addresses to pages. No logic of its own.
export const MainView: React.FC<Props> = React.memo(({ user, auth, learning, notes, forum, invitations, review, setup, plan, goBack }) => {
  const navigate = useNavigate();
  // Back goes to a fixed place, not to the page opened before (which could be anything, Inbox say). The tutor, opened
  // from a lesson, still goes back to it.
  const toHome = useCallback(() => navigate(paths.home), [navigate]);
  const toInbox = useCallback(() => navigate(paths.inbox), [navigate]);
  const { pathname } = useLocation();
  const job = learning.jobs.at(pathname);
  if (job) {
    return (
      <Suspense fallback={RouteFallback}>
        <LiveProgressView title={jobTitle(job)} steps={jobSteps(job)} error={job.error || ''} onBack={() => learning.jobs.dismiss(job)} />
      </Suspense>
    );
  }

  // An admin of a new site is taken to add the Claude key, unless they said "Do this later".
  const home = user.isAdmin && setup.needsKey && !setup.later ? <Navigate to={paths.setup} replace />
    : !learning.isLoaded || (user.isAdmin && setup.needsKey === null && !setup.later) ? <div className="page"><LoadingSpinner /></div>
    : learning.loadError && !learning.plans.length ? <Notice title="Your plans could not be loaded" text={learning.loadError} action="Try again" onAction={learning.refreshPlans} />
    : <WelcomeScreen user={user} review={review.review} learningPlans={learning.plans} onCreatePlan={learning.setUpPlan} onCopyCourse={learning.copySharedCourse} onSelectPlan={learning.openPlan} onGenerateLessons={learning.writeLessons} onResumeLesson={learning.startLesson} onStartQuiz={learning.startQuiz}
      onImportCourse={async file => {
        try {
          const data = JSON.parse(await file.text());
          const { planId } = await db.importCourse(data);
          await learning.refreshPlans();
          notify('Course imported.');
          navigate(paths.plan(planId));
        } catch (err: any) {
          notify(err?.message || 'Could not import that course file.');
        }
      }}
      notice={user.isAdmin && setup.needsKey ? <FinishSetup onOpen={() => navigate(paths.setup)} /> : undefined} />;

  return (
    <Suspense fallback={RouteFallback}>
      <Routes>
        <Route path={paths.home} element={home} />
        <Route path="/start" element={<StartPlan onCreate={learning.createPlan} onBack={toHome} showCosts={Boolean(user.isAdmin)} />} />
        <Route path="/new/:id" element={<NewPlan learning={learning} />} />
        <Route path={paths.login} element={<Navigate to={paths.home} replace />} />
        <Route path={paths.register} element={<Navigate to={paths.home} replace />} />
        <Route path="/plans/:planId" element={<PlanLayout user={user} learning={learning} />}>
          <Route index element={<PlanPage />} />
          <Route path="lessons/:lessonId" element={<LessonPage />} />
          <Route path="modules/:moduleId/quiz" element={<QuizPage />} />
          <Route path="modules/:moduleId/results" element={<ResultsPage />} />
          <Route path="modules/:moduleId/project" element={<ProjectPage />} />
          <Route path="book" element={<BookPage />} />
          <Route path="certificate" element={<MyCertificatePage />} />
        </Route>
        <Route path={paths.review} element={<ReviewView onChange={review.refresh} />} />
        <Route path={paths.projects} element={<ProjectsLibraryView onBack={toHome} />} />
        <Route path={paths.podcasts} element={<PodcastsLibraryView plans={learning.plans} onBack={toHome} />} />
        <Route path={paths.scormCourses} element={<ScormCoursesView user={user} onBack={toHome} />} />
        <Route path={paths.marketplace} element={<Navigate to={paths.home} replace />} />
        <Route path={paths.inbox} element={<InboxView user={user} learningPlans={learning.plans} onBack={toHome} />} />
        <Route path="/inbox/:id" element={<InboxView user={user} learningPlans={learning.plans} onBack={toInbox} />} />
        <Route path={paths.weakSpots} element={<WeakSpotsView />} />
        <Route path={paths.knowledgeMap} element={<KnowledgeGraphView onBack={toHome} />} />
        <Route path={paths.analytics} element={<AnalyticsView onBack={toHome} />} />
        <Route path={paths.planner} element={<StudyPlannerView onBack={toHome} />} />
        <Route path={paths.notes} element={notes.loadError
          ? <Notice title="Your notes could not be loaded" text={notes.loadError} action="Try again" onAction={notes.ensureLoaded} />
          : notes.loaded ? <NotesView notebook={notes} onBack={toHome} plans={learning.plans} /> : RouteFallback} />
        <Route path={paths.forum} element={<ForumView posts={forum.posts} onAddPost={forum.addPost} onViewPost={p => navigate(paths.post(p.id))} onBack={() => navigate(paths.home)} />} />
        <Route path="/forum/:postId" element={<ForumPostPage user={user} forum={forum} learning={learning} />} />
        <Route path={paths.liveChat} element={<LiveChatView user={user} onBack={toHome} />} />
        <Route path={paths.tutor} element={<TutorRoute onBack={goBack} activePlan={plan} />} />
        <Route path={paths.invitations} element={<InvitationsView invitations={invitations.invitations} onRespond={invitations.respond} onBack={toHome} />} />
        <Route path={paths.helpDesk} element={<HelpDeskView onBack={toHome} />} />
        <Route path="/help-desk/:reportId" element={<HelpReportView />} />
        <Route path={paths.profile} element={<ProfileView user={user} learningPlans={learning.plans} onSave={auth.updateUser} onBack={toHome} />} />
        <Route path={paths.settings} element={<SettingsView user={user} learningPlans={learning.plans} onBack={toHome} onDeleteAllPlans={learning.deleteAllPlans} onDeletePlan={learning.deletePlan} onExportData={() => exportBackup(user.id)} onImportData={file => importBackup(user.id, file)} onClearDatabase={() => navigate(paths.reset)} onUpdateUser={auth.updateUser} />} />
        <Route path={paths.issueTranscript} element={<IssueTranscript onBack={() => navigate(paths.settings)} />} />
        <Route path={paths.admin} element={user.isAdmin ? <AdminView user={user} onBack={toHome} onKeyChange={setup.saved} /> : <Navigate to={paths.home} replace />} />
        <Route path={paths.sample} element={<SampleCourseView userId={user.id} plans={learning.plans} isLoaded={learning.isLoaded} onAdd={learning.addSample} onRefresh={learning.refreshPlans} onOpen={learning.openPlan} onBack={toHome} />} />
        <Route path={paths.setup} element={user.isAdmin ? <SetupView setup={setup} onLater={() => { setup.setLater(); navigate(paths.home); }} onStart={() => navigate(paths.home)} onInvite={() => navigate(paths.admin)} /> : <Navigate to={paths.home} replace />} />
        <Route path="*" element={<Notice title="Page not found" text="Nothing lives at this address." />} />
      </Routes>
    </Suspense>
  );
});
