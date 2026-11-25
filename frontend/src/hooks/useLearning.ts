import { useCallback, useEffect, useRef, useState } from 'react';
import { AppUser, LearningPlan, Lesson, Module } from '../types';
import * as db from '../services/db';
import * as ai from '../services/aiService';
import { attempt, messageOf } from '../lib/attempt';
import { lessonsOf } from '../lib/progress';
import { Navigation } from './useNavigation';
import { Progress } from './useProgress';
import { Result } from './useAuth';

const findLesson = (plan: LearningPlan | null, title: string) => plan ? lessonsOf(plan).find(l => l.title === title) : undefined;
const findModule = (plan: LearningPlan | null, title: string) => plan?.modules.find(m => m.title === title);

// Plans, lessons and quizzes: everything about studying a course.
export const useLearning = (user: AppUser | null, nav: Navigation, progress: Progress) => {
  const [plans, setPlans] = useState<LearningPlan[]>([]);
  const [plan, setPlan] = useState<LearningPlan | null>(null);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [quizModule, setQuizModule] = useState<Module | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<number[]>([]);
  const userId = user?.id;
  const latestUser = useRef(userId);
  latestUser.current = userId;

  const refreshPlans = useCallback(async () => {
    if (!userId) return;
    try {
      const fresh = await db.getPlansForUser(userId);
      if (latestUser.current === userId) setPlans(fresh); // ignore answers for a previous account
    } catch (error) {
      console.error('Loading plans failed', error);
    }
  }, [userId]);

  useEffect(() => {
    setPlans([]);
    setPlan(null);
    setLesson(null);
    setQuizModule(null);
    setQuizAnswers([]);
    progress.cancel();
    refreshPlans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // --- Plans ---
  const goHome = () => {
    progress.cancel();
    setPlan(null);
    setLesson(null);
    setQuizModule(null);
    nav.setView('WELCOME');
    nav.setSidebarOpen(false);
  };

  const openPlan = async (target: LearningPlan) => {
    progress.cancel();
    nav.setSidebarOpen(false);
    try {
      setPlan(await db.getPlanById(target.id));
      setLesson(null);
      setQuizModule(null);
      nav.setView('VIEWING_PLAN');
    } catch (error) {
      alert(messageOf(error, 'That plan is no longer available.'));
      refreshPlans();
    }
  };

  const createPlan = (topic: string) => {
    if (!user) return;
    progress.run({
      title: 'Building your learning plan',
      steps: ['Drafting the outline', 'Saving the plan', 'Writing lessons for module 1', 'Putting it together'],
      failBack: 'WELCOME',
      work: async (step, isCurrent) => {
        const outline = await ai.generateModuleListAndTitle(topic, user.model);
        step(1);
        let created = await db.savePlanForUser(user.id, outline);
        // The plan exists from here on, so a later failure must not lose it.
        setPlans(prev => [...prev, created]);
        if (isCurrent()) { setPlan(created); nav.setPrevious('VIEWING_PLAN'); }
        const first = created.modules[0];
        if (first) {
          step(2);
          const lessons = await ai.generateLessonsForModule(first, user.model);
          step(3);
          await db.addLessonsToModule(created.id, first.title, lessons);
          created = (await db.getPlanById(created.id)) || created;
          setPlans(prev => prev.map(p => (p.id === created.id ? created : p)));
          if (isCurrent()) setPlan(created);
        }
        return 'VIEWING_PLAN';
      },
    });
  };

  const deletePlan = async (planId: string) => {
    if (!user || !window.confirm('Delete this learning plan? This cannot be undone.')) return;
    await attempt('Deleting the plan', async () => {
      await db.deletePlan(planId);
      await refreshPlans();
      if (plan?.id === planId) goHome();
    });
  };

  const deleteAllPlans = async () => {
    if (!user || !window.confirm('Delete ALL of your learning plans? This cannot be undone.')) return;
    await attempt('Deleting all plans', async () => {
      await db.deleteAllPlansForUser(user.id);
      await refreshPlans(); // plans shared by other people stay
      if (plan) goHome();
    });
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
  const startLesson = async (target: Lesson, inPlan: LearningPlan) => {
    if (!user) return;
    progress.cancel();
    setPlan(inPlan);
    setLesson(target);
    nav.setSidebarOpen(false);
    if (target.contentParts?.length) { nav.setView('VIEWING_LESSON'); return; }
    await progress.run({
      title: `Preparing: ${target.title}`,
      steps: ['Writing the lesson', 'Saving it'],
      failBack: 'VIEWING_PLAN',
      work: async (step, isCurrent) => {
        const parts = await ai.generateLessonContent(target, inPlan.title, user.model);
        step(1);
        await db.saveLessonContent(inPlan.id, target.title, parts);
        const fresh = await db.getPlanById(inPlan.id);
        const freshLesson = findLesson(fresh, target.title);
        if (isCurrent() && fresh && freshLesson) { setPlan(fresh); setLesson(freshLesson); }
        refreshPlans();
        return 'VIEWING_LESSON';
      },
    });
  };

  const writeLessons = async (module: Module, inPlan: LearningPlan) => {
    if (!user) return;
    setPlan(inPlan);
    await progress.run({
      title: `Writing lessons: ${module.title}`,
      steps: ['Planning the lessons', 'Saving them'],
      failBack: 'VIEWING_PLAN',
      work: async (step, isCurrent) => {
        const lessons = await ai.generateLessonsForModule(module, user.model);
        step(1);
        await db.addLessonsToModule(inPlan.id, module.title, lessons);
        const fresh = await db.getPlanById(inPlan.id);
        if (isCurrent()) setPlan(fresh);
        await refreshPlans();
        return 'VIEWING_PLAN';
      },
    });
  };

  const writeExercises = async (target: Lesson, inPlan: LearningPlan) => {
    if (!user) return;
    await progress.run({
      title: 'Building your knowledge check',
      steps: ['Writing the exercises', 'Saving them'],
      failBack: 'VIEWING_LESSON',
      work: async (step, isCurrent) => {
        const exercises = await ai.generateLessonExercises(target, user.model);
        step(1);
        await db.saveLessonExercises(inPlan.id, target.title, exercises);
        const fresh = await db.getPlanById(inPlan.id);
        const freshLesson = findLesson(fresh, target.title);
        if (isCurrent() && fresh && freshLesson) { setPlan(fresh); setLesson(freshLesson); }
        return 'VIEWING_LESSON';
      },
    });
  };

  const backToPlan = async () => {
    progress.cancel();
    if (plan) {
      try { setPlan(await db.getPlanById(plan.id)); } catch (error) { console.error(error); }
      await refreshPlans();
    }
    setLesson(null);
    setQuizModule(null);
    nav.setView('VIEWING_PLAN');
  };

  const completeLesson = async (done: Lesson) => {
    if (!plan || !user) return;
    await attempt('Finishing the lesson', async () => {
      await db.markLessonAsComplete(plan.id, done.title);
      const fresh = await db.getPlanById(plan.id);
      if (!fresh) return;
      setPlan(fresh);
      await refreshPlans();
      const module = fresh.modules.find(m => m.lessons?.some(l => l.title === done.title));
      const lessons = module?.lessons || [];
      const next = lessons[lessons.findIndex(l => l.title === done.title) + 1];
      if (next) await startLesson(next, fresh);
      else if (module) await startQuiz(module, fresh);
      else await backToPlan();
    });
  };

  // --- Quizzes ---
  const startQuiz = async (module: Module, inPlan: LearningPlan) => {
    if (!user) return;
    progress.cancel();
    setPlan(inPlan);
    setQuizModule(module);
    if (module.quiz?.length) { nav.setView('TAKING_QUIZ'); return; }
    await progress.run({
      title: 'Building your quiz',
      steps: ['Writing the questions', 'Saving them'],
      failBack: 'VIEWING_PLAN',
      work: async (step, isCurrent) => {
        const quiz = await ai.generateQuizForModule(module, user.model);
        step(1);
        await db.saveModuleQuiz(inPlan.id, module.title, quiz, false, 0);
        const fresh = await db.getPlanById(inPlan.id);
        const freshModule = findModule(fresh, module.title);
        if (!fresh || !freshModule) throw new Error('The quiz could not be loaded.');
        if (isCurrent()) { setPlan(fresh); setQuizModule(freshModule); }
        return 'TAKING_QUIZ';
      },
    });
  };

  const finishQuiz = async (score: number, passed: boolean, answers: number[]) => {
    if (!plan || !quizModule?.quiz) return;
    await attempt('Saving the quiz', async () => {
      await db.saveModuleQuiz(plan.id, quizModule.title, quizModule.quiz!, passed, score);
      const fresh = await db.getPlanById(plan.id);
      setPlan(fresh);
      setQuizModule(findModule(fresh, quizModule.title) || quizModule);
      setQuizAnswers(answers);
      nav.setView('VIEWING_QUIZ_RESULTS');
      await refreshPlans();
    });
  };

  const retakeQuiz = async () => {
    if (!plan || !quizModule) return;
    await attempt('Restarting the quiz', async () => {
      await db.resetModuleQuiz(plan.id, quizModule.title);
      const fresh = await db.getPlanById(plan.id);
      setPlan(fresh);
      setQuizModule(findModule(fresh, quizModule.title) || quizModule);
      nav.setView('TAKING_QUIZ');
    });
  };

  const continueAfterQuiz = async () => {
    if (!plan || !quizModule) return;
    await attempt('Opening the next module', async () => {
      const fresh = await db.getPlanById(plan.id);
      if (!fresh) return;
      const i = fresh.modules.findIndex(m => m.title === quizModule.title);
      const next = i >= 0 && fresh.modules[i].quizPassed ? fresh.modules[i + 1] : undefined;
      if (next && !next.lessons?.length) await writeLessons(next, fresh);
      else await backToPlan();
    });
  };

  return {
    plans, plan, lesson, quizModule, quizAnswers, refreshPlans,
    goHome, openPlan, createPlan, deletePlan, deleteAllPlans, inviteUser,
    startLesson, writeLessons, writeExercises, completeLesson, backToPlan,
    startQuiz, finishQuiz, retakeQuiz, continueAfterQuiz,
  };
};
export type Learning = ReturnType<typeof useLearning>;
