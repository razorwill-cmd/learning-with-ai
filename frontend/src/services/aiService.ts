// AI calls go through the backend, which holds the Claude API key.
// The `model` arguments are kept so existing callers work; the server picks the model.
import * as db from './db';
import { LearningPlan, Lesson, PlanPreferences, QuizQuestion, Module, FormattedCodePart, ExerciseFeedback, TopicOfTheDay, FurtherReadingResource } from '../types';

export interface Part { text?: string; inlineData?: { mimeType: string; data: string } }
interface ChatTurn { role: 'user' | 'assistant'; text: string; image?: { mimeType: string; data: string } }
export interface Chat { sendMessageStream(args: { message: Part[] }): Promise<AsyncIterable<{ text: string }>> }

export const generateModuleListAndTitle = (topic: string, preferences: PlanPreferences): Promise<db.PlanOutline> =>
    db.aiTask('plan', { topic, preferences });

export const generateLessonsForModule = (module: Pick<Module, 'title' | 'description'>, preferences?: PlanPreferences): Promise<Omit<Lesson, 'id' | 'completed'>[]> =>
    db.aiTask('lessons', { title: module.title, description: module.description, preferences });

export const generateQuizForModule = (module: Module, preferences?: PlanPreferences): Promise<QuizQuestion[]> =>
    db.aiTask('quiz', { title: module.title, lessons: (module.lessons || []).map(l => ({ title: l.title, description: l.description })), preferences });

export const generateLessonContent = (lesson: Lesson, planTitle: string, preferences?: PlanPreferences): Promise<FormattedCodePart[]> =>
    db.aiTask('content', { planTitle, title: lesson.title, description: lesson.description, concepts: lesson.concepts, preferences });

export const generateLessonExercises = (lesson: Lesson, preferences?: PlanPreferences): Promise<FormattedCodePart[]> =>
    db.aiTask('exercises', { title: lesson.title, description: lesson.description, concepts: lesson.concepts, preferences });

// Where the learner is. Read at every message, so the tutor follows along as they move between lessons.
export interface TutorPlace { planId?: string; lessonId?: string }

export const createChat = (place: () => TutorPlace): Chat => {
    const history: ChatTurn[] = [];
    return {
        async sendMessageStream({ message }) {
            const image = message.find(p => p.inlineData)?.inlineData;
            const turn: ChatTurn = { role: 'user', text: message.map(p => p.text || '').join(''), ...(image ? { image } : {}) };
            const body = await db.aiChat({ ...place(), messages: [...history, turn] });
            return (async function* () {
                const reader = body.getReader();
                const decoder = new TextDecoder();
                let full = '';
                for (;;) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    const text = decoder.decode(value, { stream: true });
                    full += text;
                    yield { text };
                }
                // Saved only after a complete answer. Image data is dropped so later messages stay small.
                history.push({ role: 'user', text: turn.text || '(image)' }, { role: 'assistant', text: full || '(no answer)' });
            })();
        },
    };
};

export const checkExerciseAnswer = async (exercisePart: FormattedCodePart, userAnswer: string, _model: string): Promise<ExerciseFeedback | null> => {
    try {
        return await db.aiTask<ExerciseFeedback>('check', { question: exercisePart.question || 'The question was not provided.', userAnswer });
    } catch (error) {
        console.error('Error checking exercise answer:', error);
        return null;
    }
};

export const getTopicOfTheDay = async (_model: string): Promise<TopicOfTheDay> => {
    try {
        return await db.aiTask<TopicOfTheDay>('topic');
    } catch (error) {
        console.error('Error getting Topic of the Day:', error);
        return { topic: 'The Science of Laughter', funFact: 'Did you know that laughing can increase your blood flow by 20%?' };
    }
};

export const getFurtherReading = async (topic: string, _model: string): Promise<{ summary: string; resources: FurtherReadingResource[] }> => {
    try {
        return await db.aiTask('reading', { topic });
    } catch (error) {
        console.error('Error getting further reading resources:', error);
        return { summary: 'Sorry, there was an error finding additional resources for you at this time.', resources: [] };
    }
};

export const summarizeLearningPlan = async (plan: LearningPlan, _model: string): Promise<string> => {
    try {
        return (await db.aiTask<{ description: string }>('summary', { title: plan.title, modules: plan.modules.map(m => m.title) })).description;
    } catch (error) {
        console.error('Error summarizing learning plan:', error);
        return 'This is a comprehensive plan covering several key modules to build expertise on the topic.';
    }
};
