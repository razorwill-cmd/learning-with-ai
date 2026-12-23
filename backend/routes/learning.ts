import express from 'express';
import { themeLabHtml } from '../services/labTheme';
import * as plans from '../services/planService';
import { recordXapiEvent } from '../services/xapi';
import { buildScorm12Package } from '../services/scormExport';
import * as scormPlayer from '../services/scormPlayer';
import * as courseShares from '../services/courseShares';
import * as placement from '../services/placement';
import * as knowledgeGraph from '../services/knowledgeGraph';
import * as analytics from '../services/analytics';
import * as planner from '../services/planner';
import * as portfolios from '../services/portfolios';
import * as quick from '../services/quickReview';
import * as review from '../services/reviewService';
import * as highlights from '../services/highlights';
import * as flashcards from '../services/flashcards';
import * as projects from '../services/projectService';
import * as certs from '../services/certificates';
import * as transcripts from '../services/transcripts';
import { indexedPage, MaterialError, planMaterial, saveMaterial } from '../services/materials';
import { currentImport, getImport, readAgain, removeImport, startImport } from '../services/imports';
import { addPiece, finishUpload, PIECE_BYTES, startUpload, UploadError } from '../services/uploads';
import { dismissJob, getJob, listJobs, prepareAfterFinishing, prepareAhead, startJob, previewCourse } from '../services/jobs';
import { handleLessonGenerationStream } from '../services/lessonStream';
import { assertBudget, explainQuestion, generateAudioOverview, generateExplainerScene, generateInteractiveLab, generateNextPaths, generatePodcastReply, generateRemediation, generateRoleplayReply, gradeRoleplay, PodcastStyle, runAs, teachBack, toAiError } from '../services/aiService';
import { freezeStreakDay, getHeatmap, getStreak, recordActivity, tzOf } from '../services/activity';
import { pool } from '../services/database';
import { isDemoMode } from '../services/demo';
import * as tts from '../services/tts';
import * as explainer from '../services/explainer';
import { outline, parseStored, toStored } from '../services/explainerScene';
import { reminderKey, reminderSettings, sendTest, subscribe, unsubscribe } from '../services/reminders';
import { DAY, MIN15, authMiddleware, learned, lessonOk, limited, moduleOk, planMember, planOwner, saved, selfOnly, sendError, text, wordCount } from './shared';

const projectRoute = (fn: (req: express.Request) => Promise<any>) => async (req: express.Request, res: express.Response) => {
  try { res.json(await fn(req)); } catch (error: any) {
    if (error?.status === 400) return res.status(400).json({ message: error.message });
    const e = toAiError(error); res.status(e.status).json({ message: e.message });
  }
};

const materialRoute = (fn: (req: express.Request) => Promise<unknown>) => async (req: express.Request, res: express.Response) => {
  try { res.json(await fn(req)); } catch (error) {
    if (error instanceof UploadError || error instanceof MaterialError) return res.status(error.status).json({ message: error.message });
    throw error;
  }
};

export const mountLearningRoutes = (app: express.Express) => {
  // --- Plans ---
  app.get('/api/users/:userId/plans', authMiddleware, selfOnly, async (req, res) => res.json(await plans.getPlansForUser(req.params.userId, req.query.summary === '1')));
  app.delete('/api/users/:userId/plans', authMiddleware, selfOnly, async (req, res) => { await plans.deleteAllPlansForUser(req.params.userId); res.status(204).send(); });

  app.get('/api/plans/:planId', authMiddleware, planMember, async (req, res) => res.json(await plans.getPlan(req.params.planId, req.user!.id)));
  app.get('/api/plans/:planId/material/pages/:page', authMiddleware, planMember, async (req, res) => {
    const page = Number(req.params.page);
    if (!/^[1-9]\d{0,3}$/.test(req.params.page) || page > 5000) return res.status(400).json({ message: 'Invalid textbook page.' });
    const material = await planMaterial(req.params.planId);
    const passage = material && indexedPage(material.text, page);
    if (!material || !passage) return res.status(404).json({ message: 'There is no indexed text for this page.' });
    res.set('Cache-Control', 'private, no-store').json({ name: material.name, text: passage });
  });
  app.get('/api/plans/:planId/export', authMiddleware, planMember, async (req, res) => res.json(await plans.exportSingleCourse(req.params.planId, req.user!.id)));
  app.post('/api/plans/import', authMiddleware, async (req, res) => {
    try { res.status(201).json(await plans.importSingleCourse(req.user!.id, req.body)); } catch (e: any) { sendError(res, e); }
  });
  app.get('/api/plans/:planId/share', authMiddleware, planOwner, async (req, res) => res.json({ share: await courseShares.getShare(req.params.planId) }));
  app.post('/api/plans/:planId/share', authMiddleware, planOwner, async (req, res) => res.status(201).json(await courseShares.createShare(req.params.planId, req.user!.id)));
  app.delete('/api/plans/:planId/share', authMiddleware, planOwner, async (req, res) => { await courseShares.revokeShare(req.params.planId); res.status(204).send(); });
  app.get('/api/shared/:token', async (req, res) => {
    const shared = await courseShares.lookupSharedCourse(req.params.token);
    return shared ? res.json(shared) : res.status(404).json({ message: 'This shared course link is invalid or has been revoked.' });
  });
  app.post('/api/shared/:token/clone', authMiddleware, async (req, res) => {
    try {
      const cloned = await courseShares.cloneSharedCourse(req.params.token, req.user!.id);
      return cloned ? res.status(201).json(cloned) : res.status(404).json({ message: 'This shared course link is invalid or has been revoked.' });
    } catch (e: any) { sendError(res, e); }
  });
  app.post('/api/plans/:planId/placement/start', authMiddleware, planMember, async (req, res) => {
    try { res.json(await placement.startPlacement(req.params.planId, req.user!.id)); } catch (error: any) {
      if (error?.status) return res.status(error.status).json({ message: error.message });
      const e = toAiError(error); res.status(e.status).json({ message: e.message });
    }
  });
  app.post('/api/plans/:planId/placement/submit', authMiddleware, planMember, learned, async (req, res) => {
    try { res.json(await placement.submitPlacement(req.params.planId, req.user!.id, req.body?.sessionId, req.body?.answers)); } catch (e: any) { sendError(res, e); }
  });

  app.delete('/api/plans/:planId', authMiddleware, planOwner, async (req, res) => { await plans.deletePlan(req.params.planId); res.status(204).send(); });

  app.put('/api/plans/:planId/settings', authMiddleware, planMember, async (req, res) => {
    if ((await plans.getPlanMeta(req.params.planId))!.ownerId !== req.user!.id) return res.status(403).json({ message: 'Only the owner can change this.' });
    const settings: { useSources?: boolean; autoWrite?: boolean } = {};
    for (const name of ['useSources', 'autoWrite'] as const) if (typeof req.body[name] === 'boolean') settings[name] = req.body[name];
    if (!Object.keys(settings).length) return res.status(400).json({ message: 'Invalid setting.' });
    await plans.setPlanSettings(req.params.planId, settings);
    return res.status(204).send();
  });

  // --- Lessons, Quizzes & Teach-back ---
  app.post('/api/plans/:planId/modules/:moduleId/quiz/result', authMiddleware, planMember, moduleOk, learned, async (req, res) => {
    const out = await plans.gradeQuiz(req.user!.id, req.params.moduleId, req.body.answers);
    void (async () => {
      try {
        const [[meta]]: any[] = await pool.query(
          'SELECT m.title AS modTitle, p.title AS planTitle FROM plan_modules m JOIN learning_plans p ON p.id = m.planId WHERE m.id = ? LIMIT 1',
          [req.params.moduleId],
        );
        await recordXapiEvent({
          userId: req.user!.id,
          verb: out.passed ? 'passed' : 'failed',
          objectType: 'quiz',
          objectId: req.params.moduleId,
          objectName: meta?.modTitle ? `Quiz: ${meta.modTitle}` : 'Module Quiz',
          courseName: meta?.planTitle ? String(meta.planTitle) : undefined,
          scoreRaw: out.score,
          success: out.passed,
          completion: true,
        });
      } catch { /* ignore */ }
    })();
    res.json(out);
  });
  app.get('/api/plans/:planId/export/scorm12', authMiddleware, planMember, async (req, res) => {
    const plan = await plans.getPlan(req.params.planId, req.user!.id);
    if (!plan) return res.status(404).json({ message: 'Course not found.' });
    const { filename, buffer } = buildScorm12Package(plan);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  });

  // --- SCORM 1.2 / 2004 Player Runtime & Asset Serving ---
  app.get('/api/scorm', authMiddleware, async (req, res) => {
    res.json(await scormPlayer.listScormPackages(req.user!.id, Boolean(req.user!.isAdmin)));
  });
  app.get('/api/scorm/:id/cmi', authMiddleware, async (req, res) => {
    res.json(await scormPlayer.getScormCmi(req.params.id, req.user!.id));
  });
  app.put('/api/scorm/:id/cmi', authMiddleware, async (req, res) => {
    try {
      res.json(await scormPlayer.saveScormCmi(req.params.id, req.user!.id, req.body?.cmi || {}));
    } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      res.status(500).json({ message: 'Failed to save SCORM progress.' });
    }
  });
  app.get('/api/scorm/:id/content/*', authMiddleware, async (req, res) => {
    const relPath = String((req.params as any)[0] || '');
    const file = await scormPlayer.getScormFile(req.params.id, relPath);
    if (!file) return res.status(404).send('Not found');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
    res.setHeader('Cache-Control', file.mimeType.startsWith('text/html') ? 'no-store' : 'private, max-age=300');
    res.send(file.data);
  });
  app.post('/api/plans/:planId/lessons/:lessonId/generate/stream', authMiddleware, planMember, lessonOk, handleLessonGenerationStream);
  app.post('/api/plans/:planId/lessons/:lessonId/restore', authMiddleware, planMember, lessonOk, async (req, res) => {
    if ((await plans.getPlanMeta(req.params.planId))!.ownerId !== req.user!.id) return res.status(403).json({ message: 'Only the owner can change this.' });
    await plans.restoreContent(req.params.lessonId);
    return res.status(204).send();
  });
  app.post('/api/plans/:planId/lessons/:lessonId/complete', authMiddleware, planMember, lessonOk, learned, saved(async req => {
    await plans.completeLesson(req.user!.id, req.params.lessonId);
    void (async () => {
      try {
        const [[meta]]: any[] = await pool.query(
          'SELECT l.title AS lessonTitle, p.title AS planTitle FROM plan_lessons l JOIN plan_modules m ON m.id = l.moduleId JOIN learning_plans p ON p.id = m.planId WHERE l.id = ? LIMIT 1',
          [req.params.lessonId],
        );
        await recordXapiEvent({
          userId: req.user!.id,
          verb: 'completed',
          objectType: 'lesson',
          objectId: req.params.lessonId,
          objectName: meta?.lessonTitle ? String(meta.lessonTitle) : 'Lesson',
          courseName: meta?.planTitle ? String(meta.planTitle) : undefined,
          completion: true,
        });
      } catch { /* ignore */ }
    })();
    await prepareAfterFinishing(req.user!.id, req.params.planId, req.params.lessonId);
  }));
  // The quick review after a lesson. Preparing it answers at once; it is simply there by the end of the lesson, or not.
  app.post('/api/plans/:planId/lessons/:lessonId/quick-review/prepare', authMiddleware, planMember, lessonOk, async (req, res) => {
    void quick.prepareQuickReview(req.user!.id, req.params.planId, req.params.lessonId);
    res.status(204).send();
  });
  app.get('/api/plans/:planId/lessons/:lessonId/quick-review', authMiddleware, planMember, lessonOk, async (req, res) => res.json({ questions: await quick.openQuestions(req.user!.id, req.params.lessonId) }));
  app.post('/api/plans/:planId/lessons/:lessonId/quick-review/:n', authMiddleware, planMember, lessonOk, learned, async (req, res) => {
    const result = /^\d$/.test(req.params.n) ? await quick.answerQuestion(req.user!.id, req.params.lessonId, Number(req.params.n), req.body?.answer) : null;
    return result ? res.json(result) : res.status(404).json({ message: 'That question is no longer available.' });
  });
  app.post('/api/plans/:planId/lessons/:lessonId/teach-back', authMiddleware, planMember, lessonOk, async (req, res) => {
    const explanation = text(req.body?.explanation, 3000);
    if (wordCount(explanation) < 15) return res.status(400).json({ message: 'Write at least 15 words.' });
    try {
      const context = await plans.getTutorContext(req.params.planId, req.params.lessonId);
      if (!context?.lesson?.text.trim()) return res.status(404).json({ message: 'This lesson is not written yet.' });
      await assertBudget(req.user!.id);
      res.json(await runAs(req.user!.id, () => teachBack(context.lesson!, context.title, explanation)));
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });

  // --- Review, Weak Spots, Highlights & Flashcards ---
  app.get('/api/review', authMiddleware, async (req, res) => res.json(await review.getReview(req.user!.id, Number(req.query.tz), req.query.weak === '1', typeof req.query.module === 'string' ? req.query.module : undefined)));
  app.post('/api/review/:moduleId/:position', authMiddleware, learned, async (req, res) => {
    const position = Number(req.params.position);
    const result = Number.isInteger(position) && position >= 0 ? await review.answerCard(req.user!.id, req.params.moduleId, position, req.body.answer) : null;
    return result ? res.json(result) : res.status(404).json({ message: 'That question is no longer available.' });
  });
  app.post('/api/review/:moduleId/:position/guessed', authMiddleware, async (req, res) => {
    const position = Number(req.params.position);
    const result = Number.isInteger(position) && position >= 0 ? await review.guessedCard(req.user!.id, req.params.moduleId, position) : null;
    return result ? res.json(result) : res.status(409).json({ message: 'Only a question you just answered right can come back sooner.' });
  });
  app.get('/api/weak-spots', authMiddleware, async (req, res) => res.json({ items: await review.weakSpotList(req.user!.id) }));
  app.get('/api/knowledge-graph', authMiddleware, async (req, res) => res.json(await knowledgeGraph.getKnowledgeGraph(req.user!.id)));
  app.get('/api/learning/analytics', authMiddleware, async (req, res) => {
    try { res.json(await analytics.getLearningAnalytics(req.user!.id, tzOf(req.get('x-timezone-offset')))); } catch (error: any) { sendError(res, error); }
  });
  app.post('/api/learning/remediate', authMiddleware, async (req, res) => {
    const { planTitle, moduleTitle, question, wrongAnswer, rightAnswer, explanation } = req.body || {};
    if (typeof question !== 'string' || !question.trim() || typeof rightAnswer !== 'string' || !rightAnswer.trim()) {
      return res.status(400).json({ message: 'Question and right answer are required.' });
    }
    try {
      await assertBudget(req.user!.id);
      const out = await runAs(req.user!.id, () =>
        generateRemediation({
          planTitle: typeof planTitle === 'string' ? planTitle : 'Your course',
          moduleTitle: typeof moduleTitle === 'string' ? moduleTitle : 'Current module',
          question,
          wrongAnswer: typeof wrongAnswer === 'string' ? wrongAnswer : undefined,
          rightAnswer,
          explanation: typeof explanation === 'string' ? explanation : undefined,
        }),
      );
      res.json(out);
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });

  // --- Interactive Simulation Lab (cached per lesson) ---
  app.get('/api/plans/:planId/lessons/:lessonId/lab/frame', authMiddleware, planMember, lessonOk, async (req, res) => {
    const [rows]: any[] = await pool.query('SELECT html FROM lesson_labs WHERE lessonId = ? LIMIT 1', [req.params.lessonId]);
    if (!rows.length) return res.status(404).type('text/plain').send('Lab not generated yet.');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Security-Policy',
      "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; form-action 'none'; frame-ancestors 'self'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.send(themeLabHtml(String(rows[0].html || ''), req.query.theme === 'light' ? 'light' : 'dark'));
  });
  const labInFlight = new Map<string, Promise<{ title: string; instructions: string; html: string }>>();
  app.post('/api/plans/:planId/lessons/:lessonId/lab', authMiddleware, planMember, lessonOk, async (req, res) => {
    const { planId, lessonId } = req.params;
    const regenerate = Boolean(req.body?.regenerate) && !isDemoMode();
    try {
      if (!regenerate) {
        const [cached]: any[] = await pool.query('SELECT title, instructions, html FROM lesson_labs WHERE lessonId = ? LIMIT 1', [lessonId]);
        if (cached.length) return res.json({ ...cached[0], cached: true });
        const pending = labInFlight.get(lessonId);
        if (pending) return res.json({ ...(await pending), cached: true });
      }
      const plan = await plans.getPlan(planId, req.user!.id);
      if (!plan) return res.status(404).json({ message: 'Course not found.' });
      const mod = plan.modules.find(m => m.lessons.some(l => l.id === lessonId));
      const lesson = mod?.lessons.find(l => l.id === lessonId);
      if (!mod || !lesson) return res.status(404).json({ message: 'Lesson not found.' });

      const excerpt = (lesson.contentParts || [])
        .map(p => (p.type === 'explanation' || p.type === 'code' || p.type === 'exercise' ? p.content || '' : ''))
        .join('\n')
        .slice(0, 2200) || lesson.description || lesson.title;

      await assertBudget(req.user!.id);
      if (!regenerate) {
        const existing = labInFlight.get(lessonId);
        if (existing) return res.json({ ...(await existing), cached: true });
      }
      const work = (async () => {
        const lab = await runAs(req.user!.id, () =>
          generateInteractiveLab({ planTitle: plan.title, moduleTitle: mod.title, lessonTitle: lesson.title, lessonExcerpt: excerpt }),
        );
        await pool.query(
          'INSERT INTO lesson_labs (lessonId, planId, title, instructions, html, createdAt) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE title=VALUES(title), instructions=VALUES(instructions), html=VALUES(html), createdAt=VALUES(createdAt)',
          [lessonId, planId, lab.title, lab.instructions, lab.html, Date.now()],
        );
        return lab;
      })();
      if (!regenerate) labInFlight.set(lessonId, work);
      try {
        const lab = await work;
        res.json({ ...lab, cached: false });
      } finally {
        if (labInFlight.get(lessonId) === work) labInFlight.delete(lessonId);
      }
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });

  // --- Narrated explainer videos (scene cached per lesson; drawn by the Rust renderer) ---
  const explainerInFlight = new Map<string, Promise<{ title: string; narration: string; outline: string[]; version: number }>>();
  app.get('/api/explainer/status', async (_req, res) => res.json({ available: await explainer.available() }));
  app.post('/api/plans/:planId/lessons/:lessonId/explainer', authMiddleware, planMember, lessonOk, async (req, res) => {
    const { planId, lessonId } = req.params;
    const regenerate = Boolean(req.body?.regenerate) && !isDemoMode();
    if (!(await explainer.available())) {
      return res.status(503).json({ message: 'Explainer video renderer is not set up on this site.' });
    }
    try {
      if (!regenerate) {
        const [cached]: any[] = await pool.query('SELECT title, narration, code, createdAt FROM lesson_explainers WHERE lessonId = ? LIMIT 1', [lessonId]);
        const steps = cached.length ? parseStored(String(cached[0].code || '')) : null; // old Manim rows parse as null
        if (steps) return res.json({ title: cached[0].title, narration: cached[0].narration, outline: outline(steps), version: Number(cached[0].createdAt), cached: true });
        const pending = explainerInFlight.get(lessonId);
        if (pending) return res.json({ ...(await pending), cached: true });
      }
      const plan = await plans.getPlan(planId, req.user!.id);
      if (!plan) return res.status(404).json({ message: 'Course not found.' });
      const mod = plan.modules.find(m => m.lessons.some(l => l.id === lessonId));
      const lesson = mod?.lessons.find(l => l.id === lessonId);
      if (!mod || !lesson) return res.status(404).json({ message: 'Lesson not found.' });

      const excerpt = (lesson.contentParts || [])
        .map(p => (p.type === 'explanation' || p.type === 'code' || p.type === 'exercise' ? p.content || '' : ''))
        .join('\n')
        .slice(0, 2200) || lesson.description || lesson.title;

      await assertBudget(req.user!.id);
      if (!regenerate) {
        const existing = explainerInFlight.get(lessonId);
        if (existing) return res.json({ ...(await existing), cached: true });
      }
      const work = (async () => {
        const scene = await runAs(req.user!.id, () =>
          generateExplainerScene({ planTitle: plan.title, moduleTitle: mod.title, lessonTitle: lesson.title, lessonExcerpt: excerpt }),
        );
        if (!scene.steps.length) throw Object.assign(new Error('The AI returned an empty animation. Please try again.'), { status: 502 });
        const version = Date.now(); // goes in the video URL, so a regenerated scene never plays a cached old video
        await pool.query(
          'INSERT INTO lesson_explainers (lessonId, planId, title, narration, code, createdAt) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE title=VALUES(title), narration=VALUES(narration), code=VALUES(code), createdAt=VALUES(createdAt)',
          [lessonId, planId, scene.title, scene.narration, toStored(scene.steps), version],
        );
        return { title: scene.title, narration: scene.narration, outline: outline(scene.steps), version };
      })();
      if (!regenerate) explainerInFlight.set(lessonId, work);
      try {
        const built = await work;
        res.json({ ...built, cached: false });
      } finally {
        if (explainerInFlight.get(lessonId) === work) explainerInFlight.delete(lessonId);
      }
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });
  app.get('/api/plans/:planId/lessons/:lessonId/explainer/video', authMiddleware, planMember, lessonOk, async (req, res) => {
    if (limited(`explainer:${req.user!.id}`, 20, MIN15)) return res.status(429).json({ message: 'Too many video renders. Wait a few minutes and try again.' });
    if (!(await explainer.available())) return res.status(503).json({ message: 'Explainer video renderer is not set up on this site.' });
    const [rows]: any[] = await pool.query('SELECT narration, code FROM lesson_explainers WHERE lessonId = ? LIMIT 1', [req.params.lessonId]);
    const steps = rows.length ? parseStored(String(rows[0].code || '')) : null;
    if (!steps) return res.status(404).json({ message: 'Explainer not generated yet.' });

    const stop = new AbortController();
    res.on('close', () => { if (!res.writableFinished) stop.abort(); });
    try {
      let audio: { data: Buffer; type: string } | null = null;
      const narration = String(rows[0].narration || '').trim().slice(0, 480);
      if (narration) {
        const list = await tts.voices();
        if (list.length) {
          audio = await tts.speak(narration, list[0].id, stop.signal).catch(() => null);
        }
      }
      const video = await explainer.renderScene(steps, audio, stop.signal);
      res.set({
        'Content-Type': video.type,
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      }).send(video.data);
    } catch (e: any) {
      if (!res.headersSent && !stop.signal.aborted) {
        res.status(e?.status === 400 || e?.status === 422 ? e.status : 503).json({ message: e?.message || 'Could not render this animation right now.' });
      }
    }
  });

  // --- Study Planner: each change answers with the new plan ---
  const sendPlan = async (req: express.Request, res: express.Response, change?: () => Promise<void>) => {
    try {
      await change?.();
      res.json(await planner.getStudyPlan(req.user!.id, tzOf(req.get('x-timezone-offset'))));
    } catch (error: any) { sendError(res, error); }
  };
  app.get('/api/planner', authMiddleware, (req, res) => sendPlan(req, res));
  app.put('/api/planner/time', authMiddleware, (req, res) => sendPlan(req, res, () => planner.saveStudyTime(req.user!.id, req.body?.week)));
  app.put('/api/planner/courses/:planId', authMiddleware, planMember, (req, res) => sendPlan(req, res, () => planner.saveStudyCourse(req.user!.id, req.params.planId, req.body?.targetDate ?? '')));
  app.delete('/api/planner/courses/:planId', authMiddleware, (req, res) => sendPlan(req, res, () => planner.dropStudyCourse(req.user!.id, req.params.planId)));
  app.post('/api/weak-spots/:moduleId/:position/explain', authMiddleware, async (req, res) => {
    const position = Number(req.params.position);
    const q = Number.isInteger(position) && position >= 0 ? await review.weakSpot(req.user!.id, req.params.moduleId, position) : null;
    if (!q) return res.status(404).json({ message: 'That question is no longer available.' });
    try {
      await assertBudget(req.user!.id);
      res.json(await runAs(req.user!.id, () => explainQuestion(q)));
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });

  app.get('/api/highlights', authMiddleware, async (req, res) => res.json(await highlights.listHighlights(req.user!.id)));
  app.get('/api/plans/:planId/lessons/:lessonId/highlights', authMiddleware, planMember, lessonOk, async (req, res) => res.json(await highlights.lessonHighlights(req.user!.id, req.params.lessonId)));
  app.post('/api/plans/:planId/lessons/:lessonId/highlights', authMiddleware, planMember, lessonOk, async (req, res) =>
    res.status(201).json(await highlights.addHighlight(req.user!.id, req.params.planId, req.params.lessonId, req.body)));
  app.put('/api/highlights/:id', authMiddleware, async (req, res) => {
    const h = await highlights.setHighlightNote(req.user!.id, req.params.id, req.body?.note);
    return h ? res.json(h) : res.status(404).json({ message: 'Highlight not found.' });
  });
  app.delete('/api/highlights/:id', authMiddleware, async (req, res) =>
    (await highlights.removeHighlight(req.user!.id, req.params.id)) ? res.status(204).end() : res.status(404).json({ message: 'Highlight not found.' }));

  app.get('/api/flashcards', authMiddleware, async (req, res) => res.json(await flashcards.listFlashcards(req.user!.id)));
  app.post('/api/flashcards', authMiddleware, async (req, res) => {
    try { res.status(201).json(await flashcards.addFlashcard(req.user!.id, req.body)); } catch (e: any) { sendError(res, e); }
  });
  app.post('/api/flashcards/:id/review', authMiddleware, async (req, res) => {
    if (typeof req.body?.knew !== 'boolean') return res.status(400).json({ message: 'Please say whether you knew the answer.' });
    const card = await flashcards.reviewFlashcard(req.user!.id, req.params.id, req.body.knew);
    if (!card) return res.status(404).json({ message: 'Flashcard not found.' });
    await recordActivity(req.user!.id, tzOf(req.get('x-timezone-offset'))).catch(() => undefined);
    return res.json(card);
  });
  app.delete('/api/flashcards/:id', authMiddleware, async (req, res) =>
    (await flashcards.removeFlashcard(req.user!.id, req.params.id)) ? res.status(204).send() : res.status(404).json({ message: 'Flashcard not found.' }));

  // --- Jobs, Materials, Projects ---
  app.post('/api/courses/preview', authMiddleware, async (req, res) => {
    if (limited(`outline:${req.user!.id}`, 20, MIN15)) return res.status(429).json({ message: 'Too many previews. Try again later.' });
    try { res.json(await previewCourse(req.user!.id, req.body)); }
    catch (error) { const e = toAiError(error); res.status(e.status).json({ message: e.message }); }
  });
  app.post('/api/jobs', authMiddleware, async (req, res) => {
    try { res.status(202).json(await startJob(req.user!.id, req.body)); } catch (error) {
      const e = toAiError(error); res.status(e.status).json({ message: e.message });
    }
  });
  app.get('/api/jobs', authMiddleware, async (req, res) => res.json(await listJobs(req.user!.id)));
  app.get('/api/jobs/:id', authMiddleware, async (req, res) => {
    const job = await getJob(req.params.id, req.user!.id);
    return job ? res.json(job) : res.status(404).json({ message: 'Not found.' });
  });
  app.delete('/api/jobs/:id', authMiddleware, async (req, res) => { await dismissJob(req.params.id, req.user!.id); res.status(204).send(); });
  app.post('/api/plans/:planId/ahead', authMiddleware, planMember, async (req, res) => res.json(await prepareAhead(req.user!.id, req.params.planId, text(req.body.lessonId, 100), text(req.body.moduleId, 100))));

  app.post('/api/materials', authMiddleware, async (req, res) => {
    if (limited(`mat:${req.user!.id}`, 30, MIN15)) return res.status(429).json({ message: 'Too many uploads. Please wait a few minutes and try again.' });
    try { res.json(await saveMaterial(req.user!.id, req.body)); } catch (error: any) {
      if (error instanceof MaterialError) return res.status(error.status).json({ message: error.message });
      throw error;
    }
  });
  // A file arrives in pieces (uploads.ts) and is then read in the background (imports.ts).
  app.post('/api/materials/uploads', authMiddleware, materialRoute(async req => {
    if (limited(`mat:${req.user!.id}`, 30, MIN15)) throw new UploadError(429, 'Too many uploads. Please wait a few minutes and try again.');
    return startUpload(req.user!.id, req.body?.name, req.body?.size);
  }));
  app.put('/api/materials/uploads/:id/:index', authMiddleware, express.raw({ type: '*/*', limit: PIECE_BYTES + 1 }), materialRoute(async req => {
    if (!/^\d{1,3}$/.test(req.params.index) || !Buffer.isBuffer(req.body)) throw new UploadError(400, 'Part of the file is missing. Please choose it again.');
    return addPiece(req.user!.id, req.params.id, Number(req.params.index), req.body);
  }));
  app.post('/api/materials/uploads/:id/finish', authMiddleware, materialRoute(async req =>
    startImport(req.user!.id, await finishUpload(req.user!.id, req.params.id), text(req.body?.language, 8) || 'eng')));
  app.get('/api/materials/current', authMiddleware, materialRoute(req => currentImport(req.user!.id)));
  app.get('/api/materials/:id', authMiddleware, async (req, res) => {
    const found = await getImport(req.user!.id, req.params.id);
    return found ? res.json(found) : res.status(404).json({ message: 'That material is no longer available. Please add it again.' });
  });
  app.post('/api/materials/:id/read-again', authMiddleware, materialRoute(req => readAgain(req.user!.id, req.params.id, text(req.body?.language, 8))));
  app.delete('/api/materials/:id', authMiddleware, async (req, res) => { await removeImport(req.user!.id, req.params.id); res.status(204).send(); });

  app.get('/api/plans/:planId/modules/:moduleId/project', authMiddleware, planMember, moduleOk, projectRoute(req => projects.getProject(req.user!.id, req.params.planId, req.params.moduleId)));
  app.post('/api/plans/:planId/modules/:moduleId/project', authMiddleware, planMember, moduleOk, projectRoute(async req => { await assertBudget(req.user!.id); return runAs(req.user!.id, () => projects.makeProject(req.user!.id, req.params.planId, req.params.moduleId)); }));
  app.post('/api/plans/:planId/modules/:moduleId/project/submissions', authMiddleware, planMember, moduleOk, learned, projectRoute(async req => { await assertBudget(req.user!.id); return runAs(req.user!.id, () => projects.submitProject(req.user!.id, req.params.planId, req.params.moduleId, req.body?.work)); }));

  // --- Certificates, Transcripts, Streaks & Reminders ---
  app.get('/api/plans/:planId/certificate', authMiddleware, planMember, async (req, res) => res.json(await certs.getMyCertificate(req.user!.id, req.params.planId)));
  app.post('/api/plans/:planId/certificate', authMiddleware, planMember, async (req, res) => {
    try { res.json(await certs.issueCertificate(req.user!.id, req.params.planId)); } catch (error: any) { sendError(res, error); }
  });
  app.delete('/api/plans/:planId/certificate', authMiddleware, planMember, async (req, res) => { await certs.removeCertificate(req.user!.id, req.params.planId); res.status(204).send(); });
  app.get('/api/certificates/:code', async (req, res) => {
    const cert = await certs.lookupCertificate(req.params.code);
    return cert ? res.json(cert) : res.status(404).json({ message: 'No certificate has this code. It may have been removed.' });
  });

  app.get('/api/transcripts/courses', authMiddleware, async (req, res) => res.json(await transcripts.eligibleCourses(req.user!.id)));
  app.get('/api/transcripts', authMiddleware, async (req, res) => res.json(await transcripts.listTranscripts(req.user!.id)));
  app.post('/api/transcripts', authMiddleware, async (req, res) => {
    const ids = req.body?.planIds;
    if (!Array.isArray(ids) || ids.length > 200 || !ids.every(x => typeof x === 'string' && x.length <= 255)) return res.status(400).json({ message: 'Choose at least one course.' });
    if (limited(`transcript:${req.user!.id}`, 20, DAY)) return res.status(429).json({ message: 'You have issued many transcripts today. Please try again tomorrow.' });
    try { res.status(201).json(await transcripts.issueTranscript(req.user!.id, ids)); } catch (error: any) { sendError(res, error); }
  });
  app.delete('/api/transcripts/:code', authMiddleware, async (req, res) =>
    (await transcripts.withdrawTranscript(req.user!.id, req.params.code)) ? res.status(204).send() : res.status(404).json({ message: 'Transcript not found.' }));
  app.get('/api/transcripts/:code', async (req, res) => {
    const t = await transcripts.lookupTranscript(req.params.code);
    return t ? res.json(t) : res.status(404).json({ message: 'No transcript has this code. It may have been withdrawn by its owner.' });
  });

  app.get('/api/portfolio/me', authMiddleware, async (req, res) => res.json({ portfolio: await portfolios.getMyPortfolio(req.user!.id) }));
  app.put('/api/portfolio/me', authMiddleware, async (req, res) => res.json(await portfolios.saveMyPortfolio(req.user!.id, req.body)));
  app.delete('/api/portfolio/me', authMiddleware, async (req, res) => { await portfolios.removeMyPortfolio(req.user!.id); res.status(204).send(); });
  app.get('/api/portfolios/:code', async (req, res) => {
    const p = await portfolios.lookupPortfolio(req.params.code);
    return p ? res.json(p) : res.status(404).json({ message: 'No portfolio exists at this link.' });
  });

  app.get('/api/streak', authMiddleware, async (req, res) => res.json(await getStreak(req.user!.id, tzOf(req.get('x-timezone-offset')))));
  app.post('/api/streak/freeze', authMiddleware, async (req, res) => {
    try {
      const target = req.body?.day === 'yesterday' ? 'yesterday' : 'today';
      res.json(await freezeStreakDay(req.user!.id, tzOf(req.get('x-timezone-offset')), target));
    } catch (e: any) {
      res.status(e?.status || 500).json({ message: e?.message || 'Could not apply streak freeze.' });
    }
  });
  app.post('/api/streak/activity', authMiddleware, async (req, res) => {
    const tz = tzOf(req.get('x-timezone-offset'));
    await recordActivity(req.user!.id, tz);
    res.json(await getStreak(req.user!.id, tz));
  });

  // Phase 3: "What's Next?" Post-Course Skill Path recommendations.
  app.post('/api/plans/:planId/next-paths', authMiddleware, planMember, async (req, res) => {
    try {
      await assertBudget(req.user!.id);
      const plan = await plans.getPlan(req.params.planId, req.user!.id);
      if (!plan) return res.status(404).json({ message: 'Course not found.' });
      const result = await runAs(req.user!.id, () =>
        generateNextPaths(plan.title, plan.topic || plan.title, (plan.modules || []).map((m: any) => m.title), plan.id),
      );
      res.json(result);
    } catch (error: any) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });

  // Phase 4: Real-World Scenario / Roleplay Simulator.
  app.post('/api/plans/:planId/roleplay/turn', authMiddleware, planMember, async (req, res) => {
    try {
      await assertBudget(req.user!.id);
      const plan = await plans.getPlan(req.params.planId, req.user!.id);
      if (!plan) return res.status(404).json({ message: 'Course not found.' });
      const scenarioTitle = text(req.body?.scenarioTitle, 200) || 'Real-World Application';
      const roleName = text(req.body?.roleName, 100) || 'Interviewer';
      const goal = text(req.body?.goal, 300) || 'Demonstrate mastery of the course concepts.';
      const turns = Array.isArray(req.body?.turns) ? req.body.turns : [];
      const result = await runAs(req.user!.id, () =>
        generateRoleplayReply(plan.title, scenarioTitle, roleName, goal, turns),
      );
      res.json(result);
    } catch (error: any) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });

  app.post('/api/plans/:planId/roleplay/debrief', authMiddleware, planMember, learned, async (req, res) => {
    try {
      await assertBudget(req.user!.id);
      const plan = await plans.getPlan(req.params.planId, req.user!.id);
      if (!plan) return res.status(404).json({ message: 'Course not found.' });
      const scenarioTitle = text(req.body?.scenarioTitle, 200) || 'Real-World Application';
      const roleName = text(req.body?.roleName, 100) || 'Interviewer';
      const goal = text(req.body?.goal, 300) || 'Demonstrate mastery of the course concepts.';
      const turns = Array.isArray(req.body?.turns) ? req.body.turns : [];
      if (turns.length < 2) return res.status(400).json({ message: 'Send at least one response before requesting a debrief.' });
      const result = await runAs(req.user!.id, () =>
        gradeRoleplay(plan.title, scenarioTitle, roleName, goal, turns),
      );
      res.json(result);
    } catch (error: any) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });
  app.get('/api/activity/heatmap', authMiddleware, async (req, res) => res.json(await getHeatmap(req.user!.id, tzOf(req.get('x-timezone-offset')), 364)));

  const VALID_STYLES = new Set<PodcastStyle>(['deep_dive', 'debate', 'cram', 'eli5']);
  const parseStyle = (raw: unknown): PodcastStyle => (typeof raw === 'string' && VALID_STYLES.has(raw as PodcastStyle) ? (raw as PodcastStyle) : 'deep_dive');
  const podcastCacheKey = (planId: string, moduleId: string | undefined, style: PodcastStyle) => {
    if (moduleId) return style === 'deep_dive' ? moduleId : `${moduleId}:${style}`.slice(0, 100);
    return `course:${planId}:${style}`.slice(0, 100);
  };
  const makeChimePcm = (sampleRate: number, ascending: boolean): Buffer => {
    const notes = ascending ? [261.63, 329.63, 392.0, 493.88] : [392.0, 329.63, 261.63];
    const totalSamples = Math.floor(sampleRate * 1.15);
    const buf = Buffer.alloc(totalSamples * 2);
    for (let i = 0; i < totalSamples; i++) {
      const t = i / sampleRate;
      const env = Math.min(1, t / 0.08) * Math.exp(-t * 2.6);
      let v = 0;
      for (let n = 0; n < notes.length; n++) {
        const start = n * 0.14;
        if (t >= start) v += Math.sin(2 * Math.PI * notes[n] * (t - start)) * Math.exp(-(t - start) * 3.2);
      }
      const sample = Math.max(-1, Math.min(1, (v / notes.length) * env * 0.28));
      buf.writeInt16LE(Math.round(sample * 32767), i * 2);
    }
    return buf;
  };

  const podcastInFlight = new Map<string, Promise<any>>();
  const handleAudioOverview = async (req: express.Request, res: express.Response, moduleId?: string) => {
    try {
      const { planId } = req.params;
      const style = parseStyle(req.body?.style);
      const regenerate = Boolean(req.body?.regenerate) && !isDemoMode();
      const cacheKey = podcastCacheKey(planId, moduleId, style);
      const voices = await tts.voices().catch(() => []);
      const voiceA = voices.find(v => v.id === 'am_puck')?.id || voices[0]?.id || '';
      const voiceB = voices.find(v => v.id === 'af_bella')?.id || voices.find(v => v.id !== voiceA)?.id || voiceA;

      if (!regenerate) {
        const [cachedRows]: any[] = await pool.query('SELECT script FROM podcast_episodes WHERE cacheKey = ? AND planId = ? LIMIT 1', [cacheKey, planId]);
        if (cachedRows.length) {
          let parsed: any = null;
          try { parsed = typeof cachedRows[0].script === 'string' ? JSON.parse(cachedRows[0].script) : cachedRows[0].script; } catch { parsed = null; }
          if (parsed && Array.isArray(parsed.turns) && parsed.turns.length) {
            return res.json({ ...parsed, style, voices: { A: voiceA, B: voiceB }, availableVoices: voices, cached: true });
          }
        }
        const pending = podcastInFlight.get(cacheKey);
        if (pending) {
          const script = await pending;
          return res.json({ ...script, style, voices: { A: voiceA, B: voiceB }, availableVoices: voices, cached: true });
        }
      }

      const plan = await plans.getPlan(planId, req.user!.id);
      if (!plan) return res.status(404).json({ message: 'Course not found.' });
      const mod = moduleId ? plan.modules.find((m: any) => m.id === moduleId) : null;
      if (moduleId && !mod) return res.status(404).json({ message: 'Module not found.' });

      const scopeTitle = mod ? mod.title : `Full Course Recap: ${plan.title}`;
      const scopeLessons = mod
        ? mod.lessons
        : plan.modules.flatMap((m: any) => m.lessons.slice(0, 4).map((l: any) => ({ ...l, title: `${m.title}: ${l.title}` })));

      if (isDemoMode()) {
        const styleTag = { deep_dive: 'Deep Dive', debate: 'Debate', cram: 'Rapid Cram', eli5: 'ELI5 Story' }[style];
        const demoScript = {
          title: `${styleTag}: ${scopeTitle}`,
          turns: style === 'debate' ? [
            { speaker: 'A', text: `Hold on — people say ${scopeTitle} is essential, but isn't most of this overkill for everyday work?` },
            { speaker: 'B', text: `I hear that skepticism a lot! The catch is that skipping these fundamentals is exactly why teams hit walls once their projects scale.` },
            { speaker: 'A', text: `Fair enough, give me one concrete example where this actually saves hours instead of adding theory.` },
            { speaker: 'B', text: `Look at active recall and runnable sandboxes: testing an idea live catches misunderstandings in thirty seconds instead of three days.` },
            { speaker: 'A', text: `Alright, you convinced me — what is the one edge case learners still get wrong?` },
            { speaker: 'B', text: `Confusing familiarity with mastery. Try switching the Tutor to Grill Me mode and defending your reasoning out loud.` },
          ] : [
            { speaker: 'A', text: `Welcome back! Today we are unpacking ${scopeTitle} from ${plan.title}. Why does this matter so much?` },
            { speaker: 'B', text: `Great question. Most people read passively and forget 80 percent within a week. This turns concepts into active recall, visuals, and hands-on practice.` },
            { speaker: 'A', text: `And you can run Python and JavaScript right inside the lesson without installing anything. How is that kept safe?` },
            { speaker: 'B', text: `Every code snippet runs in an isolated sandboxed browser iframe, so nothing ever touches the server or your session cookies.` },
            { speaker: 'A', text: `What is the one thing listeners should try right after this recap?` },
            { speaker: 'B', text: `Open the module exam in Exam Mode, flag any tricky questions, and check your Personal Knowledge Map to see which concepts are strong or fading.` },
          ],
        };
        return res.json({ ...demoScript, style, voices: { A: voiceA, B: voiceB }, availableVoices: voices, cached: true });
      }

      await assertBudget(req.user!.id);
      if (!regenerate) {
        const existing = podcastInFlight.get(cacheKey);
        if (existing) {
          const script = await existing;
          return res.json({ ...script, style, voices: { A: voiceA, B: voiceB }, availableVoices: voices, cached: true });
        }
      }
      const work = (async () => {
        const script = await runAs(req.user!.id, () =>
          generateAudioOverview(
            plan.title,
            scopeTitle,
            scopeLessons.map((l: any) => ({ title: l.title, description: l.description, concepts: l.concepts })),
            style,
          ),
        );
        if (!script.turns || !script.turns.length) {
          throw Object.assign(new Error('Could not generate a podcast episode. Please try again.'), { status: 502 });
        }
        await pool.query(
          'INSERT INTO podcast_episodes (cacheKey, planId, script, createdAt) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE script = VALUES(script), createdAt = VALUES(createdAt)',
          [cacheKey, planId, JSON.stringify(script), Date.now()],
        );
        return script;
      })();
      if (!regenerate) podcastInFlight.set(cacheKey, work);
      try {
        const script = await work;
        res.json({ ...script, style, voices: { A: voiceA, B: voiceB }, availableVoices: voices, cached: false });
      } finally {
        if (podcastInFlight.get(cacheKey) === work) podcastInFlight.delete(cacheKey);
      }
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  };

  app.post('/api/plans/:planId/modules/:moduleId/audio-overview', authMiddleware, planMember, moduleOk, (req, res) =>
    handleAudioOverview(req, res, req.params.moduleId));
  app.post('/api/plans/:planId/audio-overview', authMiddleware, planMember, (req, res) =>
    handleAudioOverview(req, res));

  // Interactive "Join the Podcast" call-in: learner interrupts mid-episode and hosts reply in character.
  app.post('/api/plans/:planId/audio-overview/ask', authMiddleware, planMember, async (req, res) => {
    try {
      const question = String(req.body?.question || '').trim().slice(0, 500);
      if (!question) return res.status(400).json({ message: 'Ask a question first.' });
      const episodeTitle = String(req.body?.title || 'Audio Overview').slice(0, 200);
      const recentTurns = Array.isArray(req.body?.turns)
        ? req.body.turns.slice(-6).map((t: any) => ({ speaker: t?.speaker === 'B' ? 'B' : 'A', text: String(t?.text || '').slice(0, 400) }))
        : [];

      if (isDemoMode()) {
        return res.json({
          turns: [
            { speaker: 'A', text: `Oh, we have a listener jumping in! They asked: "${question.slice(0, 120)}". Bella, want to take that one?` },
            { speaker: 'B', text: `Love that question. In the full self-hosted app with your AI key or local Ollama connected, we answer your exact question in real time using your course notes and smoothly pick right back up!` },
          ],
        });
      }

      await assertBudget(req.user!.id);
      const reply = await runAs(req.user!.id, () => generatePodcastReply(episodeTitle, recentTurns, question));
      res.json(reply);
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });

  // Stitch a 2-host audio overview into a single downloadable MP3 or WAV file via Kokoro.
  const podcastDownloadsInFlight = new Map<string, number>();
  const handleAudioDownload = async (req: express.Request, res: express.Response, moduleId?: string) => {
    const uid = req.user!.id;
    if (limited(`pod-dl:${uid}`, 12, MIN15)) return res.status(429).json({ message: 'Too many podcast exports. Please wait a few minutes.' });
    const active = podcastDownloadsInFlight.get(uid) || 0;
    if (active >= 2) return res.status(429).json({ message: 'Another podcast export is already in progress.' });
    podcastDownloadsInFlight.set(uid, active + 1);
    const abort = new AbortController();
    res.on('close', () => { if (!res.writableEnded) abort.abort(); });
    try {
      const { planId } = req.params;
      const style = parseStyle(req.body?.style);
      const cacheKey = podcastCacheKey(planId, moduleId, style);
      const includeMusic = req.body?.includeMusic !== false;
      const voices = await tts.voices().catch(() => []);
      if (!voices.length) return res.status(503).json({ message: 'Kokoro local voices are not enabled on this server.' });

      const validIds = new Set(voices.map(v => v.id));
      const defaultA = voices.find(v => v.id === 'am_puck')?.id || voices[0].id;
      const defaultB = voices.find(v => v.id === 'af_bella')?.id || voices.find(v => v.id !== defaultA)?.id || defaultA;
      const voiceA = typeof req.body?.voiceA === 'string' && validIds.has(req.body.voiceA) ? req.body.voiceA : defaultA;
      const voiceB = typeof req.body?.voiceB === 'string' && validIds.has(req.body.voiceB) ? req.body.voiceB : defaultB;

      let title = typeof req.body?.title === 'string' ? req.body.title : 'podcast';
      let turns: { speaker: string; text: string }[] = [];

      if (Array.isArray(req.body?.turns) && req.body.turns.length) {
        // Use the live episode turns (including any listener call-in answers!) after checking plan access.
        const plan = await plans.getPlan(planId, req.user!.id);
        if (!plan) return res.status(404).json({ message: 'Course not found.' });
        turns = req.body.turns.slice(0, 28).map((t: any) => ({
          speaker: t?.speaker === 'B' ? 'B' : 'A',
          text: String(t?.text || '').slice(0, 480),
        })).filter((t: { text: string }) => t.text.trim());
      } else {
        const [cachedRows]: any[] = await pool.query('SELECT script FROM podcast_episodes WHERE cacheKey = ? AND planId = ? LIMIT 1', [cacheKey, planId]);
        if (cachedRows.length) {
          let parsed: any = null;
          try { parsed = typeof cachedRows[0].script === 'string' ? JSON.parse(cachedRows[0].script) : cachedRows[0].script; } catch { parsed = null; }
          if (parsed) {
            title = parsed.title || title;
            turns = Array.isArray(parsed.turns) ? parsed.turns : [];
          }
        }
      }

      if (!turns.length) return res.status(404).json({ message: 'Generate the audio overview first.' });

      const chunks: { type: string; data: Buffer }[] = [];
      for (const turn of turns.slice(0, 28)) {
        const voice = turn.speaker === 'B' ? voiceB : voiceA;
        const text = String(turn.text || '').trim().slice(0, 480);
        if (!text) continue;
        chunks.push(await tts.speak(text, voice, abort.signal));
      }
      if (!chunks.length) return res.status(400).json({ message: 'No audio turns to export.' });

      const isWav = chunks[0].type.includes('wav');
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'podcast';

      if (isWav) {
        const header = Buffer.from(chunks[0].data.subarray(0, 44));
        const sampleRate = header.length >= 28 ? header.readUInt32LE(24) : 24000;
        const byteRate = header.length >= 32 ? header.readUInt32LE(28) : sampleRate * 2;
        const pauseBytes = Math.max(0, Math.floor(byteRate * 0.25) & ~1);
        const pause = Buffer.alloc(pauseBytes);
        const pcmParts: Buffer[] = [];
        if (includeMusic) pcmParts.push(makeChimePcm(sampleRate, true), pause);
        chunks.forEach((c, idx) => {
          if (c.data.length > 44) pcmParts.push(c.data.subarray(44));
          if (idx < chunks.length - 1 && pauseBytes > 0) pcmParts.push(pause);
        });
        if (includeMusic) pcmParts.push(pause, makeChimePcm(sampleRate, false));
        const pcm = Buffer.concat(pcmParts);
        header.writeUInt32LE(36 + pcm.length, 4);
        header.writeUInt32LE(pcm.length, 40);
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('Content-Disposition', `attachment; filename="${slug}.wav"`);
        return res.send(Buffer.concat([header, pcm]));
      }

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.mp3"`);
      return res.send(Buffer.concat(chunks.map(c => c.data)));
    } catch (error: any) {
      if (abort.signal.aborted) return;
      res.status(error?.status || 503).json({ message: error?.message || 'Could not export podcast audio.' });
    } finally {
      const rem = (podcastDownloadsInFlight.get(uid) || 1) - 1;
      if (rem <= 0) podcastDownloadsInFlight.delete(uid);
      else podcastDownloadsInFlight.set(uid, rem);
    }
  };

  app.post('/api/plans/:planId/modules/:moduleId/audio-overview/download', authMiddleware, planMember, moduleOk, (req, res) =>
    handleAudioDownload(req, res, req.params.moduleId));
  app.post('/api/plans/:planId/audio-overview/download', authMiddleware, planMember, (req, res) =>
    handleAudioDownload(req, res));

  app.get('/api/projects', authMiddleware, async (req, res) => {
    try {
      res.json(await projects.listUserProjects(req.user!.id));
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get('/api/podcasts', authMiddleware, async (req, res) => {
    try {
      const userId = req.user!.id;
      const userJson = JSON.stringify(userId);
      const [rows]: any[] = await pool.query(
        `SELECT pe.cacheKey, pe.planId, p.title AS planTitle, p.ownerId, pe.script, pe.createdAt
         FROM podcast_episodes pe
         JOIN learning_plans p ON p.id = pe.planId
         WHERE p.ownerId = ? OR JSON_CONTAINS(p.collaborators, CAST(? AS JSON))
         ORDER BY pe.createdAt DESC`,
        [userId, userJson],
      );
      const [mods]: any[] = await pool.query(
        `SELECT m.id, m.title FROM plan_modules m
         JOIN learning_plans p ON p.id = m.planId
         WHERE p.ownerId = ? OR JSON_CONTAINS(p.collaborators, CAST(? AS JSON))`,
        [userId, userJson],
      );
      const modMap = new Map<string, string>(mods.map((m: any) => [m.id, m.title]));
      const list = rows.map((r: any) => {
        const key = String(r.cacheKey || '');
        const script = typeof r.script === 'string' ? JSON.parse(r.script) : r.script;
        let moduleId: string | undefined;
        let style: PodcastStyle = 'deep_dive';
        if (key.startsWith('course:')) {
          const lastColon = key.lastIndexOf(':');
          style = parseStyle(key.slice(lastColon + 1));
        } else {
          const colonIdx = key.lastIndexOf(':');
          if (colonIdx > 0 && VALID_STYLES.has(key.slice(colonIdx + 1) as PodcastStyle)) {
            moduleId = key.slice(0, colonIdx);
            style = parseStyle(key.slice(colonIdx + 1));
          } else {
            moduleId = key;
          }
        }
        return {
          cacheKey: key,
          planId: r.planId,
          planTitle: r.planTitle,
          moduleId,
          moduleTitle: moduleId ? (modMap.get(moduleId) || 'Module') : 'Full Course Recap',
          style,
          title: script?.title || (moduleId ? modMap.get(moduleId) : r.planTitle) || 'Podcast',
          turnCount: Array.isArray(script?.turns) ? script.turns.length : 0,
          createdAt: Number(r.createdAt),
          canDelete: r.ownerId === userId, // episodes belong to the course: only its owner deletes them
        };
      });
      res.json(list);
    } catch (error) {
      sendError(res, error);
    }
  });

  // Delete one saved episode. Only the course's owner may; anyone else (a collaborator, a stranger) gets the same
  // 404 as for an episode that doesn't exist. Audio is made on demand and never stored, so the script is all there is
  // (plus the older per-module copy in audio_overviews, so it can't come back).
  app.delete('/api/podcasts/:cacheKey', authMiddleware, async (req, res) => {
    try {
      const cacheKey = String(req.params.cacheKey || '');
      const [rows]: any[] = await pool.query(
        `SELECT pe.planId FROM podcast_episodes pe JOIN learning_plans p ON p.id = pe.planId
         WHERE pe.cacheKey = ? AND p.ownerId = ? LIMIT 1`,
        [cacheKey, req.user!.id],
      );
      if (!rows.length) return res.status(404).json({ message: 'Episode not found.' });
      const planId = rows[0].planId;
      await pool.query('DELETE FROM podcast_episodes WHERE cacheKey = ? AND planId = ?', [cacheKey, planId]);
      await pool.query(
        'DELETE a FROM audio_overviews a JOIN plan_modules m ON m.id = a.moduleId WHERE a.moduleId = ? AND m.planId = ?',
        [cacheKey, planId],
      );
      res.status(204).send();
    } catch (error) {
      sendError(res, error);
    }
  });

  // --- Course Marketplace (zero-AI-cost catalog from GitHub) ---
  const CATALOG_BASE = (process.env.CATALOG_URL || 'https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai-catalog/main').replace(/\/+$/, '');
  let catalogCache: { at: number; data: any } | null = null;

  app.get('/api/marketplace', authMiddleware, async (req, res) => {
    try {
      const refresh = req.query.refresh === '1';
      if (!refresh && catalogCache && Date.now() - catalogCache.at < 300_000) {
        return res.json(catalogCache.data);
      }
      const r = await fetch(`${CATALOG_BASE}/index.json`, { signal: AbortSignal.timeout(10_000) });
      if (!r.ok) return res.status(502).json({ message: 'Could not reach the course catalog right now.' });
      const data = await r.json();
      catalogCache = { at: Date.now(), data };
      res.json(data);
    } catch (error) {
      if (catalogCache) return res.json(catalogCache.data);
      sendError(res, error);
    }
  });

  app.post('/api/marketplace/install', authMiddleware, async (req, res) => {
    try {
      const slug = typeof req.body?.slug === 'string' ? req.body.slug.trim() : '';
      if (!/^[a-z0-9][a-z0-9-]{1,118}[a-z0-9]$/.test(slug)) {
        return res.status(400).json({ message: 'Invalid course identifier.' });
      }
      const r = await fetch(`${CATALOG_BASE}/courses/${slug}.course.json`, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) return res.status(404).json({ message: 'That catalog course could not be downloaded.' });
      const bundle = await r.json();
      const result = await plans.importSingleCourse(req.user!.id, bundle);
      res.status(201).json(result);
    } catch (error) {
      sendError(res, error);
    }
  });
  app.get('/api/reminders/key', authMiddleware, (_req, res) => res.json({ key: reminderKey() }));
  app.post('/api/reminders/status', authMiddleware, async (req, res) => res.json(await reminderSettings(req.user!.id, req.body?.endpoint)));
  app.put('/api/reminders', authMiddleware, async (req, res) => {
    try { await subscribe(req.user!.id, req.body); res.status(204).send(); } catch (e: any) { res.status(e?.status || 500).json({ message: e?.status ? e.message : 'Failed to save reminder settings.' }); }
  });
  app.post('/api/reminders/off', authMiddleware, async (req, res) => { await unsubscribe(req.user!.id, req.body?.endpoint); res.status(204).send(); });
  app.post('/api/reminders/test', authMiddleware, async (req, res) => {
    if (limited(`rem-test:${req.user!.id}`, 10, MIN15)) return res.status(429).json({ message: 'Too many test reminders. Please wait a few minutes.' });
    try { await sendTest(req.user!.id, req.body?.endpoint); res.status(204).send(); } catch (e: any) { res.status(e?.status || 502).json({ message: e?.status ? e.message : 'The test reminder could not be sent.' }); }
  });
};
