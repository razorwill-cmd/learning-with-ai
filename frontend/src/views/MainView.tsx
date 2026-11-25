import React from 'react';
import { AppUser } from '../types';
import { AdminView } from '../components/AdminView';
import { ChatView } from '../components/ChatView';
import { ForumPostView } from '../components/ForumPostView';
import { ForumView } from '../components/ForumView';
import { InvitationsView } from '../components/InvitationsView';
import { LearningPlanView } from '../components/LearningPlanView';
import { LessonView } from '../components/LessonView';
import { LiveChatView } from '../components/LiveChatView';
import { LiveProgressView } from '../components/LiveProgressView';
import { NotesView } from '../components/NotesView';
import { ProfileView } from '../components/ProfileView';
import { QuizResultsView } from '../components/QuizResultsView';
import { QuizView } from '../components/QuizView';
import { SettingsView } from '../components/SettingsView';
import { WelcomeScreen } from '../components/WelcomeScreen';
import { useAuth } from '../hooks/useAuth';
import { Forum } from '../hooks/useForum';
import { Invitations } from '../hooks/useInvitations';
import { Learning } from '../hooks/useLearning';
import { Navigation } from '../hooks/useNavigation';
import { Notes } from '../hooks/useNotes';
import { Progress } from '../hooks/useProgress';
import { Tutor } from '../hooks/useTutor';
import { exportBackup, importBackup } from '../lib/backup';

interface Props {
  user: AppUser;
  auth: ReturnType<typeof useAuth>;
  nav: Navigation;
  progress: Progress;
  learning: Learning;
  tutor: Tutor;
  notes: Notes;
  forum: Forum;
  invitations: Invitations;
}

// Decides which page to show. No logic of its own.
export const MainView: React.FC<Props> = ({ user, auth, nav, progress, learning, tutor, notes, forum, invitations }) => {
  const { plans, plan, lesson, quizModule } = learning;
  const home = <WelcomeScreen user={user} learningPlans={plans} onCreatePlan={learning.createPlan} onSelectPlan={learning.openPlan} onGenerateLessons={learning.writeLessons} onResumeLesson={learning.startLesson} />;

  switch (nav.view) {
    case 'SHOWING_PROGRESS':
      return <LiveProgressView title={progress.title} steps={progress.steps} error={progress.error} onBack={nav.back} />;
    case 'VIEWING_PLAN':
      return plan ? <LearningPlanView plan={plan} user={user} onStartLesson={l => learning.startLesson(l, plan)} onStartModuleQuiz={m => learning.startQuiz(m, plan)} onGenerateLessons={m => learning.writeLessons(m, plan)} onInviteUser={learning.inviteUser} /> : home;
    case 'VIEWING_LESSON':
      return plan && lesson ? <LessonView plan={plan} lesson={lesson} model={user.model} onBackToPlan={learning.backToPlan} onCompleteLesson={learning.completeLesson} onSelectLesson={l => learning.startLesson(l, plan)} onGenerateExercises={learning.writeExercises} /> : home;
    case 'TAKING_QUIZ':
      return quizModule ? <QuizView key={quizModule.title} module={quizModule} onQuizComplete={learning.finishQuiz} onBackToPlan={learning.backToPlan} /> : home;
    case 'VIEWING_QUIZ_RESULTS':
      return quizModule ? <QuizResultsView module={quizModule} userAnswers={learning.quizAnswers} onContinue={learning.continueAfterQuiz} onRetakeQuiz={learning.retakeQuiz} onBackToPlan={learning.backToPlan} /> : home;
    case 'VIEWING_CHAT':
      return <ChatView messages={tutor.messages} isSending={tutor.isSending} onSendMessage={tutor.send} onBack={nav.back} activePlan={plan} activeLesson={lesson} />;
    case 'VIEWING_NOTES':
      return <NotesView notes={notes.notes} onAddNote={notes.add} onUpdateNote={notes.update} onDeleteNote={notes.remove} onBack={nav.back} />;
    case 'VIEWING_FORUM':
      return <ForumView posts={forum.posts} onAddPost={forum.addPost} onViewPost={p => { forum.open(p); nav.setView('VIEWING_FORUM_POST'); }} onBack={nav.back} />;
    case 'VIEWING_FORUM_POST':
      return forum.post ? <ForumPostView key={forum.post.id} user={user} post={forum.post} comments={forum.comments} learningPlans={plans} onAddComment={forum.addComment} onVoteOnPost={forum.votePost} onVoteOnComment={forum.voteComment} onCreatePlan={learning.createPlan} onBack={() => nav.setView('VIEWING_FORUM')} onSetPlanOfTheWeek={forum.featurePlan} /> : home;
    case 'VIEWING_INVITATIONS':
      return <InvitationsView invitations={invitations.invitations} onRespond={invitations.respond} onBack={nav.back} />;
    case 'VIEWING_LIVE_CHAT':
      return <LiveChatView user={user} onBack={nav.back} />;
    case 'VIEWING_PROFILE':
      return <ProfileView user={user} learningPlans={plans} onSave={auth.updateUser} onBack={nav.back} />;
    case 'VIEWING_SETTINGS':
      return <SettingsView user={user} learningPlans={plans} onBack={nav.back} onDeleteAllPlans={learning.deleteAllPlans} onDeletePlan={learning.deletePlan} onExportData={() => exportBackup(user.id)} onImportData={file => importBackup(user.id, file)} onClearDatabase={() => auth.changeAuthView('RESET')} />;
    case 'VIEWING_ADMIN':
      return user.isAdmin ? <AdminView user={user} onBack={nav.back} /> : home;
    default:
      return home;
  }
};
