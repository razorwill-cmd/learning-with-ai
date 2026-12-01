import { LearningPlan } from '../types';

// The sample course every new account starts with (backend/services/sampleCourse.ts). Its topic marks it.
export const SAMPLE_TOPIC = 'Learn how to learn (sample course)';
export const isSample = (plan: LearningPlan) => plan.topic === SAMPLE_TOPIC;
