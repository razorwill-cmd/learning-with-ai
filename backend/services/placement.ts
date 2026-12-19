import crypto from 'crypto';
import { pool } from './database';
import * as plans from './planService';
import { assertBudget, generatePlacementQuiz, runAs } from './aiService';

interface StoredQuestion {
  id: string;
  moduleId: string;
  moduleTitle: string;
  question: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
}

interface PlacementSession {
  userId: string;
  planId: string;
  targetModuleIds: string[];
  questions: StoredQuestion[];
  expiresAt: number;
}

const sessions = new Map<string, PlacementSession>();
const TTL_MS = 30 * 60 * 1000;

const prune = () => {
  const now = Date.now();
  for (const [k, v] of sessions) if (v.expiresAt <= now) sessions.delete(k);
  if (sessions.size > 500) {
    const oldest = [...sessions.entries()].sort((a, b) => a[1].expiresAt - b[1].expiresAt).slice(0, 100);
    for (const [k] of oldest) sessions.delete(k);
  }
};

export const startPlacement = async (planId: string, userId: string) => {
  prune();
  const plan = await plans.getPlan(planId, userId);
  if (!plan) throw Object.assign(new Error('Course not found.'), { status: 404 });
  const remaining = plan.modules.filter(m => !m.quizPassed);
  if (!remaining.length) throw Object.assign(new Error('You have already completed every module in this course.'), { status: 400 });

  const targetModules = remaining.slice(0, 5);
  await assertBudget(userId);
  const raw = await runAs(userId, () =>
    generatePlacementQuiz(
      plan.title,
      targetModules.map(m => ({ title: m.title, description: m.description || '' })),
    ),
  );
  if (!raw.length) throw Object.assign(new Error('Could not build a placement quiz right now. Please try again.'), { status: 502 });

  const questions: StoredQuestion[] = raw.map((q: any, i: number) => {
    const mod = targetModules[q.moduleIndex] ?? targetModules[i % targetModules.length];
    return {
      id: `pq-${i}`,
      moduleId: mod.id,
      moduleTitle: mod.title,
      question: q.question,
      options: q.options,
      correctOptionIndex: q.correctOptionIndex,
      explanation: q.explanation,
    };
  });

  const sessionId = crypto.randomBytes(12).toString('base64url');
  sessions.set(sessionId, {
    userId,
    planId,
    targetModuleIds: targetModules.map(m => m.id),
    questions,
    expiresAt: Date.now() + TTL_MS,
  });
  return {
    sessionId,
    questions: questions.map(({ id, moduleId, moduleTitle, question, options }) => ({ id, moduleId, moduleTitle, question, options })),
  };
};

export const submitPlacement = async (planId: string, userId: string, sessionId: unknown, answers: unknown) => {
  prune();
  if (typeof sessionId !== 'string' || !sessions.has(sessionId)) {
    throw Object.assign(new Error('This placement session has expired. Start a new one.'), { status: 400 });
  }
  const sess = sessions.get(sessionId)!;
  if (sess.userId !== userId || sess.planId !== planId) {
    throw Object.assign(new Error('Placement session does not match this course.'), { status: 403 });
  }
  sessions.delete(sessionId);

  const ansMap = answers && typeof answers === 'object' ? (answers as Record<string, unknown>) : {};
  const byModule = new Map<string, { title: string; total: number; right: number }>();
  let score = 0;

  const results = sess.questions.map(q => {
    const chosenIdx = Number(ansMap[q.id]);
    const correct = Number.isInteger(chosenIdx) && chosenIdx === q.correctOptionIndex;
    if (correct) score++;
    const cur = byModule.get(q.moduleId) ?? { title: q.moduleTitle, total: 0, right: 0 };
    cur.total++;
    if (correct) cur.right++;
    byModule.set(q.moduleId, cur);
    return {
      id: q.id,
      moduleId: q.moduleId,
      moduleTitle: q.moduleTitle,
      question: q.question,
      correct,
      chosenOption: Number.isInteger(chosenIdx) && q.options[chosenIdx] ? q.options[chosenIdx] : null,
      correctOption: q.options[q.correctOptionIndex],
      explanation: q.explanation,
    };
  });

  const now = Date.now();
  const skippedModules: { id: string; title: string }[] = [];
  // Only skip a contiguous prefix of mastered modules so earlier unmastered modules never remain locked behind skipped ones.
  for (const moduleId of sess.targetModuleIds) {
    const stat = byModule.get(moduleId);
    if (!stat || stat.total === 0 || stat.right !== stat.total) break;
    skippedModules.push({ id: moduleId, title: stat.title });
    const [lessons]: any[] = await pool.query('SELECT id FROM plan_lessons WHERE moduleId = ?', [moduleId]);
    for (const l of lessons) {
      await pool.query('INSERT IGNORE INTO lesson_progress (userId, lessonId, completedAt) VALUES (?, ?, ?)', [userId, l.id, now]);
    }
    await pool.query(
      `INSERT INTO quiz_progress (userId, moduleId, passed, bestScore, attempts, updatedAt, passedAt)
       VALUES (?, ?, TRUE, 100, 1, ?, ?)
       ON DUPLICATE KEY UPDATE passedAt = IF(NOT passed, VALUES(updatedAt), passedAt), passed = TRUE, bestScore = GREATEST(bestScore, 100), attempts = attempts + 1, updatedAt = VALUES(updatedAt)`,
      [userId, moduleId, now, now],
    );
  }

  return { score, total: sess.questions.length, skippedModules, results };
};
