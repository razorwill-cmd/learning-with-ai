// The quick review after a lesson: two or three questions, written once per lesson while someone reads it. The answers
// become review cards (reviewService.ts), so what was missed comes back in Review and Weak spots.
import { QuizQuestion } from '../types';
import { assertBudget, runAs, toAiError, writeQuickReview } from './aiService';
import { pool } from './database';
import { getTutorContext } from './planService';
import { lessonCard, usableQuestions } from './quickQuestions';
import { addLessonCard } from './reviewService';

interface Row { title: string; moduleId: string; position: number; contentParts: any[] | null; version?: string; questions: QuizQuestion[] }
const json = (v: any) => (typeof v === 'string' ? JSON.parse(v) : v);
const lessonRow = async (lessonId: string, withContent = false): Promise<Row | null> => {
  const [rows]: any[] = await pool.query(`SELECT title, moduleId, position, quickReview${withContent ? ', contentParts, MD5(CAST(contentParts AS CHAR)) AS version' : ''} FROM plan_lessons WHERE id = ?`, [lessonId]);
  if (!rows.length) return null;
  const { quickReview, contentParts, ...rest } = rows[0];
  return { ...rest, contentParts: json(contentParts ?? null), questions: json(quickReview) ?? [] };
};

// Writes the questions if the lesson has none yet. Nobody waits for this, so a failure is only logged: the lesson then
// ends without a review, and the next time it is opened this is tried again.
const writing = new Set<string>();
export const prepareQuickReview = async (userId: string, planId: string, lessonId: string): Promise<void> => {
  if (writing.has(lessonId)) return;
  writing.add(lessonId);
  try {
    const l = await lessonRow(lessonId, true);
    if (!l?.contentParts?.length || l.questions.length) return;
    await assertBudget(userId);
    const plan = await getTutorContext(planId);
    const questions = usableQuestions(await runAs(userId, () => writeQuickReview({ planTitle: plan?.title ?? '', title: l.title, parts: l.contentParts!, preferences: plan?.preferences })));
    if (!questions.length) { console.log('[quick review] no usable questions'); return; }
    // Not if the lesson was rewritten meanwhile.
    await pool.query('UPDATE plan_lessons SET quickReview = ? WHERE id = ? AND quickReview IS NULL AND MD5(CAST(contentParts AS CHAR)) = ?', [JSON.stringify(questions), lessonId, l.version]);
  } catch (e) {
    console.log('[quick review] not written:', toAiError(e).message);
  } finally {
    writing.delete(lessonId);
  }
};

// The questions this person has not answered yet, without the right answers.
export const openQuestions = async (userId: string, lessonId: string): Promise<{ n: number; question: string; options: string[] }[]> => {
  const l = await lessonRow(lessonId);
  if (!l?.questions.length) return [];
  const [rows]: any[] = await pool.query('SELECT position FROM review_cards WHERE userId = ? AND moduleId = ? AND position BETWEEN ? AND ?', [userId, l.moduleId, lessonCard(l.position, 0), lessonCard(l.position, 9)]);
  const answered = new Set(rows.map((r: any) => r.position));
  return l.questions.map((q, n) => ({ n, question: q.question, options: q.options })).filter(q => !answered.has(lessonCard(l.position, q.n)));
};

export const answerQuestion = async (userId: string, lessonId: string, n: number, answer: unknown) => {
  const l = await lessonRow(lessonId);
  const q = l?.questions[n];
  if (!l || !q) return null;
  if (typeof answer !== 'string' || !q.options.includes(answer)) throw Object.assign(new Error('Please choose one of the answers.'), { status: 400 });
  const correctOption = q.options[q.correctOptionIndex], correct = answer === correctOption;
  await addLessonCard(userId, l.moduleId, lessonCard(l.position, n), correct);
  return { correct, correctOption, explanation: q.explanation };
};
