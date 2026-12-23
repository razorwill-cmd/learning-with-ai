import React, { Suspense, useEffect, useState } from 'react';
import { Navigate, Outlet, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { AppUser, LearningPlan, Module } from '../types';
import * as db from '../services/db';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { QuickReview } from '../components/QuickReview';
import { Learning } from '../hooks/useLearning';
import { useLessonStream } from '../hooks/useLessonStream';
import { isUnlocked, lessonsOf, quizReady } from '../lib/progress';
import { rememberActivity } from '../lib/lastActivity';
import { paths } from '../lib/paths';
import { Notice } from './Notice';

const LearningPlanView = React.lazy(() => import('../components/LearningPlanView').then(m => ({ default: m.LearningPlanView })));
const LessonView = React.lazy(() => import('../components/LessonView').then(m => ({ default: m.LessonView })));
const QuizResultsView = React.lazy(() => import('../components/QuizResultsView').then(m => ({ default: m.QuizResultsView })));
const QuizView = React.lazy(() => import('../components/QuizView').then(m => ({ default: m.QuizView })));
const ProjectView = React.lazy(() => import('../components/ProjectView').then(m => ({ default: m.ProjectView })));
const CourseBook = React.lazy(() => import('../components/CourseBook').then(m => ({ default: m.CourseBook })));
const CertificatePage = React.lazy(() => import('../components/Certificate').then(m => ({ default: m.CertificatePage })));

const PlanFallback = <div className="page"><LoadingSpinner /></div>;

interface Context { plan: LearningPlan; user: AppUser; learning: Learning }

// Finds the plan named in the address, for every page below it.
export const PlanLayout: React.FC<{ user: AppUser; learning: Learning }> = ({ user, learning }) => {
  const { planId } = useParams();
  const plan = learning.plans.find(p => p.id === planId);
  const { ensurePlan, planError } = learning;
  useEffect(() => {
    if (plan?.summary) void ensurePlan(plan.id);
  }, [plan?.id, plan?.summary, ensurePlan]);
  if (plan?.summary && planError?.id === plan.id) {
    return <Notice title="Your course could not be loaded" text={planError.message} action="Try again" onAction={() => void ensurePlan(plan.id)} />;
  }
  if (plan) return <Outlet context={{ plan, user, learning } satisfies Context} />;
  if (!learning.isLoaded) return <div className="page"><LoadingSpinner /></div>;
  if (learning.loadError) return <Notice title="Your plans could not be loaded" text={learning.loadError} action="Try again" onAction={learning.refreshPlans} />;
  return <Notice title="Plan not found" text="It may have been deleted, or it belongs to someone else." />;
};

const useModule = (): (Context & { module?: Module; open: boolean }) => {
  const ctx = useOutletContext<Context>();
  const { moduleId } = useParams();
  const i = ctx.plan.modules.findIndex(m => m.id === moduleId);
  return { ...ctx, module: ctx.plan.modules[i], open: i >= 0 && isUnlocked(ctx.plan, i) };
};

// While a page is open, prepares the step after it. Asks once per page.
const PrepareAhead: React.FC<{ learning: Learning; plan: LearningPlan; lessonId?: string; moduleId?: string }> = ({ learning, plan, lessonId, moduleId }) => {
  const { ahead } = learning.jobs;
  useEffect(() => { if (plan.autoWrite) ahead(plan.id, lessonId ? { lessonId } : { moduleId }); }, [ahead, plan.id, plan.autoWrite, lessonId, moduleId]);
  return null;
};

export const MyCertificatePage: React.FC = () => {
  const { plan } = useOutletContext<Context>();
  const navigate = useNavigate();
  return <Suspense fallback={PlanFallback}><CertificatePage planId={plan.id} eligible={plan.modules.length > 0 && plan.modules.every(m => m.quizPassed)} onBack={() => navigate(paths.plan(plan.id))} /></Suspense>;
};

export const BookPage: React.FC = () => {
  const { plan, user } = useOutletContext<Context>();
  const navigate = useNavigate();
  if (plan.summary) return PlanFallback;
  return <Suspense fallback={PlanFallback}><CourseBook plan={plan} user={user} onBack={() => navigate(paths.plan(plan.id))} /></Suspense>;
};

export const ProjectPage: React.FC = () => {
  const { plan, module, open } = useModule();
  const navigate = useNavigate();
  const toPlan = () => navigate(paths.plan(plan.id));
  if (!module) return <Notice title="Module not found" text="It may have been removed from this plan." action="Open the plan" onAction={toPlan} />;
  if (!open) return <Notice title="This module is locked" text="Pass the earlier module's quiz to open it." action="Open the plan" onAction={toPlan} />;
  return <Suspense fallback={PlanFallback}><ProjectView planId={plan.id} moduleId={module.id} moduleTitle={module.title} onBack={toPlan} /></Suspense>;
};

export const PlanPage: React.FC = () => {
  const { plan, user, learning } = useOutletContext<Context>();
  return <Suspense fallback={PlanFallback}><LearningPlanView key={plan.id} plan={plan} user={user} onStartLesson={l => learning.startLesson(l, plan)} onStartModuleQuiz={m => learning.startQuiz(m, plan)} onGenerateLessons={m => learning.writeLessons(m, plan)} onSettings={s => learning.saveSettings(plan, s)} onRefresh={() => learning.refreshPlans()} /></Suspense>;
};

export const LessonPage: React.FC = () => {
  const { plan, user, learning } = useOutletContext<Context>();
  const navigate = useNavigate();
  const { lessonId } = useParams();
  const lesson = lessonsOf(plan).find(l => l.id === lessonId);
  const i = plan.modules.findIndex(m => m.lessons?.some(l => l.id === lessonId));
  const toPlan = () => navigate(paths.plan(plan.id));
  const unlocked = Boolean(lesson) && isUnlocked(plan, i);
  const hasContent = Boolean(lesson?.contentParts?.length);
  const readingId = hasContent && unlocked && lesson ? lesson.id : undefined;

  const stream = useLessonStream({
    planId: plan.id,
    lessonId: lesson?.id || '',
    onComplete: () => learning.reloadPlan(plan.id),
  });

  // Automatically start streaming when opening an unlocked, unwritten lesson.
  const needsGeneration = unlocked && !plan.summary && !hasContent;
  useEffect(() => {
    if (needsGeneration && stream.state === 'idle') {
      stream.start({ refresh: false });
    }
  }, [needsGeneration, stream.state, stream.start]);

  useEffect(() => {
    if (readingId) rememberActivity(user.id, plan.id, readingId);
  }, [user.id, plan.id, readingId]);
  // The quick review's questions are written while the lesson is read. Without them it just ends.
  const toPrepare = lesson?.completed ? undefined : readingId;
  useEffect(() => {
    if (toPrepare) db.prepareQuickReview(plan.id, toPrepare).catch(() => undefined);
  }, [plan.id, toPrepare]);
  const [quick, setQuick] = useState<{ lessonId: string; questions: db.QuickQuestion[]; onDone: () => void } | null>(null);
  const quickRef = React.useRef<{ lessonId: string; questions: db.QuickQuestion[]; onDone: () => void } | null>(null);
  useEffect(() => () => {
    // Resolve any pending quick-review promise on unmount or lesson switch so completeLesson never hangs.
    quickRef.current?.onDone();
  }, [lessonId]); // left with Back: gone, and nothing more happens
  if (!lesson) return <Notice title="Lesson not found" text="It may have been removed from this plan." action="Open the plan" onAction={toPlan} />;
  if (!unlocked) return <Notice title="This lesson is locked" text="Pass the earlier module's quiz to open it." action="Open the plan" onAction={toPlan} />;
  if (plan.summary) return PlanFallback;
  const siblings = plan.modules[i].lessons;
  const next = siblings[siblings.findIndex(l => l.id === lesson.id) + 1];
  const { jobs } = learning;
  const waitingFor = next ? jobs.doing('content', next.id) : jobs.doing('quiz', plan.modules[i].id);
  const checkJob = jobs.jobs.find(j => j.kind === 'exercises' && j.targetId === lesson.id);
  return (
    <>
      {hasContent && !stream.isActive && !next && <PrepareAhead learning={learning} plan={plan} lessonId={lesson.id} />}
      <Suspense fallback={PlanFallback}>
        <LessonView
          key={lesson.id}
          plan={plan}
          lesson={lesson}
          model={user.model}
          stream={stream}
          onBackToPlan={toPlan}
          onCompleteLesson={async l => {
            await learning.completeLesson(l, plan, questions => new Promise<void>(done => {
              let settled = false;
              const finish = () => { if (settled) return; settled = true; quickRef.current = null; setQuick(null); done(); };
              const entry = { lessonId: l.id, questions, onDone: finish };
              quickRef.current = entry;
              setQuick(entry);
            }));
          }}
          onSelectLesson={l => learning.startLesson(l, plan)}
          onGenerateExercises={learning.writeExercises}
          checkJob={checkJob && { step: jobs.doing('exercises', lesson.id), error: checkJob.error }}
          onRetryCheck={() => { learning.writeExercises(lesson, plan); }}
          isOwner={plan.ownerId === user.id}
          waitingFor={waitingFor}
          onUpdate={async () => {
            if (await learning.confirmRewriteLesson()) {
              stream.start({ refresh: true });
            }
          }}
          onRestore={() => learning.restoreLesson(lesson, plan)}
          onTakeQuiz={() => {
            const m = plan.modules.find(x => x.lessons?.some(l => l.id === lesson.id));
            if (m) learning.startQuiz(m, plan);
          }}
        />
      </Suspense>
      {quick?.lessonId === lesson.id && <QuickReview planId={plan.id} {...quick} />}
    </>
  );
};

export const QuizPage: React.FC = () => {
  const { plan, learning, module, open } = useModule();
  const navigate = useNavigate();
  const toPlan = () => navigate(paths.plan(plan.id));
  if (!module) return <Notice title="Quiz not found" text="This module is not part of the plan." action="Open the plan" onAction={toPlan} />;
  const ready = open && quizReady(module);
  if (!ready) return <Notice title="This quiz is locked" text="Finish every lesson in the module first." action="Open the plan" onAction={toPlan} />;
  if (plan.summary && (module.quizCount ?? 0) > 0) return PlanFallback;
  if (!module.quiz?.length) return <Notice title={module.title} text="This quiz hasn't been written yet." action="Write the quiz" onAction={() => learning.startQuiz(module, plan)} />;
  return <><PrepareAhead learning={learning} plan={plan} moduleId={module.id} /><Suspense fallback={PlanFallback}><QuizView key={module.id} module={module} onQuizComplete={async (_score, _passed, answers) => { await learning.finishQuiz(module, plan, answers); }} onBackToPlan={toPlan} /></Suspense></>;
};

export const ResultsPage: React.FC = () => {
  const { plan, learning, module } = useModule();
  const navigate = useNavigate();
  const given = module && learning.answers[module.id];
  useEffect(() => { document.querySelector('main .page')?.scrollTo(0, 0); }, []);
  if (!module || !given) return <Navigate to={paths.plan(plan.id)} replace />;
  const after = plan.modules[plan.modules.findIndex(m => m.id === module.id) + 1];
  const waitingFor = learning.jobs.doing('lessons', after?.id) || learning.jobs.doing('content', after?.lessons[0]?.id);
  return <Suspense fallback={PlanFallback}><QuizResultsView hasNextModule={Boolean(after)} waitingFor={waitingFor} module={module} userAnswers={given} onContinue={() => learning.continueAfterQuiz(module, plan)} onRetakeQuiz={() => navigate(paths.quiz(plan.id, module.id), { replace: true })} onBackToPlan={() => navigate(paths.plan(plan.id))} /></Suspense>;
};
