// The rules for a lesson's quick review questions, apart from the database and the AI.
import { QuizQuestion } from '../types';

// Where a lesson's question sits among its module's review cards. A quiz has at most 50 questions, so they never meet.
export const lessonCard = (lessonPosition: number, n: number) => 1000 + lessonPosition * 10 + n;

const MOST = 3, FEWEST = 2;
const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0;

export const usableQuestions = (raw: unknown): QuizQuestion[] => {
  const good = (Array.isArray(raw) ? raw : []).filter((q: any) =>
    text(q?.question) && text(q.explanation) && Array.isArray(q.options) && q.options.length === 4 && q.options.every(text)
    && new Set(q.options.map((o: string) => o.trim().toLowerCase())).size === 4
    && Number.isInteger(q.correctOptionIndex) && q.correctOptionIndex >= 0 && q.correctOptionIndex < 4)
    .slice(0, MOST).map((q: any): QuizQuestion => ({ question: q.question, options: q.options, correctOptionIndex: q.correctOptionIndex, explanation: q.explanation }));
  return good.length >= FEWEST ? good : [];
};

// Whether a card says something about a lesson: a quiz question about every lesson in its module, a lesson's question
// only about its own.
export const isAbout = (cardPosition: number, lessonPosition: number) => cardPosition < 1000 || Math.floor((cardPosition - 1000) / 10) === lessonPosition;
