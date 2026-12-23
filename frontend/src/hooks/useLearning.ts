import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppUser, LearningPlan, Lesson, Module, PlanPreferences } from '../types';
import * as db from '../services/db';
import { attempt, messageOf } from '../lib/attempt';
import { paths } from '../lib/paths';
import { quizReady, shortTitle } from '../lib/progress';
import { useConfirm } from '../components/Confirm';
import { notify } from '../components/Toast';
import { exportBackup } from '../lib/backup';
import { rememberActivity } from '../lib/lastActivity';
import { useJobs } from './useJobs';

// Plans, lessons and quizzes: everything about studying a course.
export const useLearning = (user: AppUser | null, onQuizTaken: () => void) => {
  const confirm = useConfirm();
  const [plans, setPlans] = useState<LearningPlan[]>([]);
  const [isLoaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [planError, setPlanError] = useState<{ id: string; message: string } | null>(null);
  const [answers, setAnswers] = useState<Record<string, number[]>>({}); // latest quiz answers, by module id
  const navigate = useNavigate();
  const userId = user?.id;
  const latestUser = useRef(userId);
  latestUser.current = userId;
  const inflightPlan = useRef(new Map<string, Promise<LearningPlan | null>>());
  const inflightAll = useRef<Promise<void> | null>(null);
  const listRequest = useRef(0);

  const put = useCallback((fresh: LearningPlan) => setPlans(prev => (prev.some(p => p.id === fresh.id) ? prev.map(p => (p.id === fresh.id ? fresh : p)) : [...prev, fresh])), []);
  const reload = useCallback(async (planId: string): Promise<LearningPlan> => {
    const owner = latestUser.current;
    const fresh = await db.getPlanById(planId);
    if (!fresh) throw new Error('That plan is no longer available.');
    if (latestUser.current === owner) put(fresh); // ignore answers for a previous account
    return fresh;
  }, [put]);

  // Deduplicated on-demand hydration when a plan was loaded as a lightweight summary.
  const ensurePlan = useCallback((planId: string): Promise<LearningPlan | null> => {
    const existing = inflightPlan.current.get(planId);
    if (existing) return existing;
    setPlanError(null);
    const p = reload(planId)
      .catch(error => {
        if (inflightPlan.current.get(planId) === p) {
          setPlanError({ id: planId, message: messageOf(error, 'Please try again.') });
        }
        return null;
      })
      .finally(() => { if (inflightPlan.current.get(planId) === p) inflightPlan.current.delete(planId); });
    inflightPlan.current.set(planId, p);
    return p;
  }, [reload]);

  // Hydrate all plans with full lesson bodies (used when opening full-text Search or Highlights).
  const ensureAllFull = useCallback((): Promise<void> => {
    const owner = latestUser.current;
    if (!owner) return Promise.resolve();
    if (inflightAll.current) return inflightAll.current;
    const p = db.getPlansForUser(owner, false)
      .then(fresh => {
        if (latestUser.current !== owner || inflightAll.current !== p) return;
        // An older search response must not undo a grade, restore a deleted plan or drop a new one.
        const full = new Map(fresh.map(plan => [plan.id, plan]));
        setPlans(prev => prev.some(plan => plan.summary && full.has(plan.id))
          ? prev.map(plan => plan.summary ? full.get(plan.id) ?? plan : plan)
          : prev);
      })
      .catch(() => undefined)
      .finally(() => { if (inflightAll.current === p) inflightAll.current = null; });
    inflightAll.current = p;
    return p;
  }, []);

  const jobs = useJobs(userId, reload);

  const refreshPlans = useCallback(async () => {
    if (!userId) return;
    const request = ++listRequest.current;
    try {
      const fresh = await db.getPlansForUser(userId, true);
      if (latestUser.current !== userId || listRequest.current !== request) return;
      setPlans(fresh);
      setLoadError('');
    } catch (error) {
      if (latestUser.current !== userId || listRequest.current !== request) return;
      console.error('Loading plans failed', error);
      setLoadError(messageOf(error, 'Your plans could not be loaded.'));
    } finally {
      if (latestUser.current === userId && listRequest.current === request) setLoaded(true);
    }
  }, [userId]);

  useEffect(() => {
    inflightPlan.current.clear();
    inflightAll.current = null;
    setPlans([]);
    setAnswers({});
    setPlanError(null);
    setLoadError('');
    setLoaded(false);
    refreshPlans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // --- Plans ---
  const openPlan = (plan: LearningPlan) => {
    if (userId) rememberActivity(userId, plan.id);
    navigate(paths.plan(plan.id));
    void ensurePlan(plan.id);
  };

  // Every way of starting a course goes through the setup questions first.
  const setUpPlan = (topic: string) => navigate(paths.start(topic));

  const createPlan = (topic: string, preferences: PlanPreferences, useSources: boolean, materialId?: string, outline?: db.Curriculum) =>
    jobs.start({ kind: 'plan', topic, preferences, useSources, outline, ...(materialId ? { materialId } : {}) });

  const deletePlan = async (planId: string) => {
    const doomed = plans.find(p => p.id === planId);
    if (!(await confirm({ title: doomed ? `Delete “${shortTitle(doomed.title)}”?` : 'Delete this plan?', body: 'Its lessons, quizzes and your progress are deleted for good. This can’t be undone.', action: 'Delete plan', danger: true }))) return;
    await attempt('Deleting the plan', async () => { await db.deletePlan(planId); await refreshPlans(); });
  };

  const deleteAllPlans = async () => {
    if (!user) return;
    const n = plans.filter(p => p.ownerId === user.id).length; // the server only deletes plans you own
    if (!n) return;
    if (!(await confirm({ title: 'Delete all your plans?', body: `All ${n} ${n === 1 ? 'plan' : 'plans'}, with their lessons, quizzes and your progress, are deleted for good. This can’t be undone.`, action: n === 1 ? 'Delete 1 plan' : `Delete ${n} plans`, danger: true, backup: () => exportBackup(user.id) }))) return;
    await attempt('Deleting all plans', async () => { await db.deleteAllPlansForUser(user.id); await refreshPlans(); });
  };

  // --- Lessons ---
  const startLesson = (lesson: Lesson, plan: LearningPlan) => {
    if (userId) rememberActivity(userId, plan.id, lesson.id);
    if (plan.summary) void ensurePlan(plan.id);
    // Always open the lesson page directly: unwritten lessons stream live with a translucent overlay.
    navigate(paths.lesson(plan.id, lesson.id));
  };
  const writeLessons = (module: Module, plan: LearningPlan) => { jobs.start({ kind: 'lessons', planId: plan.id, targetId: module.id }); };
  const writeExercises = (lesson: Lesson, plan: LearningPlan) => { jobs.start({ kind: 'exercises', planId: plan.id, targetId: lesson.id }); };

  const confirmRewriteLesson = () =>
    confirm({
      title: 'Rewrite this lesson?',
      body: 'It’s rewritten using current web sources. The version you have now is kept, so you can switch back.',
      action: 'Rewrite lesson',
    });

  const updateLesson = async (lesson: Lesson, plan: LearningPlan) => {
    if (await confirmRewriteLesson()) jobs.start({ kind: 'refresh', planId: plan.id, targetId: lesson.id });
  };
  const restoreLesson = (lesson: Lesson, plan: LearningPlan) => attempt('Switching versions', async () => { await db.restoreLesson(plan.id, lesson.id); await reload(plan.id); });
  const saveSettings = (plan: LearningPlan, settings: { useSources?: boolean; autoWrite?: boolean }) => attempt('Saving the setting', async () => { await db.setPlanSettings(plan.id, settings); await reload(plan.id); });

  // `review` shows the lesson's quick review, if it has one, and answers when the learner is through with it.
  const completeLesson = (lesson: Lesson, plan: LearningPlan, review: (questions: db.QuickQuestion[]) => Promise<void>) => attempt('Finishing the lesson', async () => {
    await db.markLessonAsComplete(plan.id, lesson.id);
    if (latestUser.current !== userId) return;
    const [fresh, questions] = await Promise.all([reload(plan.id), db.getQuickReview(plan.id, lesson.id).catch(() => [])]);
    const stillReading = () => latestUser.current === userId && window.location.pathname === paths.lesson(plan.id, lesson.id);
    if (!stillReading()) return;
    if (questions.length) await review(questions);
    if (!stillReading()) return;
    const module = fresh.modules.find(m => m.lessons?.some(l => l.id === lesson.id));
    const lessons = module?.lessons || [];
    const next = lessons[lessons.findIndex(l => l.id === lesson.id) + 1];
    if (next) startLesson(next, fresh);
    else if (module) startQuiz(module, fresh);
  });

  // --- Quizzes ---
  const startQuiz = (module: Module, plan: LearningPlan) => {
    if (module.quiz?.length || (module.quizCount ?? 0) > 0) {
      if (plan.summary) void ensurePlan(plan.id);
      navigate(paths.quiz(plan.id, module.id));
    } else {
      jobs.start({ kind: 'quiz', planId: plan.id, targetId: module.id });
    }
  };

  const finishQuiz = (module: Module, plan: LearningPlan, given: number[]) => attempt('Saving the quiz', async () => {
    const grade = await db.submitQuiz(plan.id, module.id, given);
    if (latestUser.current !== userId) return;
    setAnswers(prev => ({ ...prev, [module.id]: given }));
    onQuizTaken();
    // Grading has already committed. A failed follow-up GET must not prompt another attempt.
    try {
      await reload(plan.id);
    } catch {
      if (latestUser.current !== userId) return;
      setPlans(prev => prev.map(p => p.id !== plan.id ? p : {
        ...p, modules: p.modules.map(m => m.id !== module.id ? m : {
          ...m, quizPassed: m.quizPassed || grade.passed, quizScore: Math.max(m.quizScore ?? 0, grade.score),
        }),
      }));
    }
    if (latestUser.current === userId && window.location.pathname === paths.quiz(plan.id, module.id)) {
      navigate(paths.results(plan.id, module.id), { replace: true });
    }
  });

  // After a passed quiz, straight on to the next module's first lesson.
  const continueAfterQuiz = (module: Module, plan: LearningPlan) => {
    const i = plan.modules.findIndex(m => m.id === module.id);
    const next = module.quizPassed ? plan.modules[i + 1] : undefined;
    if (!next) navigate(paths.plan(plan.id));
    else if (next.lessons.length) startLesson(next.lessons.find(l => !l.completed) || next.lessons[0], plan);
    else if (quizReady(next)) startQuiz(next, plan);
    else writeLessons(next, plan);
  };

  // Help > Sample course: add it, then open it.
  const addSample = async () => {
    if (!userId) return;
    const { planId } = await db.addSampleCourse(userId);
    await refreshPlans();
    navigate(paths.plan(planId));
  };

  // A course shared in the Forum: copy it (the lessons already written, no AI, no one's progress), then open the copy.
  const copySharedCourse = async (token: string) => {
    await attempt('Copying the course', async () => {
      const { planId } = await db.cloneSharedCourse(token);
      await refreshPlans();
      notify('Course copied to your library.', 'info');
      navigate(paths.plan(planId));
    });
  };

  return {
    plans, jobs, isLoaded, loadError, planError, answers, refreshPlans, reloadPlan: reload, ensurePlan, ensureAllFull, addSample, copySharedCourse,
    openPlan, setUpPlan, createPlan, deletePlan, deleteAllPlans,
    startLesson, writeLessons, writeExercises, confirmRewriteLesson, updateLesson, restoreLesson, saveSettings, completeLesson, startQuiz, finishQuiz, continueAfterQuiz,
  };
};
export type Learning = ReturnType<typeof useLearning>;
