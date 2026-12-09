import React from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AppUser, LearningPlan } from '../types';
import { AdminView } from '../components/AdminView';
import { ChatView } from '../components/ChatView';
import { ForumView } from '../components/ForumView';
import { InvitationsView } from '../components/InvitationsView';
import { InboxView } from '../components/InboxView';
import { LiveChatView } from '../components/LiveChatView';
import { LiveProgressView } from '../components/LiveProgressView';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { NotesView } from '../components/NotesView';
import { ProfileView } from '../components/ProfileView';
import { SettingsView } from '../components/SettingsView';
import { IssueTranscript } from '../components/IssueTranscript';
import { StartPlan } from '../components/StartPlan';
import { ReviewView } from '../components/ReviewView';
import { WeakSpotsView } from '../components/WeakSpotsView';
import { KnowledgeGraphView } from '../components/KnowledgeGraphView';
import { AnalyticsView } from '../components/AnalyticsView';
import { StudyPlannerView } from '../components/StudyPlannerView';
import { ProjectsLibraryView } from '../components/ProjectsLibraryView';
import { PodcastsLibraryView } from '../components/PodcastsLibraryView';
import { ScormCoursesView } from '../components/ScormCoursesView';
import { WelcomeScreen } from '../components/WelcomeScreen';
import { FinishSetup, SetupView } from '../components/SetupView';
import { SampleCourseView } from '../components/SampleCourseView';
import { HelpDeskView, HelpReportView } from '../components/HelpDesk';
import { AiSetup } from '../hooks/useAiSetup';
import { useAuth } from '../hooks/useAuth';
import { Forum } from '../hooks/useForum';
import { Invitations } from '../hooks/useInvitations';
import { Learning } from '../hooks/useLearning';
import { Notes } from '../hooks/useNotes';
import { jobSteps, jobTitle } from '../hooks/useJobs';
import { ReviewState } from '../hooks/useReview';
import { Tutor } from '../hooks/useTutor';
import { exportBackup, importBackup } from '../lib/backup';
import * as db from '../services/db';
import { notify } from '../components/Toast';
import { paths } from '../lib/paths';
import { ForumPostPage } from './ForumPostPage';
import { NewPlan } from './NewPlan';
import { Notice } from './Notice';
import { LessonPage, PlanLayout, PlanPage, QuizPage, ResultsPage, ProjectPage, BookPage, MyCertificatePage } from './PlanPages';

interface Props {
  user: AppUser;
  auth: ReturnType<typeof useAuth>;
  learning: Learning;
  tutor: Tutor;
  notes: Notes;
  forum: Forum;
  invitations: Invitations;
  review: ReviewState;
  setup: AiSetup; // admins: whether the Claude key still has to be added
  plan: LearningPlan | null; // what the tutor is helping with
  goBack: () => void;
}

// Matches addresses to pages. No logic of its own.
export const MainView: React.FC<Props> = ({ user, auth, learning, tutor, notes, forum, invitations, review, setup, plan, goBack }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const job = learning.jobs.at(pathname);
  if (job) return <LiveProgressView title={jobTitle(job)} steps={jobSteps(job)} error={job.error || ''} onBack={() => learning.jobs.dismiss(job)} />;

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
    <Routes>
      <Route path={paths.home} element={home} />
      <Route path="/start" element={<StartPlan onCreate={learning.createPlan} onBack={goBack} showCosts={Boolean(user.isAdmin)} />} />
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
      <Route path={paths.review} element={<ReviewView onChange={review.refresh} onBack={goBack} />} />
      <Route path={paths.projects} element={<ProjectsLibraryView onBack={goBack} />} />
      <Route path={paths.podcasts} element={<PodcastsLibraryView plans={learning.plans} onBack={goBack} />} />
      <Route path={paths.scormCourses} element={<ScormCoursesView user={user} onBack={goBack} />} />
      <Route path={paths.marketplace} element={<Navigate to={paths.home} replace />} />
      <Route path={paths.inbox} element={<InboxView user={user} learningPlans={learning.plans} onBack={goBack} />} />
      <Route path="/inbox/:id" element={<InboxView user={user} learningPlans={learning.plans} onBack={goBack} />} />
      <Route path={paths.weakSpots} element={<WeakSpotsView onBack={goBack} />} />
      <Route path={paths.knowledgeMap} element={<KnowledgeGraphView onBack={goBack} />} />
      <Route path={paths.analytics} element={<AnalyticsView onBack={goBack} />} />
      <Route path={paths.planner} element={<StudyPlannerView plans={learning.plans} onBack={goBack} />} />
      <Route path={paths.notes} element={<NotesView notes={notes.notes} onAddNote={notes.add} onUpdateNote={notes.update} onDeleteNote={notes.remove} onBack={goBack} plans={learning.plans} />} />
      <Route path={paths.forum} element={<ForumView posts={forum.posts} onAddPost={forum.addPost} onViewPost={p => navigate(paths.post(p.id))} onBack={() => navigate(paths.home)} />} />
      <Route path="/forum/:postId" element={<ForumPostPage user={user} forum={forum} learning={learning} />} />
      <Route path={paths.liveChat} element={<LiveChatView user={user} onBack={goBack} />} />
      <Route path={paths.tutor} element={<ChatView subject={tutor.subject} messages={tutor.messages} isSending={tutor.isSending} onSendMessage={tutor.send} onReset={tutor.reset} onBack={goBack} activePlan={plan} />} />
      <Route path={paths.invitations} element={<InvitationsView invitations={invitations.invitations} onRespond={invitations.respond} onBack={goBack} />} />
      <Route path={paths.helpDesk} element={<HelpDeskView onBack={goBack} />} />
      <Route path="/help-desk/:reportId" element={<HelpReportView />} />
      <Route path={paths.profile} element={<ProfileView user={user} learningPlans={learning.plans} onSave={auth.updateUser} onBack={goBack} />} />
      <Route path={paths.settings} element={<SettingsView user={user} learningPlans={learning.plans} onBack={goBack} onDeleteAllPlans={learning.deleteAllPlans} onDeletePlan={learning.deletePlan} onExportData={() => exportBackup(user.id)} onImportData={file => importBackup(user.id, file)} onClearDatabase={() => navigate(paths.reset)} onUpdateUser={auth.updateUser} />} />
      <Route path={paths.issueTranscript} element={<IssueTranscript onBack={() => navigate(paths.settings)} />} />
      <Route path={paths.admin} element={user.isAdmin ? <AdminView user={user} onBack={goBack} onKeyChange={setup.saved} /> : <Navigate to={paths.home} replace />} />
      <Route path={paths.sample} element={<SampleCourseView userId={user.id} plans={learning.plans} isLoaded={learning.isLoaded} onAdd={learning.addSample} onRefresh={learning.refreshPlans} onOpen={learning.openPlan} onBack={goBack} />} />
      <Route path={paths.setup} element={user.isAdmin ? <SetupView setup={setup} onLater={() => { setup.setLater(); navigate(paths.home); }} onStart={() => navigate(paths.home)} onInvite={() => navigate(paths.admin)} /> : <Navigate to={paths.home} replace />} />
      <Route path="*" element={<Notice title="Page not found" text="Nothing lives at this address." />} />
    </Routes>
  );
};
