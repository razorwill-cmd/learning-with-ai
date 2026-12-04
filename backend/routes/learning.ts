import express from 'express';
import * as plans from '../services/planService';
import * as courseShares from '../services/courseShares';
import * as placement from '../services/placement';
import * as knowledgeGraph from '../services/knowledgeGraph';
import * as portfolios from '../services/portfolios';
import * as review from '../services/reviewService';
import * as highlights from '../services/highlights';
import * as flashcards from '../services/flashcards';
import * as projects from '../services/projectService';
import * as certs from '../services/certificates';
import * as transcripts from '../services/transcripts';
import { MaterialError, saveMaterial } from '../services/materials';
import { dismissJob, getJob, listJobs, prepareAfterFinishing, prepareAhead, startJob } from '../services/jobs';
import { assertBudget, explainQuestion, generateAudioOverview, runAs, teachBack, toAiError } from '../services/aiService';
import { getHeatmap, getStreak, recordActivity, tzOf } from '../services/activity';
import { pool } from '../services/database';
import { isDemoMode } from '../services/demo';
import * as tts from '../services/tts';
import { reminderKey, reminderSettings, sendTest, subscribe, unsubscribe } from '../services/reminders';
import { DAY, MIN15, authMiddleware, learned, lessonOk, limited, moduleOk, planMember, planOwner, saved, selfOnly, sendError, text, wordCount } from './shared';

const projectRoute = (fn: (req: express.Request) => Promise<any>) => async (req: express.Request, res: express.Response) => {
  try { res.json(await fn(req)); } catch (error: any) {
    if (error?.status === 400) return res.status(400).json({ message: error.message });
    const e = toAiError(error); res.status(e.status).json({ message: e.message });
  }
};

export const mountLearningRoutes = (app: express.Express) => {
  // --- Plans ---
  app.get('/api/users/:userId/plans', authMiddleware, selfOnly, async (req, res) => res.json(await plans.getPlansForUser(req.params.userId)));
  app.delete('/api/users/:userId/plans', authMiddleware, selfOnly, async (req, res) => { await plans.deleteAllPlansForUser(req.params.userId); res.status(204).send(); });

  app.get('/api/plans/:planId', authMiddleware, planMember, async (req, res) => res.json(await plans.getPlan(req.params.planId, req.user!.id)));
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
  app.post('/api/plans/:planId/modules/:moduleId/quiz/result', authMiddleware, planMember, moduleOk, learned, async (req, res) => res.json(await plans.gradeQuiz(req.user!.id, req.params.moduleId, req.body.answers)));
  app.post('/api/plans/:planId/lessons/:lessonId/restore', authMiddleware, planMember, lessonOk, async (req, res) => {
    if ((await plans.getPlanMeta(req.params.planId))!.ownerId !== req.user!.id) return res.status(403).json({ message: 'Only the owner can change this.' });
    await plans.restoreContent(req.params.lessonId);
    return res.status(204).send();
  });
  app.post('/api/plans/:planId/lessons/:lessonId/complete', authMiddleware, planMember, lessonOk, learned, saved(async req => {
    await plans.completeLesson(req.user!.id, req.params.lessonId);
    await prepareAfterFinishing(req.user!.id, req.params.planId, req.params.lessonId);
  }));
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
  app.get('/api/review', authMiddleware, async (req, res) => res.json(await review.getReview(req.user!.id, Number(req.query.tz), req.query.weak === '1')));
  app.post('/api/review/:moduleId/:position', authMiddleware, learned, async (req, res) => {
    const position = Number(req.params.position);
    const result = Number.isInteger(position) && position >= 0 ? await review.answerCard(req.user!.id, req.params.moduleId, position, req.body.answer) : null;
    return result ? res.json(result) : res.status(404).json({ message: 'That question is no longer available.' });
  });
  app.get('/api/weak-spots', authMiddleware, async (req, res) => res.json({ items: await review.weakSpotList(req.user!.id) }));
  app.get('/api/knowledge-graph', authMiddleware, async (req, res) => res.json(await knowledgeGraph.getKnowledgeGraph(req.user!.id)));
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
    const card = await flashcards.reviewFlashcard(req.user!.id, req.params.id, Boolean(req.body?.knew));
    if (!card) return res.status(404).json({ message: 'Flashcard not found.' });
    await recordActivity(req.user!.id, tzOf(req.get('x-timezone-offset'))).catch(() => undefined);
    return res.json(card);
  });
  app.delete('/api/flashcards/:id', authMiddleware, async (req, res) =>
    (await flashcards.removeFlashcard(req.user!.id, req.params.id)) ? res.status(204).send() : res.status(404).json({ message: 'Flashcard not found.' }));

  // --- Jobs, Materials, Projects ---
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
  app.get('/api/activity/heatmap', authMiddleware, async (req, res) => res.json(await getHeatmap(req.user!.id, tzOf(req.get('x-timezone-offset')), 84)));

  app.post('/api/plans/:planId/modules/:moduleId/audio-overview', authMiddleware, planMember, moduleOk, async (req, res) => {
    try {
      const { planId, moduleId } = req.params;
      const voices = await tts.voices().catch(() => []);
      const voiceA = voices.find(v => v.id === 'am_puck')?.id || voices[0]?.id || '';
      const voiceB = voices.find(v => v.id === 'af_bella')?.id || voices.find(v => v.id !== voiceA)?.id || voiceA;

      // Return cached audio overview if already generated (zero AI cost!)
      const [cachedRows]: any[] = await pool.query('SELECT script FROM audio_overviews WHERE moduleId = ? LIMIT 1', [moduleId]);
      if (cachedRows.length) {
        const parsed = typeof cachedRows[0].script === 'string' ? JSON.parse(cachedRows[0].script) : cachedRows[0].script;
        return res.json({ ...parsed, voices: { A: voiceA, B: voiceB }, availableVoices: voices, cached: true });
      }

      const plan = await plans.getPlan(planId, req.user!.id);
      const mod = plan?.modules.find((m: any) => m.id === moduleId);
      if (!plan || !mod) return res.status(404).json({ message: 'Module not found.' });

      if (isDemoMode()) {
        const demoScript = {
          title: `Audio Overview: ${mod.title}`,
          turns: [
            { speaker: 'A', text: `Welcome back! Today we are unpacking ${mod.title} from ${plan.title}. Why does this module matter so much?` },
            { speaker: 'B', text: `Great question. Most people read passively and forget 80 percent within a week. This module turns concepts into active recall, visuals, and hands-on practice.` },
            { speaker: 'A', text: `And I noticed you can run Python and JavaScript right inside the lesson without installing anything. How is that kept safe?` },
            { speaker: 'B', text: `Every code snippet runs in an isolated sandboxed browser iframe, so nothing ever touches the server or your session cookies.` },
            { speaker: 'A', text: `What is the one thing listeners should try right after this recap?` },
            { speaker: 'B', text: `Open the module exam in Exam Mode, flag any tricky questions, and check your Personal Knowledge Map to see which concepts are strong or fading.` },
          ],
        };
        return res.json({ ...demoScript, voices: { A: voiceA, B: voiceB }, availableVoices: voices, cached: true });
      }

      await assertBudget(req.user!.id);
      const script = await runAs(req.user!.id, () =>
        generateAudioOverview(
          plan.title,
          mod.title,
          mod.lessons.map(l => ({ title: l.title, description: l.description, concepts: l.concepts })),
        ),
      );
      await pool.query(
        'INSERT INTO audio_overviews (moduleId, script, createdAt) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE script = VALUES(script), createdAt = VALUES(createdAt)',
        [moduleId, JSON.stringify(script), Date.now()],
      );
      res.json({ ...script, voices: { A: voiceA, B: voiceB }, availableVoices: voices, cached: false });
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });

  // Stitch a module's 2-host audio overview into a single downloadable MP3 or WAV file via Kokoro.
  app.post('/api/plans/:planId/modules/:moduleId/audio-overview/download', authMiddleware, async (req: AuthRequest, res) => {
    const abort = new AbortController();
    res.on('close', () => { if (!res.writableEnded) abort.abort(); });
    try {
      const { planId, moduleId } = req.params;
      const voices = await tts.voices().catch(() => []);
      if (!voices.length) return res.status(503).json({ message: 'Kokoro local voices are not enabled on this server.' });

      const validIds = new Set(voices.map(v => v.id));
      const defaultA = voices.find(v => v.id === 'am_puck')?.id || voices[0].id;
      const defaultB = voices.find(v => v.id === 'af_bella')?.id || voices.find(v => v.id !== defaultA)?.id || defaultA;
      const voiceA = typeof req.body?.voiceA === 'string' && validIds.has(req.body.voiceA) ? req.body.voiceA : defaultA;
      const voiceB = typeof req.body?.voiceB === 'string' && validIds.has(req.body.voiceB) ? req.body.voiceB : defaultB;

      let title = typeof req.body?.title === 'string' ? req.body.title : 'podcast';
      let turns: { speaker: string; text: string }[] = [];

      const [cachedRows]: any[] = await pool.query('SELECT script FROM audio_overviews WHERE moduleId = ? LIMIT 1', [moduleId]);
      if (cachedRows.length) {
        const parsed = typeof cachedRows[0].script === 'string' ? JSON.parse(cachedRows[0].script) : cachedRows[0].script;
        title = parsed.title || title;
        turns = Array.isArray(parsed.turns) ? parsed.turns : [];
      } else if (Array.isArray(req.body?.turns) && req.body.turns.length) {
        // Verify user can access this plan before synthesizing client-provided demo turns.
        const plan = await plans.getPlan(planId, req.user!.id);
        if (!plan) return res.status(404).json({ message: 'Module not found.' });
        turns = req.body.turns.slice(0, 20).map((t: any) => ({
          speaker: t?.speaker === 'B' ? 'B' : 'A',
          text: String(t?.text || '').slice(0, 480),
        })).filter((t: { text: string }) => t.text.trim());
      }

      if (!turns.length) return res.status(404).json({ message: 'Generate the audio overview first.' });

      const chunks: { type: string; data: Buffer }[] = [];
      for (const turn of turns.slice(0, 24)) {
        const voice = turn.speaker === 'B' ? voiceB : voiceA;
        const text = String(turn.text || '').trim().slice(0, 480);
        if (!text) continue;
        chunks.push(await tts.speak(text, voice, abort.signal));
      }
      if (!chunks.length) return res.status(400).json({ message: 'No audio turns to export.' });

      const isWav = chunks[0].type.includes('wav');
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'podcast';

      if (isWav) {
        // Strip 44-byte RIFF headers and stitch 16-bit PCM with a 0.35s pause between turns.
        const header = Buffer.from(chunks[0].data.subarray(0, 44));
        const byteRate = header.length >= 32 ? header.readUInt32LE(28) : 48000;
        const pauseBytes = Math.max(0, Math.floor(byteRate * 0.35) & ~1);
        const pause = Buffer.alloc(pauseBytes);
        const pcmParts: Buffer[] = [];
        chunks.forEach((c, idx) => {
          if (c.data.length > 44) pcmParts.push(c.data.subarray(44));
          if (idx < chunks.length - 1 && pauseBytes > 0) pcmParts.push(pause);
        });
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
    }
  });
  app.get('/api/reminders/key', authMiddleware, (_req, res) => res.json({ key: reminderKey() }));
  app.post('/api/reminders/status', authMiddleware, async (req, res) => res.json(await reminderSettings(req.user!.id, req.body?.endpoint)));
  app.put('/api/reminders', authMiddleware, async (req, res) => {
    try { await subscribe(req.user!.id, req.body); res.status(204).send(); } catch (e: any) { res.status(e?.status || 500).json({ message: e?.status ? e.message : 'Failed to save reminder settings.' }); }
  });
  app.post('/api/reminders/off', authMiddleware, async (req, res) => { await unsubscribe(req.user!.id, req.body?.endpoint); res.status(204).send(); });
  app.post('/api/reminders/test', authMiddleware, async (req, res) => {
    try { await sendTest(req.user!.id, req.body?.endpoint); res.status(204).send(); } catch (e: any) { res.status(e?.status || 502).json({ message: e?.status ? e.message : 'The test reminder could not be sent.' }); }
  });
};
