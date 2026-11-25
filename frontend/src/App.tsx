
import React, { useState, useEffect, useRef } from 'react';
import { Sidebar } from './components/Sidebar';
import { Login } from './components/Login';
import { LearningPlan, Lesson, AppUser, Module, ChatMessage, DefaultTheme, ExportData, ProgressStep, Note, ForumPost, ForumComment, Invitation } from './types';
import { createChat, summarizeLearningPlan } from './services/aiService';
import { LiveProgressView } from './components/LiveProgressView';
import { Register } from './components/Register';
import * as db from './services/db';
import { ChatWidget } from './components/ChatWidget';
import type { Chat, Part } from './services/aiService';
import { ResetApplication } from './components/ResetApplication';
import { AdminView } from './components/AdminView';
import { LandingPage } from './components/LandingPage';
import { TopBar } from './components/TopBar';
import { PublicHeader } from './components/PublicHeader';
import { SHARE_PLAN_POST_ID, DEFAULT_CHAT_PERSONA } from './constants';
import { WelcomeScreen } from './components/WelcomeScreen';
import { LearningPlanView } from './components/LearningPlanView';
import { LessonView } from './components/LessonView';
import { QuizView } from './components/QuizView';
import { QuizResultsView } from './components/QuizResultsView';
import { ProfileView } from './components/ProfileView';
import { SettingsView } from './components/SettingsView';
import { ChatView } from './components/ChatView';
import { NotesView } from './components/NotesView';
import { ForumView } from './components/ForumView';
import { ForumPostView } from './components/ForumPostView';
import { InvitationsView } from './components/InvitationsView';
import { LiveChatView } from './components/LiveChatView';
import { generateModuleListAndTitle, generateLessonsForModule, generateQuizForModule, generateLessonContent, generateLessonExercises } from './services/aiService';


type ViewState = 'WELCOME' | 'SHOWING_PROGRESS' | 'VIEWING_PLAN' | 'VIEWING_LESSON' | 'TAKING_QUIZ' | 'VIEWING_QUIZ_RESULTS' | 'VIEWING_PROFILE' | 'VIEWING_SETTINGS' | 'VIEWING_ADMIN' | 'VIEWING_CHAT' | 'VIEWING_NOTES' | 'VIEWING_FORUM' | 'VIEWING_FORUM_POST' | 'VIEWING_INVITATIONS' | 'VIEWING_LIVE_CHAT';
const OVERLAYS: ViewState[] = ['VIEWING_PROFILE', 'VIEWING_SETTINGS', 'VIEWING_ADMIN', 'VIEWING_CHAT', 'VIEWING_NOTES', 'VIEWING_FORUM', 'VIEWING_FORUM_POST', 'VIEWING_INVITATIONS', 'VIEWING_LIVE_CHAT'];
type AuthViewState = 'LANDING' | 'LOGIN' | 'REGISTER' | 'RESET';

const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [authView, setAuthView] = useState<AuthViewState>('LANDING');
  const [registrationSuccessMessage, setRegistrationSuccessMessage] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  
  const [learningPlans, setLearningPlans] = useState<LearningPlan[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [forumPosts, setForumPosts] = useState<ForumPost[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);

  const [activeForumPost, setActiveForumPost] = useState<ForumPost | null>(null);
  const [activeForumPostComments, setActiveForumPostComments] = useState<ForumComment[]>([]);

  const [activePlan, setActivePlan] = useState<LearningPlan | null>(null);
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [activeModuleForQuiz, setActiveModuleForQuiz] = useState<Module | null>(null);
  const [quizUserAnswers, setQuizUserAnswers] = useState<number[]>([]);
  
  const [viewState, setViewState] = useState<ViewState>('WELCOME');
  const [previousViewState, setPreviousViewState] = useState<ViewState>('WELCOME');
  
  // Live Progress State
  const [progressTitle, setProgressTitle] = useState('');
  const [progressSteps, setProgressSteps] = useState<ProgressStep[]>([]);
  const [progressError, setProgressError] = useState('');

  // Global Chat State
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatSession, setChatSession] = useState<Chat | null>(null);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const chatRun = useRef(0);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  
  const fetchInvitationsForUser = async () => {
    try {
        const userInvitations = await db.getInvitations();
        setInvitations(userInvitations);
    } catch (error) {
        console.error("Failed to fetch invitations", error);
    }
  };
  
  const loadedUserId = useRef<string | null>(null);
  
  // --- Authentication Listener ---
  useEffect(() => {
    const unsubscribe = db.onAuthStateChanged(user => {
      setCurrentUser(user);
      setIsAuthReady(true);
      const id = user?.id ?? null;
      if (id !== loadedUserId.current) {
        loadedUserId.current = id;
        setViewState('WELCOME');
        setPreviousViewState('WELCOME');
      }
    });
    return () => unsubscribe();
  }, []);

  const fetchPlansForUser = async (userId: string) => {
    try {
      const plans = await db.getPlansForUser(userId);
      setLearningPlans(plans);
    } catch (error) {
      console.error('fetchPlansForUser failed', error);
    }
  };
  
  const fetchNotesForUser = async (userId: string) => {
    try {
      const userNotes = await db.getNotesForUser(userId);
      setNotes(userNotes);
    } catch (error) {
      console.error('fetchNotesForUser failed', error);
    }
  };

  const fetchForumData = async () => {
    try {
      const posts = await db.getForumPosts();
      setForumPosts(posts);
    } catch (error) {
      console.error('fetchForumData failed', error);
    }
  };

  // Update data when user changes
  useEffect(() => {
    if (currentUser) {
        fetchPlansForUser(currentUser.id);
        fetchNotesForUser(currentUser.id);
        fetchForumData();
        fetchInvitationsForUser();
    } else {
        setLearningPlans([]);
        setNotes([]);
        setForumPosts([]);
        setInvitations([]);
    }
  }, [currentUser?.id]);

  // --- Dynamic Chat Session Management ---
  useEffect(() => {
    if (!currentUser) {
        setChatSession(null);
        return;
    }
    const systemInstruction = activePlan?.chatPersona || DEFAULT_CHAT_PERSONA;
    chatRun.current += 1;
    setIsSendingMessage(false);
    setChatSession(createChat(currentUser.model, systemInstruction));
    setChatHistory([]);
    // Close the chat window on context change to avoid confusion
    setIsChatOpen(false);
  }, [currentUser?.id, activePlan?.id]);
  
  const handleLogin = async (email: string, password: string): Promise<{ success: boolean, message: string }> => {
    try {
      await db.loginUser(email, password);
      setRegistrationSuccessMessage('');
      return { success: true, message: '' };
    } catch (error: any) {
      return { success: false, message: error?.message || 'Could not sign in.' };
    }
  };
  
  const handleRegister = async (name: string, email: string, password: string): Promise<{ success: boolean, message: string }> => {
    try {
      await db.registerUser(name, email, password);
      setRegistrationSuccessMessage('Registration successful! Please sign in.');
      setAuthView('LOGIN');
      return { success: true, message: 'Registration successful! Please sign in.' };
    } catch (error: any) {
        const errorMessage = error.message || 'An unknown error occurred.';
        if (errorMessage.includes('reach the server')) {
            return { success: false, message: 'Could not connect to the server. Please make sure your backend is running and try again.' };
        }
        return { success: false, message: errorMessage };
    }
  };

  const handleLogout = async () => {
    await db.logoutUser();
    setActivePlan(null);
    setActiveLesson(null);
    setActiveModuleForQuiz(null);
    setChatSession(null);
    setChatHistory([]);
    setIsChatOpen(false);
    setIsSidebarOpen(false);
    setProgressSteps([]);
    setProgressError('');
    setAuthView('LANDING');
    setForumPosts([]);
    setActiveForumPost(null);
    setActiveForumPostComments([]);
  };

  const updateProgressStep = (index: number, status: ProgressStep['status']) => {
    setProgressSteps(prev => {
        return prev.map((s, i) => (i === index ? { ...s, status } : s));
    });
  };

  const failProgress = (message: string) => {
    setProgressError(message);
    setProgressSteps(prev => prev.map(s => (s.status === 'in-progress' ? { ...s, status: 'error' } : s)));
  };

  // Only moves on if the user is still looking at the progress screen.
  const finishProgress = (next: ViewState) =>
    setTimeout(() => setViewState(v => (v === 'SHOWING_PROGRESS' ? next : v)), 500);

  const openOverlay = (next: ViewState) => {
    if (!OVERLAYS.includes(viewState) && viewState !== 'SHOWING_PROGRESS') setPreviousViewState(viewState);
    else if (viewState === 'SHOWING_PROGRESS') setPreviousViewState(activePlan ? 'VIEWING_PLAN' : 'WELCOME');
    setViewState(next);
    setIsSidebarOpen(false);
  };

  const handleStartNewPlan = () => {
    setActivePlan(null);
    setActiveLesson(null);
    setViewState('WELCOME');
    setIsSidebarOpen(false);
  };

  const handleCreateNewPlan = async (topic: string) => {
    if (!currentUser) return;

    setPreviousViewState('WELCOME');
    const steps: ProgressStep[] = [
      { name: 'Drafting Plan Outline', status: 'pending' },
      { name: 'Saving Plan Structure', status: 'pending' },
      { name: 'Generating Lessons for Module 1', status: 'pending' },
      { name: 'Putting it together', status: 'pending' },
    ];
    setProgressTitle('Generating Your Learning Plan');
    setProgressSteps(steps);
    setProgressError('');
    setViewState('SHOWING_PROGRESS');

    try {
      updateProgressStep(0, 'in-progress');
      const planOutline = await generateModuleListAndTitle(topic, currentUser.model);
      updateProgressStep(0, 'complete');

      updateProgressStep(1, 'in-progress');
      const planSkeleton = await db.savePlanForUser(currentUser.id, planOutline);
      updateProgressStep(1, 'complete');

      // The plan exists from here on, so a later failure must not lose it.
      setLearningPlans(prev => [...prev, planSkeleton]);
      setActivePlan(planSkeleton);
      setPreviousViewState('VIEWING_PLAN');

      const firstModule = planSkeleton.modules[0];
      if (firstModule) {
        updateProgressStep(2, 'in-progress');
        const firstModuleLessons = await generateLessonsForModule(firstModule, currentUser.model);
        updateProgressStep(2, 'complete');

        updateProgressStep(3, 'in-progress');
        await db.addLessonsToModule(planSkeleton.id, firstModule.title, firstModuleLessons);
        updateProgressStep(3, 'complete');
      }

      const newPlan = await db.getPlanById(planSkeleton.id);
      if (newPlan) {
        setLearningPlans(prev => prev.map(p => (p.id === newPlan.id ? newPlan : p)));
        setActivePlan(newPlan);
        finishProgress('VIEWING_PLAN');
      } else {
        throw new Error("Failed to retrieve the newly created plan.");
      }
    } catch (error: any) {
      const errorMessage = error.message || "An unknown error occurred.";
      console.error("Failed to generate learning plan", error);
      failProgress(errorMessage);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    try {
    if (!currentUser) return;
    if (window.confirm("Are you sure you want to delete this learning plan? This action cannot be undone.")) {
      await db.deletePlan(planId);
      await fetchPlansForUser(currentUser.id);
      if (activePlan?.id === planId) {
        handleStartNewPlan();
      }
    }
    } catch (error: any) {
      console.error('handleDeletePlan failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
    }
  };

  const handleSelectPlan = async (plan: LearningPlan) => {
    setIsSidebarOpen(false);
    try {
      setActivePlan(await db.getPlanById(plan.id));
      setActiveLesson(null);
      setActiveModuleForQuiz(null);
      setViewState('VIEWING_PLAN');
    } catch {
      alert('That plan is no longer available.');
      if (currentUser) fetchPlansForUser(currentUser.id);
    }
  };
  
  const handleStartLesson = async (lesson: Lesson, plan: LearningPlan) => {
      if (!currentUser) return;
      setActivePlan(plan);
      setViewState('VIEWING_LESSON');
      setActiveLesson(lesson);

      if (!lesson.contentParts || lesson.contentParts.length === 0) {
          setPreviousViewState('VIEWING_PLAN');
          const steps: ProgressStep[] = [
            { name: 'Analyzing lesson requirements', status: 'pending' },
            { name: 'Generating lesson content', status: 'pending' },
          ];
          setProgressTitle(`Preparing Lesson: ${lesson.title}`);
          setProgressSteps(steps);
          setProgressError('');
          setViewState('SHOWING_PROGRESS');

          try {
              updateProgressStep(0, 'in-progress');
              const contentParts = await generateLessonContent(lesson, plan.title, currentUser.model);
              updateProgressStep(0, 'complete');
              
              updateProgressStep(1, 'in-progress');
              await db.saveLessonContent(plan.id, lesson.title, contentParts);
              updateProgressStep(1, 'complete');
              
              const freshPlan = await db.getPlanById(plan.id);
              const freshLesson = freshPlan?.modules.flatMap(m => m.lessons || []).find(l => l.title === lesson.title);

              if (freshPlan && freshLesson) {
                setActivePlan(freshPlan);
                setActiveLesson(freshLesson);
              }
              finishProgress('VIEWING_LESSON');

          } catch (error: any) {
              const errorMessage = error.message || "Failed to generate lesson content from AI.";
              console.error("Failed to generate lesson content:", error);
              failProgress(errorMessage);
          }
      }
  };

  const handleResumeLesson = (lesson: Lesson, plan: LearningPlan) => {
    handleStartLesson(lesson, plan);
  };

  const handleGenerateExercisesForLesson = async (lesson: Lesson, plan: LearningPlan) => {
    if (!currentUser) return;
    
    setPreviousViewState('VIEWING_LESSON');
    const steps: ProgressStep[] = [
      { name: 'Reviewing key concepts', status: 'pending' },
      { name: 'Creating interactive exercises', status: 'pending' },
    ];
    setProgressTitle('Generating Knowledge Check');
    setProgressSteps(steps);
    setProgressError('');
    setViewState('SHOWING_PROGRESS');

    try {
        updateProgressStep(0, 'in-progress');
        const exercises = await generateLessonExercises(lesson, currentUser.model);
        updateProgressStep(0, 'complete');

        updateProgressStep(1, 'in-progress');
        await db.saveLessonExercises(plan.id, lesson.title, exercises);
        updateProgressStep(1, 'complete');
        
        const freshPlan = await db.getPlanById(plan.id);
        const freshLesson = freshPlan?.modules.flatMap(m => m.lessons || []).find(l => l.title === lesson.title);
        if(freshPlan && freshLesson) {
          setActivePlan(freshPlan);
          setActiveLesson(freshLesson);
        }
        finishProgress('VIEWING_LESSON');

    } catch (error: any) {
        const errorMessage = error.message || "Failed to generate exercises from AI.";
        console.error("Failed to generate lesson exercises:", error);
        failProgress(errorMessage);
    }
  };

  const handleBackToPlan = async () => {
    if (activePlan?.id && currentUser) {
      try { setActivePlan(await db.getPlanById(activePlan.id)); } catch (error) { console.error(error); }
      await fetchPlansForUser(currentUser.id);
    }
    setActiveLesson(null);
    setActiveModuleForQuiz(null);
    setViewState('VIEWING_PLAN');
  };
  
  const handleStartModuleQuiz = async (module: Module) => {
    if (!activePlan || !currentUser) return;
    setActiveModuleForQuiz(module);
    
    if (!module.quiz || module.quiz.length === 0) {
        setPreviousViewState('VIEWING_PLAN');
        const steps: ProgressStep[] = [
          { name: 'Reviewing module content', status: 'pending' },
          { name: 'Crafting challenging questions', status: 'pending' },
        ];
        setProgressTitle('Generating Your Quiz');
        setProgressSteps(steps);
        setProgressError('');
        setViewState('SHOWING_PROGRESS');

        try {
            updateProgressStep(0, 'in-progress');
            const quiz = await generateQuizForModule(module, currentUser.model);
            updateProgressStep(0, 'complete');

            updateProgressStep(1, 'in-progress');
            await db.saveModuleQuiz(activePlan.id, module.title, quiz, false, 0);
            updateProgressStep(1, 'complete');
            
            const freshPlan = await db.getPlanById(activePlan.id);
            if (freshPlan) {
              const freshModule = freshPlan.modules.find(m => m.title === module.title);
              setActiveModuleForQuiz(freshModule!);
              finishProgress('TAKING_QUIZ');
            }
        } catch (error: any) {
            const errorMessage = error.message || "Failed to generate quiz from AI.";
            console.error("Failed to generate quiz", error);
            failProgress(errorMessage);
        }
    } else {
        setViewState('TAKING_QUIZ');
    }
  };

  const handleQuizComplete = async (score: number, passed: boolean, answers: number[]) => {
    try {
    if (!activePlan || !activeModuleForQuiz || !currentUser) return;
    
    await db.saveModuleQuiz(activePlan.id, activeModuleForQuiz.title, activeModuleForQuiz.quiz!, passed, score);
    
    const freshPlan = await db.getPlanById(activePlan.id);
    setActivePlan(freshPlan);
    await fetchPlansForUser(currentUser.id);

    const freshModule = freshPlan?.modules.find(m => m.title === activeModuleForQuiz.title);
    
    setActiveModuleForQuiz(freshModule || null);
    setQuizUserAnswers(answers);
    setViewState('VIEWING_QUIZ_RESULTS');
    } catch (error: any) {
      console.error('handleQuizComplete failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
    }
  };

  const handleRetakeQuiz = async (module: Module) => {
    try {
      if (!activePlan || !currentUser) return;
      await db.resetModuleQuiz(activePlan.id, module.title);
      const freshPlan = await db.getPlanById(activePlan.id);
      setActivePlan(freshPlan);
      const freshModule = freshPlan?.modules.find(m => m.title === module.title);
      setActiveModuleForQuiz(freshModule || null);
      setViewState('TAKING_QUIZ');
    } catch (error: any) {
      console.error('handleRetakeQuiz failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
    }
  };

  const handleLessonCompletion = async (currentLesson: Lesson) => {
    try {
    if (!activePlan || !currentUser) return;

    await db.markLessonAsComplete(activePlan.id, currentLesson.title);
    const freshPlan = await db.getPlanById(activePlan.id);
    if (!freshPlan) return;
    setActivePlan(freshPlan);
    await fetchPlansForUser(currentUser.id);

    const currentModule = freshPlan.modules.find(m => m.lessons?.some(l => l.title === currentLesson.title));
    const lessonIndexInModule = currentModule?.lessons?.findIndex(l => l.title === currentLesson.title);

    if (currentModule && currentModule.lessons && lessonIndexInModule === currentModule.lessons.length - 1) {
      await handleStartModuleQuiz(currentModule);
    } else {
      const allLessons = freshPlan.modules.flatMap(m => m.lessons || []);
      const currentLessonIndexInPlan = allLessons.findIndex(l => l.title === currentLesson.title);
      const nextLesson = allLessons[currentLessonIndexInPlan + 1];

      if (nextLesson) {
        await handleStartLesson(nextLesson, freshPlan);
      } else {
        alert("Congratulations! You've finished the last lesson of the plan!");
        await handleBackToPlan();
      }
    }
    } catch (error: any) {
      console.error('handleLessonCompletion failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
    }
  };

  const handleGenerateLessons = async (module: Module, plan: LearningPlan) => {
            if (!currentUser) return;
            setPreviousViewState('VIEWING_PLAN');
            const steps: ProgressStep[] = [
              { name: 'Analyzing module requirements', status: 'pending' },
              { name: 'Generating new lessons', status: 'pending' },
            ];
            setProgressTitle(`Writing lessons: ${module.title}`);
            setProgressSteps(steps);
            setProgressError('');
            setViewState('SHOWING_PROGRESS');

            try {
                updateProgressStep(0, 'in-progress');
                const lessons = await generateLessonsForModule(module, currentUser.model);
                updateProgressStep(0, 'complete');

                updateProgressStep(1, 'in-progress');
                await db.addLessonsToModule(plan.id, module.title, lessons);
                updateProgressStep(1, 'complete');
                
                const planWithNewLessons = await db.getPlanById(plan.id);
                setActivePlan(planWithNewLessons);
                await fetchPlansForUser(currentUser.id);
                finishProgress('VIEWING_PLAN');
            } catch (error: any) {
                const errorMessage = error.message || "Failed to generate lessons from AI.";
                console.error("Failed to generate lessons for next module", error);
                failProgress(errorMessage);
            }
  };

  const handleContinueAfterQuiz = async () => {
    try {
    if (!activePlan || !activeModuleForQuiz || !currentUser) return;

    const freshPlan = await db.getPlanById(activePlan.id);
    if (!freshPlan) return;

    const currentModuleIndex = freshPlan.modules.findIndex(m => m.title === activeModuleForQuiz.title);
    const passed = freshPlan.modules[currentModuleIndex]?.quizPassed;

    if (passed && currentModuleIndex > -1 && currentModuleIndex < freshPlan.modules.length - 1) {
        const nextModule = freshPlan.modules[currentModuleIndex + 1];

        if (nextModule && (!nextModule.lessons || nextModule.lessons.length === 0)) {
            await handleGenerateLessons(nextModule, freshPlan);
        } else {
             await handleBackToPlan();
        }
    } else if (passed && currentModuleIndex === freshPlan.modules.length - 1) {
        alert("Congratulations! You've completed the entire learning plan!");
        await handleBackToPlan();
    } else {
        await handleBackToPlan();
    }
    } catch (error: any) {
      console.error('handleContinueAfterQuiz failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
    }
  };


  const handleSendMessage = async (message: string, imageBase64?: string) => {
    if (!chatSession || isSendingMessage) return;

    const run = chatRun.current;
    setIsSendingMessage(true);
    const userMessage: ChatMessage = { role: 'user', content: message };
    if (imageBase64) {
      userMessage.image = imageBase64;
    }
    const updatedHistory: ChatMessage[] = [...chatHistory, userMessage];
    setChatHistory(updatedHistory);

    try {
      const parts: Part[] = [{ text: message }];
      if (imageBase64) {
        const mimeType = imageBase64.match(/data:(.*);base64,/)?.[1] || 'image/jpeg';
        const data = imageBase64.split(',')[1];
        parts.push({
          inlineData: { mimeType, data }
        });
      }

      const stream = await chatSession.sendMessageStream({ message: parts });

      if (chatRun.current !== run) return;
      let modelResponse = '';
      setChatHistory(prev => [...prev, { role: 'model', content: '' }]);

      for await (const chunk of stream) {
        if (chatRun.current !== run) return; // the user switched plans
        modelResponse += chunk.text;
        const content = modelResponse;
        setChatHistory(prev => [...prev.slice(0, -1), { role: 'model', content }]);
      }
    } catch (error) {
      console.error("Chat error:", error);
      if (chatRun.current !== run) return;
      const content = error instanceof Error && error.message ? error.message : 'Sorry, something went wrong. Please try again.';
      // Replace an empty placeholder instead of leaving it loading forever.
      setChatHistory(prev => {
        const last = prev[prev.length - 1];
        return last?.role === 'model' && !last.content ? [...prev.slice(0, -1), { role: 'model', content }] : [...prev, { role: 'model', content }];
      });
    } finally {
      if (chatRun.current === run) setIsSendingMessage(false);
    }
  };
  
  const handleViewProfile = () => openOverlay('VIEWING_PROFILE');

  const handleViewSettings = () => openOverlay('VIEWING_SETTINGS');
  
  const handleViewAdmin = () => {
    if (currentUser?.isAdmin) {
      openOverlay('VIEWING_ADMIN');
    }
  };

  const handleViewNotes = () => openOverlay('VIEWING_NOTES');
  
  const handleAddNote = async (title: string, content: string) => {
    try {
    if (!currentUser) return false;
    await db.addNoteForUser(currentUser.id, { title, content });
    await fetchNotesForUser(currentUser.id);
      return true;
    } catch (error: any) {
      console.error('handleAddNote failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
      return false;
    }
  };

  const handleUpdateNote = async (noteId: string, updates: Partial<Note>) => {
    try {
    if (!currentUser) return;
    await db.updateNote(noteId, updates);
    await fetchNotesForUser(currentUser.id);
    } catch (error: any) {
      console.error('handleUpdateNote failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
    }
  };
  
  const handleDeleteNote = async (noteId: string) => {
    try {
    if (!currentUser) return;
    if (window.confirm("Are you sure you want to delete this note?")) {
        await db.deleteNote(noteId);
        await fetchNotesForUser(currentUser.id);
    }
    } catch (error: any) {
      console.error('handleDeleteNote failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
    }
  };

  const handleViewForum = () => openOverlay('VIEWING_FORUM');

  const handleViewForumPost = async (post: ForumPost) => {
    setActiveForumPost(post);
    setActiveForumPostComments([]);
    openOverlay('VIEWING_FORUM_POST');
    try {
      setActiveForumPostComments(await db.getCommentsForPost(post.id));
    } catch (error) {
      console.error('Failed to load comments', error);
    }
  };
  
  const handleAddForumPost = async (title: string, content: string) => {
    try {
    if (!currentUser) return false;
    await db.addForumPost({ 
      userId: currentUser.id, 
      userName: currentUser.name,
      userAvatar: currentUser.avatar,
      title, 
      content 
    });
    await fetchForumData();
      return true;
    } catch (error: any) {
      console.error('handleAddForumPost failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
      return false;
    }
  };

  const handleAddComment = async (content: string, sharedPlanId?: string) => {
    try {
    if (!currentUser || !activeForumPost) return false;

    let commentData: Parameters<typeof db.addCommentToPost>[0] = {
        postId: activeForumPost.id,
        userId: currentUser.id,
        userName: currentUser.name,
        userAvatar: currentUser.avatar,
        content,
    };
    
    if (sharedPlanId && activeForumPost.id === SHARE_PLAN_POST_ID) {
        const planToShare = learningPlans.find(p => p.id === sharedPlanId);
        if (planToShare) {
            try {
                const description = await summarizeLearningPlan(planToShare, currentUser.model);
                commentData.sharedPlanTitle = planToShare.title;
                commentData.sharedPlanDescription = description;
                commentData.sharedPlanTopic = planToShare.topic;
            } catch (error) {
                console.error("Failed to summarize plan:", error);
            }
        }
    }

    await db.addCommentToPost(commentData);
    
    const comments = await db.getCommentsForPost(activeForumPost.id);
    setActiveForumPostComments(comments);
    const freshPost = await db.getForumPost(activeForumPost.id);
    setActiveForumPost(freshPost);
    await fetchForumData();
      return true;
    } catch (error: any) {
      console.error('handleAddComment failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
      return false;
    }
  };

  const handleVoteOnPost = async (postId: string, voteType: 'up' | 'down') => {
    if (!currentUser) return;
    
    const optimisticUpdate = (post: ForumPost) => {
        const userVote = post.userVotes?.[currentUser.id];
        let { upvotes = 0, downvotes = 0 } = post;
        const userVotes = { ...(post.userVotes || {}) };

        if (userVote === voteType) {
            delete userVotes[currentUser.id];
            if(voteType === 'up') upvotes--; else downvotes--;
        } else if (userVote) {
            userVotes[currentUser.id] = voteType;
            if (voteType === 'up') { upvotes++; downvotes--; } 
            else { upvotes--; downvotes++; }
        } else {
            userVotes[currentUser.id] = voteType;
            if(voteType === 'up') upvotes++; else downvotes++;
        }
        return { ...post, upvotes, downvotes, userVotes };
    };

    setForumPosts(posts => posts.map(p => p.id === postId ? optimisticUpdate(p) : p));
    if (activeForumPost?.id === postId) {
        setActiveForumPost(prev => prev ? optimisticUpdate(prev) : null);
    }
    
    try { await db.handleVote('forumPosts', postId, currentUser.id, voteType); } catch (error) { console.error('Vote failed', error); fetchForumData(); }
  };

  const handleVoteOnComment = async (commentId: string, voteType: 'up' | 'down') => {
      if (!currentUser || !activeForumPost) return;
      
      const optimisticUpdate = (comment: ForumComment) => {
          const userVote = comment.userVotes?.[currentUser.id];
          let { upvotes = 0, downvotes = 0 } = comment;
        const userVotes = { ...(comment.userVotes || {}) };

          if (userVote === voteType) {
              delete userVotes[currentUser.id];
              if(voteType === 'up') upvotes--; else downvotes--;
          } else if (userVote) {
              userVotes[currentUser.id] = voteType;
              if (voteType === 'up') { upvotes++; downvotes--; } 
              else { upvotes--; downvotes++; }
          } else {
              userVotes[currentUser.id] = voteType;
              if(voteType === 'up') upvotes++; else downvotes++;
          }
          return { ...comment, upvotes, downvotes, userVotes };
      };
      
      setActiveForumPostComments(comments => comments.map(c => c.id === commentId ? optimisticUpdate(c) : c));

      try { await db.handleVote('forumComments', commentId, currentUser.id, voteType); } catch (error) { console.error('Vote failed', error); fetchForumData(); }
  };


  const handleViewFullChat = () => {
    openOverlay('VIEWING_CHAT');
    setIsChatOpen(false);
  };

  const handleBackFromView = () => {
    setViewState(previousViewState);
  };
  
  const handleUpdateUser = async (updates: Partial<AppUser>): Promise<{ success: boolean, message: string }> => {
    if (!currentUser) return { success: false, message: 'No user logged in.' };
    try {
      return await db.updateUser(currentUser.id, updates);
    } catch (error: any) {
      return { success: false, message: error?.message || 'Could not save.' };
    }
  };

  const handleDeleteAllPlans = async () => {
    try {
      if(!currentUser) return;
      if (window.confirm("Are you sure you want to delete ALL of your learning plans? This action is permanent and cannot be undone.")) {
        await db.deleteAllPlansForUser(currentUser.id);
        setLearningPlans([]);
        if (activePlan) {
            handleStartNewPlan();
        }
        alert("All learning plans have been deleted.");
      }
    } catch (error: any) {
      console.error('handleDeleteAllPlans failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
    }
  };

  const handleExportData = async () => {
    try {
    if (!currentUser) return;
    await db.exportUserData(currentUser.id);
    } catch (error: any) {
      console.error('handleExportData failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
    }
  };

  const handleImportData = async (file: File): Promise<{ success: boolean, message: string }> => {
      if (!currentUser) return { success: false, message: "You must be logged in to import data." };
      
      try {
          const text = await file.text();
          const data: ExportData = JSON.parse(text);
          const result = await db.importUserData(currentUser.id, data);

          if (result.success) {
              alert(result.message);
              window.location.reload();
          }
          return result;
      } catch (error) {
          console.error("Import error:", error);
          return { success: false, message: "Failed to read or parse the import file. Please ensure it's a valid backup." };
      }
  };

  const handleClearDatabase = () => {
    setAuthView('RESET');
  };

  const handleResetFromResetPage = async () => {
    await db.clearEntireDatabase();
    alert("All application data has been cleared. The application will now reload.");
    window.location.href = '/';
  };
  
  const handleAuthViewChange = (newView: AuthViewState) => {
    setRegistrationSuccessMessage('');
    setAuthView(newView);
  };
  
  const handleInviteUser = async (planId: string, email: string): Promise<{success: boolean, message: string}> => {
    try {
      await db.sendInvitation(planId, email);
      return { success: true, message: `Invitation sent successfully to ${email}!` };
    } catch (error: any) {
        return { success: false, message: error.message || "Failed to send invitation." };
    }
  };

  const handleViewInvitations = () => openOverlay('VIEWING_INVITATIONS');

  const handleViewLiveChat = () => openOverlay('VIEWING_LIVE_CHAT');
  
  const handleRespondToInvitation = async (invitationId: string, status: 'accepted' | 'declined') => {
    try {
      await db.respondToInvitation(invitationId, status);
      await fetchInvitationsForUser();
      if (status === 'accepted') {
          await fetchPlansForUser(currentUser!.id);
      }
    } catch (error: any) {
      console.error('handleRespondToInvitation failed', error);
      alert(error?.message || 'Something went wrong. Please try again.');
    }
  };

  const handleSetPlanOfTheWeek = async (commentId: string) => {
      if (!currentUser?.isAdmin || !activeForumPost) return;
      try {
          await db.setPlanOfTheWeek(commentId);
          // Refresh comments to show the new "Featured" status
          const comments = await db.getCommentsForPost(activeForumPost.id);
          setActiveForumPostComments(comments);
          alert("Plan of the week has been updated!");
      } catch (error) {
          console.error("Failed to set plan of the week", error);
          alert("Error: Could not set plan of the week.");
      }
  };


  const renderAuthContent = () => {
    switch (authView) {
      case 'LOGIN':
        return <Login 
                    onLogin={handleLogin} 
                    successMessage={registrationSuccessMessage}
                />;
      case 'REGISTER':
        return <Register onRegister={handleRegister} />;
      case 'LANDING':
      default:
        return <LandingPage onNavigate={handleAuthViewChange} />;
    }
  }
  
  const renderAuth = () => {
    return (
      <div className="h-full w-full">
        <PublicHeader
          currentView={authView}
          onNavigate={handleAuthViewChange}
        />
        {renderAuthContent()}
      </div>
    );
  }

  const renderMainContent = () => {
    switch(viewState) {
      case 'VIEWING_PROFILE':
        return <ProfileView user={currentUser!} onSave={handleUpdateUser} onBack={handleBackFromView} learningPlans={learningPlans} />;
      case 'VIEWING_SETTINGS':
        return <SettingsView 
                  user={currentUser!}
                  learningPlans={learningPlans}
                  onBack={handleBackFromView} 
                  onSave={handleUpdateUser}
                  onDeleteAllPlans={handleDeleteAllPlans}
                  onDeletePlan={handleDeletePlan}
                  onExportData={handleExportData}
                  onImportData={handleImportData}
                  onClearDatabase={handleClearDatabase}
                />;
      case 'VIEWING_ADMIN':
        return <AdminView user={currentUser!} onBack={() => setViewState(previousViewState)} />;
      case 'VIEWING_CHAT':
        return <ChatView
                  messages={chatHistory}
                  isSending={isSendingMessage}
                  onSendMessage={handleSendMessage}
                  onBack={handleBackFromView}
                  activePlan={activePlan}
                  activeLesson={activeLesson}
                />;
      case 'VIEWING_LIVE_CHAT':
        return <LiveChatView user={currentUser!} onBack={handleBackFromView} />;
      case 'VIEWING_NOTES':
        return <NotesView
                    notes={notes}
                    onAddNote={handleAddNote}
                    onUpdateNote={handleUpdateNote}
                    onDeleteNote={handleDeleteNote}
                    onBack={handleBackFromView}
                />;
      case 'VIEWING_FORUM':
        return <ForumView 
                  user={currentUser!}
                  posts={forumPosts}
                  onAddPost={handleAddForumPost}
                  onViewPost={handleViewForumPost}
                  onBack={handleBackFromView}
                />;
      case 'VIEWING_FORUM_POST':
        return activeForumPost ? <ForumPostView 
                  user={currentUser!}
                  post={activeForumPost}
                  comments={activeForumPostComments}
                  learningPlans={learningPlans}
                  onAddComment={handleAddComment}
                  onVoteOnPost={handleVoteOnPost}
                  onVoteOnComment={handleVoteOnComment}
                  onCreatePlan={handleCreateNewPlan}
                  onBack={() => setViewState('VIEWING_FORUM')}
                  onSetPlanOfTheWeek={handleSetPlanOfTheWeek}
                /> : <LiveProgressView title="Loading Post..." steps={[]} />;
      case 'VIEWING_INVITATIONS':
        return <InvitationsView
                    invitations={invitations}
                    onRespond={handleRespondToInvitation}
                    onBack={handleBackFromView}
                />;
      case 'SHOWING_PROGRESS':
        return <LiveProgressView 
                  title={progressTitle}
                  steps={progressSteps}
                  error={progressError}
                  onBack={() => setViewState(previousViewState || 'WELCOME')}
               />;
      case 'VIEWING_PLAN':
        return activePlan && currentUser ? <LearningPlanView plan={activePlan} user={currentUser} onStartLesson={(lesson) => handleStartLesson(lesson, activePlan)} onStartModuleQuiz={handleStartModuleQuiz} onGenerateLessons={m => handleGenerateLessons(m, activePlan)} onInviteUser={handleInviteUser} /> : <WelcomeScreen user={currentUser!} onCreatePlan={handleCreateNewPlan} learningPlans={learningPlans} onSelectPlan={handleSelectPlan} onGenerateLessons={(m, p) => { setActivePlan(p); handleGenerateLessons(m, p); }} onResumeLesson={handleResumeLesson} />;
      case 'VIEWING_LESSON':
        return activeLesson && activePlan && currentUser ? (
          <LessonView
            plan={activePlan}
            lesson={activeLesson}
            onBackToPlan={handleBackToPlan}
            onCompleteLesson={handleLessonCompletion}
            onSelectLesson={l => handleStartLesson(l, activePlan)}
            model={currentUser.model}
            onGenerateExercises={handleGenerateExercisesForLesson}
          />
        ) : <LiveProgressView title="Loading Lesson..." steps={[]} />;
      case 'TAKING_QUIZ':
        return activeModuleForQuiz && activePlan ? (
          <QuizView
            key={activeModuleForQuiz.title + (activeModuleForQuiz.quizScore || 'new')}
            module={activeModuleForQuiz}
            onQuizComplete={handleQuizComplete}
            onBackToPlan={handleBackToPlan}
          />
        ) : <LiveProgressView title="Loading Quiz..." steps={[]} />;
      case 'VIEWING_QUIZ_RESULTS':
        return activeModuleForQuiz ? (
            <QuizResultsView
                module={activeModuleForQuiz}
                userAnswers={quizUserAnswers}
                onContinue={handleContinueAfterQuiz}
                onRetakeQuiz={() => handleRetakeQuiz(activeModuleForQuiz)}
                onBackToPlan={handleBackToPlan}
            />
        ) : <LiveProgressView title="Loading Results..." steps={[]} />;
      case 'WELCOME':
      default:
        return <WelcomeScreen user={currentUser!} onCreatePlan={handleCreateNewPlan} learningPlans={learningPlans} onSelectPlan={handleSelectPlan} onGenerateLessons={(m, p) => { setActivePlan(p); handleGenerateLessons(m, p); }} onResumeLesson={handleResumeLesson} />;
    }
  };

  if (!isAuthReady) {
    return (
        <div className="h-dvh" />
    );
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden">
      {
        authView === 'RESET' ? (
          <ResetApplication onConfirmReset={handleResetFromResetPage} onCancel={() => setAuthView('LOGIN')} />
        ) : !currentUser ? (
          renderAuth()
        ) : (
          <div className="mx-auto flex h-full w-full max-w-[1720px]">
            <Sidebar
              isOpen={isSidebarOpen}
              onClose={() => setIsSidebarOpen(false)}
              user={currentUser}
              learningPlans={learningPlans}
              activePlan={activePlan}
              activeView={viewState}
              onSelectPlan={handleSelectPlan}
              onStartNewPlan={handleStartNewPlan}
              onViewNotes={handleViewNotes}
              onViewForum={handleViewForum}
              onViewLiveChat={handleViewLiveChat}
              forumPosts={forumPosts}
              onViewForumPost={handleViewForumPost}
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <TopBar
                user={currentUser}
                onOpenSidebar={() => setIsSidebarOpen(true)}
                onLogout={handleLogout}
                plan={activePlan}
                lesson={activeLesson}
                onSelectLesson={activePlan && (viewState === 'VIEWING_LESSON' || viewState === 'VIEWING_CHAT') ? l => handleStartLesson(l, activePlan) : undefined}
                onToggleChat={() => setIsChatOpen(!isChatOpen)}
                onViewProfile={handleViewProfile}
                onViewSettings={handleViewSettings}
                onViewAdmin={handleViewAdmin}
                pendingInvitationCount={invitations.length}
                onViewInvitations={handleViewInvitations}
              />
              <main className="relative min-h-0 flex-1">{renderMainContent()}</main>
            </div>
            <ChatWidget 
              isOpen={isChatOpen}
              onClose={() => setIsChatOpen(false)}
              messages={chatHistory}
              isSending={isSendingMessage}
              onSendMessage={handleSendMessage}
              onViewFullChat={handleViewFullChat}
            />
          </div>
        )
      }
    </div>
  );
};

export default App;
