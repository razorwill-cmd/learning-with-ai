import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppUser, LearningPlan, Lesson, Module, PlanPreferences } from '../types';
import * as db from '../services/db';
import * as ai from '../services/aiService';
import { attempt, messageOf } from '../lib/attempt';
import { paths } from '../lib/paths';
import { Progress } from './useProgress';
import { Result } from './useAuth';

// Plans, lessons and quizzes: everything about studying a course.
export const useLearning = (user: AppUser | null, progress: Progress, onQuizTaken: () => void) => {
  const [plans, setPlans] = useState<LearningPlan[]>([]);
  const [isLoaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [answers, setAnswers] = useState<Record<string, number[]>>({}); // latest quiz answers, by module id
  const navigate = useNavigate();
  const buildCount = useRef(0);
  const userId = user?.id;
  const latestUser = useRef(userId);
  latestUser.current = userId;

  const put = (fresh: LearningPlan) => setPlans(prev => (prev.some(p => p.id === fresh.id) ? prev.map(p => (p.id === fresh.id ? fresh : p)) : [...prev, fresh]));
  const reload = async (planId: string): Promise<LearningPlan> => {
    const owner = latestUser.current;
    const fresh = await db.getPlanById(planId);
    if (!fresh) throw new Error('That plan is no longer available.');
    if (latestUser.current === owner) put(fresh); // ignore answers for a previous account
    return fresh;
  };

  const refreshPlans = useCallback(async () => {
    if (!userId) return;
    try {
      const fresh = await db.getPlansForUser(userId);
      if (latestUser.current !== userId) return;
      setPlans(fresh);
      setLoadError('');
    } catch (error) {
      console.error('Loading plans failed', error);
      setLoadError(messageOf(error, 'Your plans could not be loaded.'));
    } finally {
      if (latestUser.current === userId) setLoaded(true);
    }
  }, [userId]);

  useEffect(() => {
    setPlans([]);
    setAnswers({});
    setLoaded(false);
    progress.clear();
    refreshPlans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // --- Plans ---
  const openPlan = (plan: LearningPlan) => {
    navigate(paths.plan(plan.id));
    reload(plan.id).catch(error => console.error('Refreshing the plan failed', error));
  };

  // Every way of starting a course goes through the setup questions first.
  const setUpPlan = (topic: string) => navigate(paths.start(topic));

  const createPlan = (topic: string, preferences: PlanPreferences) => {
    if (!user) return;
    progress.run({
      path: paths.building(++buildCount.current),
      title: 'Building your learning plan',
      steps: ['Drafting the outline', 'Saving the plan', 'Writing lessons for module 1', 'Putting it together'],
      failTo: paths.home,
      work: async (step, setFailTo) => {
        const outline = await ai.generateModuleListAndTitle(topic, preferences);
        step(1);
        const created = await db.savePlanForUser(user.id, { ...outline, topic, preferences });
        // The plan exists from here on, so a later failure must not lose it.
        put(created);
        setFailTo(paths.plan(created.id));
        const first = created.modules[0];
        if (first) {
          step(2);
          const lessons = await ai.generateLessonsForModule(first, preferences);
          step(3);
          await db.addLessonsToModule(created.id, first.id, lessons);
          await reload(created.id);
        }
        return paths.plan(created.id);
      },
    });
  };

  const deletePlan = async (planId: string) => {
    if (!window.confirm('Delete this learning plan? This cannot be undone.')) return;
    await attempt('Deleting the plan', async () => { await db.deletePlan(planId); await refreshPlans(); });
  };

  const deleteAllPlans = async () => {
    if (!user || !window.confirm('Delete ALL of your learning plans? This cannot be undone.')) return;
    await attempt('Deleting all plans', async () => { await db.deleteAllPlansForUser(user.id); await refreshPlans(); });
  };

  const inviteUser = async (planId: string, email: string): Promise<Result> => {
    try {
      await db.sendInvitation(planId, email);
      return { success: true, message: `Invitation sent to ${email}.` };
    } catch (error) {
      return { success: false, message: messageOf(error, 'Could not send the invitation.') };
    }
  };

  // --- Lessons ---
  const startLesson = (lesson: Lesson, plan: LearningPlan) => {
    const path = paths.lesson(plan.id, lesson.id);
    if (!user || lesson.contentParts?.length) { navigate(path); return; }
    progress.run({
      path,
      title: `Preparing: ${lesson.title}`,
      steps: ['Writing the lesson', 'Saving it'],
      failTo: paths.plan(plan.id),
      work: async step => {
        const parts = await ai.generateLessonContent(lesson, plan.title, plan.preferences);
        step(1);
        await db.saveLessonContent(plan.id, lesson.id, parts);
        await reload(plan.id);
        return path;
      },
    });
  };

  const writeLessons = (module: Module, plan: LearningPlan) => {
    if (!user) return;
    const path = paths.plan(plan.id);
    progress.run({
      path,
      title: `Writing lessons: ${module.title}`,
      steps: ['Planning the lessons', 'Saving them'],
      failTo: path,
      work: async step => {
        const lessons = await ai.generateLessonsForModule(module, plan.preferences);
        step(1);
        await db.addLessonsToModule(plan.id, module.id, lessons);
        await reload(plan.id);
        return path;
      },
    });
  };

  const writeExercises = (lesson: Lesson, plan: LearningPlan) => {
    if (!user) return;
    const path = paths.lesson(plan.id, lesson.id);
    progress.run({
      path,
      title: 'Building your knowledge check',
      steps: ['Writing the exercises', 'Saving them'],
      failTo: path,
      work: async step => {
        const exercises = await ai.generateLessonExercises(lesson, plan.preferences);
        step(1);
        await db.saveLessonExercises(plan.id, lesson.id, exercises);
        await reload(plan.id);
        return path;
      },
    });
  };

  const completeLesson = (lesson: Lesson, plan: LearningPlan) => attempt('Finishing the lesson', async () => {
    await db.markLessonAsComplete(plan.id, lesson.id);
    const fresh = await reload(plan.id);
    const module = fresh.modules.find(m => m.lessons?.some(l => l.id === lesson.id));
    const lessons = module?.lessons || [];
    const next = lessons[lessons.findIndex(l => l.id === lesson.id) + 1];
    if (next) startLesson(next, fresh);
    else if (module) startQuiz(module, fresh);
  });

  // --- Quizzes ---
  const startQuiz = (module: Module, plan: LearningPlan) => {
    const path = paths.quiz(plan.id, module.id);
    if (!user || module.quiz?.length) { navigate(path); return; }
    progress.run({
      path,
      title: 'Building your quiz',
      steps: ['Writing the questions', 'Saving them'],
      failTo: paths.plan(plan.id),
      work: async step => {
        const quiz = await ai.generateQuizForModule(module, plan.preferences);
        step(1);
        await db.saveModuleQuiz(plan.id, module.id, quiz);
        await reload(plan.id);
        return path;
      },
    });
  };

  const finishQuiz = (module: Module, plan: LearningPlan, given: number[]) => attempt('Saving the quiz', async () => {
    await db.submitQuiz(plan.id, module.id, given);
    setAnswers(prev => ({ ...prev, [module.id]: given }));
    onQuizTaken();
    await reload(plan.id);
    navigate(paths.results(plan.id, module.id), { replace: true });
  });

  const continueAfterQuiz = (module: Module, plan: LearningPlan) => {
    const i = plan.modules.findIndex(m => m.id === module.id);
    const next = module.quizPassed ? plan.modules[i + 1] : undefined;
    if (next && !next.lessons?.length) writeLessons(next, plan);
    else navigate(paths.plan(plan.id));
  };

  return {
    plans, isLoaded, loadError, answers, refreshPlans,
    openPlan, setUpPlan, createPlan, deletePlan, deleteAllPlans, inviteUser,
    startLesson, writeLessons, writeExercises, completeLesson, startQuiz, finishQuiz, continueAfterQuiz,
  };
};
export type Learning = ReturnType<typeof useLearning>;
