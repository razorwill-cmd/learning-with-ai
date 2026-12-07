import express from 'express';
import * as mysql from '../services/mysqlService';
import * as plans from '../services/planService';
import * as help from '../services/helpdesk';
import * as passwordResets from '../services/passwordResets';
import * as cohorts from '../services/cohorts';
import * as gradebook from '../services/gradebook';
import * as xapi from '../services/xapi';
import { buildScorm12Package } from '../services/scormExport';
import * as scormPlayer from '../services/scormPlayer';
import { isDemoMode } from '../services/demo';
import { getBranding, isLiveChatEnabled, learnerConversationsAllowed, setBranding, setLearnerConversationsAllowed, setLiveChatEnabled } from '../services/settings';
import { pushUserEvent } from '../services/userEvents';
import { clearSignupMode, createInvite, deleteInvite, isInviteOnly, listInvites, setSignupMode } from '../services/invites';
import { TASKS, aiStatus, assertBudget, generateCustomQuiz, removeApiKey, runAs, saveApiKey, saveProviderConfig, streamChat, toAiError } from '../services/aiService';
import { forgetTopicFailures, newTopic, storedTopic } from '../services/dailyTopic';
import { localDay, tzOf } from '../services/activity';
import { pool } from '../services/database';
import { parseBody, v } from '../lib/validate';
import { adminMiddleware, authMiddleware, text } from './shared';

const signupModeSchema = v.object({ mode: v.oneOf(['invite', 'open'] as const, "The mode must be 'invite' or 'open'.") });
const found = (res: express.Response, val: unknown) => (val ? res.json(val) : res.status(404).json({ message: 'That report isn’t here.' }));

export const mountAdminAndAiRoutes = (app: express.Express) => {
  // In public DEMO_MODE, let demo visitors inspect every Admin panel safely while blocking all admin mutations.
  app.use('/api/admin', (req, res, next) => {
    if (isDemoMode() && req.method !== 'GET' && req.method !== 'HEAD') {
      return res.status(403).json({ message: 'Admin changes are disabled in this public demo.' });
    }
    next();
  });

  // --- Admin ---
  // In public DEMO_MODE, report AI as configured so visitors land straight on the Dashboard instead of the API key setup screen.
  app.get('/api/admin/ai', authMiddleware, adminMiddleware, (_req, res) =>
    res.json(isDemoMode() ? { ...aiStatus(), configured: true } : aiStatus()),
  );
  app.get('/api/admin/ai/usage', authMiddleware, adminMiddleware, async (_req, res) => res.json(await mysql.getAiUsageReport()));
  app.put('/api/admin/ai/key', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      await saveApiKey(String(req.body?.key ?? '').slice(0, 400));
      forgetTopicFailures();
      res.json(aiStatus());
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });
  app.delete('/api/admin/ai/key', authMiddleware, adminMiddleware, async (_req, res) => { await removeApiKey(); forgetTopicFailures(); res.json(aiStatus()); });
  app.put('/api/admin/ai/provider', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const next = await saveProviderConfig(req.body || {});
      forgetTopicFailures();
      res.json(next);
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });

  app.get('/api/branding', async (_req, res) => res.json(await getBranding()));
  app.put('/api/admin/branding', authMiddleware, adminMiddleware, async (req, res) => {
    res.json(await setBranding(req.body || {}));
  });

  app.get('/api/admin/cohorts', authMiddleware, adminMiddleware, async (_req, res) => res.json(await cohorts.listCohorts()));
  app.post('/api/admin/cohorts', authMiddleware, adminMiddleware, async (req, res) => {
    try { res.status(201).json(await cohorts.createCohort(req.user!.id, req.body || {})); } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });
  app.post('/api/admin/cohorts/custom-lesson', authMiddleware, adminMiddleware, async (req, res) => {
    try { res.status(201).json(await cohorts.createCustomLessonCohort(req.user!.id, req.body || {})); } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });
  app.post('/api/admin/cohorts/generate-quiz', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const planId = String(req.body?.planId || '').trim();
      if (!planId) return res.status(400).json({ message: 'Select an installed course to generate a quiz from.' });

      const [[planRow]]: any[] = await pool.query('SELECT id, title, topic FROM learning_plans WHERE id = ? LIMIT 1', [planId]);
      if (!planRow) return res.status(404).json({ message: 'Selected course was not found.' });

      const [modRows]: any[] = await pool.query(
        'SELECT id, title, description FROM plan_modules WHERE planId = ? ORDER BY position ASC',
        [planId],
      );
      const modIds = modRows.map((m: any) => String(m.id));
      const [lesRows]: any[] = modIds.length
        ? await pool.query(
            'SELECT moduleId, title, description, contentParts FROM plan_lessons WHERE moduleId IN (?) ORDER BY position ASC',
            [modIds],
          )
        : [[]];

      const lines: string[] = [`Course: ${planRow.title}`];
      for (const m of modRows) {
        lines.push(`\nModule: ${m.title}${m.description ? ` — ${m.description}` : ''}`);
        const modLessons = lesRows.filter((l: any) => String(l.moduleId) === String(m.id));
        for (const l of modLessons) {
          let excerpt = '';
          if (l.contentParts) {
            try {
              const parts = typeof l.contentParts === 'string' ? JSON.parse(l.contentParts) : l.contentParts;
              if (Array.isArray(parts)) {
                excerpt = parts
                  .filter((p: any) => p?.type === 'explanation' && typeof p?.content === 'string')
                  .map((p: any) => p.content)
                  .join(' ')
                  .replace(/\s+/g, ' ')
                  .slice(0, 450);
              }
            } catch { /* ignore */ }
          }
          lines.push(`- Lesson: ${l.title}${l.description ? ` (${l.description})` : ''}${excerpt ? ` | ${excerpt}` : ''}`);
        }
      }

      await assertBudget(req.user!.id);
      const quiz = await runAs(req.user!.id, () =>
        generateCustomQuiz({
          topic: String(planRow.title),
          courseContext: lines.join('\n').slice(0, 15000),
          questionCount: Number(req.body?.questionCount) || 10,
          difficulty: String(req.body?.difficulty || 'intermediate'),
          notes: String(req.body?.notes || ''),
        }),
      );
      res.json(quiz);
    } catch (e: any) {
      const err = toAiError(e);
      res.status(err.status).json({ message: err.message });
    }
  });
  app.post('/api/admin/cohorts/quiz-cohort', authMiddleware, adminMiddleware, async (req, res) => {
    try { res.status(201).json(await cohorts.createQuizCohort(req.user!.id, req.body || {})); } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });
  app.get('/api/admin/cohorts/:id/answer-key', authMiddleware, adminMiddleware, async (req, res) => {
    try { res.json(await cohorts.getCohortAnswerKey(req.params.id)); } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });
  app.patch('/api/admin/cohorts/:id', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      await cohorts.updateCohort(req.params.id, req.body || {});
      res.status(204).send();
    } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });
  app.post('/api/admin/cohorts/:id/members', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      res.json(await cohorts.addCohortMembers(req.params.id, req.body?.memberIds, req.user!.id));
    } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });
  app.delete('/api/admin/cohorts/:id/members/:userId', authMiddleware, adminMiddleware, async (req, res) => {
    await cohorts.removeCohortMember(req.params.id, req.params.userId);
    res.status(204).send();
  });
  app.post('/api/admin/cohorts/:id/nudge', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const u = req.user!;
      res.json(
        await cohorts.nudgeCohortMembers(
          req.params.id,
          { id: u.id, name: u.username || u.name || 'Instructor', avatar: (u.avatar || 'avatar01') as any },
          req.body || {},
        ),
      );
    } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });
  app.delete('/api/admin/cohorts/:id', authMiddleware, adminMiddleware, async (req, res) => {
    await cohorts.deleteCohort(req.params.id);
    res.status(204).send();
  });

  // --- Enterprise Gradebook, xAPI (Tin Can) & SCORM 1.2 Export ---
  app.get('/api/admin/gradebook', authMiddleware, adminMiddleware, async (req, res) => {
    const planId = typeof req.query.planId === 'string' && req.query.planId.trim() ? req.query.planId.trim() : undefined;
    res.json(await gradebook.getGradebook({ planId }));
  });
  app.put('/api/admin/gradebook/weights', authMiddleware, adminMiddleware, async (req, res) => {
    res.json(await gradebook.saveGradebookWeights(req.body || {}));
  });
  app.put('/api/admin/gradebook/override', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const planId = String(req.body?.planId || '').trim();
      const userId = String(req.body?.userId || '').trim();
      if (!planId || !userId) return res.status(400).json({ message: 'planId and userId are required.' });
      await gradebook.setGradeOverride(planId, userId, req.body || {}, req.user!.id);
      res.status(204).send();
    } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });
  app.get('/api/admin/plans/:planId/scorm12', authMiddleware, adminMiddleware, async (req, res) => {
    const plan = await plans.getPlan(req.params.planId, req.user!.id);
    if (!plan) return res.status(404).json({ message: 'Course not found.' });
    const { filename, buffer } = buildScorm12Package(plan);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  });
  app.get('/api/admin/xapi/config', authMiddleware, adminMiddleware, async (_req, res) => {
    res.json(await xapi.getXapiConfig());
  });
  app.put('/api/admin/xapi/config', authMiddleware, adminMiddleware, async (req, res) => {
    try { res.json(await xapi.saveXapiConfig(req.body || {})); } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });
  app.post('/api/admin/xapi/test', authMiddleware, adminMiddleware, async (_req, res) => {
    res.json(await xapi.testXapiConnection());
  });
  app.get('/api/admin/xapi/statements', authMiddleware, adminMiddleware, async (req, res) => {
    const limit = Number(req.query.limit) || 100;
    res.json(await xapi.listXapiStatements(limit));
  });

  // --- SCORM 1.2 / 2004 Package Upload & Management ---
  app.post(
    '/api/admin/scorm/upload',
    authMiddleware,
    adminMiddleware,
    express.raw({ type: '*/*', limit: '26mb' }),
    async (req, res) => {
      try {
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (!buf.length) return res.status(400).json({ message: 'Empty SCORM zip upload.' });
        if (buf.length > 25 * 1024 * 1024) return res.status(413).json({ message: 'SCORM package exceeds 25 MB limit.' });
        let filename = String(req.headers['x-file-name'] || 'scorm-course.zip');
        try { filename = decodeURIComponent(filename); } catch { /* keep raw */ }
        const created = await scormPlayer.uploadScormPackage(buf, filename, req.user!.id);
        res.status(201).json(created);
      } catch (e: any) {
        if (e?.status) return res.status(e.status).json({ message: e.message });
        console.error('SCORM Upload Error:', e);
        res.status(500).json({ message: 'Failed to import SCORM package.' });
      }
    },
  );
  app.delete('/api/admin/scorm/:id', authMiddleware, adminMiddleware, async (req, res) => {
    await scormPlayer.deleteScormPackage(req.params.id);
    res.status(204).send();
  });
  app.get('/api/admin/scorm/:id/results', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      res.json(await scormPlayer.getScormPackageResults(req.params.id));
    } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });
  app.get('/api/admin/scorm/:id/results.csv', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const { filename, csv } = await scormPlayer.buildScormResultsCsv(req.params.id);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csv);
    } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });
  app.delete('/api/admin/scorm/:id/progress/:userId', authMiddleware, adminMiddleware, async (req, res) => {
    await scormPlayer.resetScormProgress(req.params.id, req.params.userId);
    res.status(204).send();
  });
  app.post('/api/admin/scorm/:id/nudge', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const result = await scormPlayer.nudgeScormLearners(
        req.params.id,
        { id: req.user!.id, name: req.user!.name, avatar: req.user!.avatar },
        req.body || {},
      );
      res.json(result);
    } catch (e: any) {
      if (e?.status) return res.status(e.status).json({ message: e.message });
      throw e;
    }
  });

  app.get('/api/admin/invites', authMiddleware, adminMiddleware, async (_req, res) => res.json({ inviteOnly: await isInviteOnly(), invites: await listInvites() }));
  const features = async () => ({ liveChat: await isLiveChatEnabled(), learnerConversations: await learnerConversationsAllowed() });
  app.get('/api/admin/features', authMiddleware, adminMiddleware, async (_req, res) => res.json(await features()));
  // Changes only the switches that are sent.
  app.put('/api/admin/features', authMiddleware, adminMiddleware, async (req, res) => {
    if (typeof req.body?.learnerConversations === 'boolean') await setLearnerConversationsAllowed(req.body.learnerConversations);
    if (typeof req.body?.liveChat === 'boolean') {
      const liveChat = req.body.liveChat;
      await setLiveChatEnabled(liveChat);
      pushUserEvent(
        'all',
        'features',
        { liveChat, toast: liveChat ? 'Admin opened Live Chat — check the Live Meet link in your sidebar.' : undefined },
        req.user!.id,
      );
    }
    res.json(await features());
  });
  app.put('/api/admin/signup', authMiddleware, adminMiddleware, async (req, res) => {
    const { mode } = parseBody(signupModeSchema, req.body);
    await setSignupMode(mode);
    res.json({ inviteOnly: mode === 'invite' });
  });
  app.post('/api/admin/invites', authMiddleware, adminMiddleware, async (req, res) => res.status(201).json(await createInvite(req.user!.id, req.body)));
  app.delete('/api/admin/invites/:code', authMiddleware, adminMiddleware, async (req, res) => { await deleteInvite(req.params.code); res.status(204).send(); });

  app.get('/api/admin/users', authMiddleware, adminMiddleware, async (_req, res) => res.json(await mysql.getAllUsers()));
  app.put('/api/admin/users/:userId/admin', authMiddleware, adminMiddleware, async (req, res) => {
    const targetId = req.params.userId;
    if (targetId === req.user!.id) {
      return res.status(400).json({ message: 'You cannot change your own admin privileges.' });
    }
    const isAdmin = Boolean(req.body?.isAdmin);
    const ok = await mysql.setUserAdmin(targetId, isAdmin);
    if (!ok) return res.status(404).json({ message: 'User not found.' });
    res.json({ userId: targetId, isAdmin });
  });
  app.post('/api/admin/users/:userId/reset-link', authMiddleware, adminMiddleware, async (req, res) => {
    try { res.status(201).json(await passwordResets.createResetLink(req.user!.id, req.params.userId)); } catch (error: any) {
      if (error?.status) return res.status(error.status).json({ message: error.message });
      throw error;
    }
  });
  app.get('/api/admin/plans', authMiddleware, adminMiddleware, async (_req, res) => res.json(await plans.getAllPlans()));
  app.delete('/api/admin/users/:userIdToDelete', authMiddleware, adminMiddleware, async (req, res) => {
    if (req.params.userIdToDelete === req.user!.id) return res.status(400).json({ message: 'You cannot delete your own admin account.' });
    await mysql.deleteUserAndData(req.params.userIdToDelete);
    res.status(204).send();
  });
  app.delete('/api/admin/posts/:postId', authMiddleware, adminMiddleware, async (req, res) => { await mysql.deletePostAndComments(req.params.postId); res.status(204).send(); });
  app.delete('/api/admin/database', authMiddleware, adminMiddleware, async (_req, res) => { await mysql.clearEntireDatabase(); await clearSignupMode(); await mysql.seedStaticPosts(); res.status(204).send(); });
  app.post('/api/admin/plan-of-the-week', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const { commentId } = req.body;
      if (!commentId) return res.status(400).json({ message: 'commentId is required.' });
      await mysql.setPlanOfTheWeek(commentId);
      res.status(204).send();
    } catch (error) {
      console.error('Set Plan of Week Error:', error);
      res.status(500).json({ message: 'Failed to set plan of the week.' });
    }
  });

  app.get('/api/admin/help', authMiddleware, adminMiddleware, async (_req, res) => res.json(await help.allReports()));
  app.get('/api/admin/help/:id', authMiddleware, adminMiddleware, async (req, res) => found(res, await help.anyReport(req.params.id)));
  app.post('/api/admin/help/:id/messages', authMiddleware, adminMiddleware, async (req, res) => found(res, await help.replyToReport(req.user!.id, req.params.id, req.body)));
  app.put('/api/admin/help/:id', authMiddleware, adminMiddleware, async (req, res) => found(res, await help.setReportStatus(req.params.id, req.body?.status)));

  // --- Topic of the day ---
  app.get('/api/topic-of-the-day', authMiddleware, async (req, res) => {
    try {
      const day = localDay(tzOf(req.get('x-timezone-offset')));
      const force = req.query.refresh === '1';
      const kept = force ? null : await storedTopic(req.user!.id, day);
      if (kept) return res.json(kept);
      try { await assertBudget(req.user!.id); }
      catch (e) { const old = await storedTopic(req.user!.id, day, true); if (old) return res.json(old); throw e; }
      const [rows]: any[] = await pool.query('SELECT title FROM learning_plans WHERE ownerId = ? OR JSON_CONTAINS(collaborators, CAST(? AS JSON)) LIMIT 12', [req.user!.id, JSON.stringify(req.user!.id)]);
      res.json(await runAs(req.user!.id, () => newTopic(req.user!.id, day, rows.map((r: any) => String(r.title)))));
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });

  // --- AI Routes ---
  app.post('/api/ai/chat', authMiddleware, async (req, res) => {
    try {
      await assertBudget(req.user!.id);
      const planId = text(req.body.planId, 100), lessonId = text(req.body.lessonId, 100);
      const meta = planId ? await plans.getPlanMeta(planId) : null;
      const allowed = meta && (meta.ownerId === req.user!.id || meta.collaborators.includes(req.user!.id));
      const context = allowed ? await plans.getTutorContext(planId, lessonId || undefined) : null;
      const mode = req.body?.mode === 'interview' ? 'interview' : 'tutor';
      const language = text(req.body?.language, 40);
      const stream = runAs(req.user!.id, () => streamChat(context, req.body.messages, mode, language));
      res.on('close', () => { if (!res.writableEnded) stream.abort(); });
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          if (!res.headersSent) res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.write(event.delta.text);
        }
      }
      const final = await stream.finalMessage();
      if (final.stop_reason === 'refusal') {
        if (!res.headersSent) return res.status(422).json({ message: 'The AI declined this request. Please rephrase it.' });
        res.write('\n\n_(The AI stopped here and declined to continue.)_');
      } else if (final.stop_reason === 'max_tokens') {
        res.write('\n\n_(Answer cut off because it was too long.)_');
      }
      res.end();
    } catch (error) {
      if (res.destroyed) return;
      const e = toAiError(error);
      if (!res.headersSent) return res.status(e.status).json({ message: e.message });
      res.end('\n\n_(The answer was interrupted. Please try again.)_');
    }
  });

  app.post('/api/ai/:task', authMiddleware, async (req, res) => {
    const task = Object.prototype.hasOwnProperty.call(TASKS, req.params.task) ? TASKS[req.params.task] : undefined;
    if (!task) return res.status(404).json({ message: 'Unknown AI task.' });
    try {
      await assertBudget(req.user!.id);
      res.json(await runAs(req.user!.id, () => task(req.body || {})));
    } catch (error) {
      const e = toAiError(error);
      res.status(e.status).json({ message: e.message });
    }
  });

  // --- GitHub Update Checker & Optional Host Webhook Updater ---
  const GITHUB_REPO = (process.env.GITHUB_REPO || 'razorwill-cmd/learning-with-ai').replace(/[^a-zA-Z0-9._/-]/g, '');
  let updateCache: { at: number; data: any } | null = null;

  app.get('/api/admin/updates', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const refresh = req.query.refresh === '1';
      if (!refresh && updateCache && Date.now() - updateCache.at < 300_000) {
        return res.json(updateCache.data);
      }
      const currentRaw = (process.env.APP_COMMIT || 'unknown').trim();
      const currentCommit = currentRaw === 'unknown' ? 'unknown' : currentRaw.slice(0, 7);
      const headers = { 'User-Agent': 'LearningWithAI-Updater/1.0', Accept: 'application/vnd.github+json' };

      const [commitRes, releaseRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${GITHUB_REPO}/commits/main`, { headers, signal: AbortSignal.timeout(8000) }),
        fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, { headers, signal: AbortSignal.timeout(8000) }).catch(() => null),
      ]);
      if (!commitRes.ok) return res.status(502).json({ message: 'Could not reach GitHub right now. Try again in a moment.' });

      const commitJson: any = await commitRes.json();
      const releaseJson: any = releaseRes && releaseRes.ok ? await releaseRes.json().catch(() => null) : null;
      const latestFull = String(commitJson?.sha || '');
      const latestCommit = latestFull.slice(0, 7) || 'unknown';
      const latestMessage = String(commitJson?.commit?.message || '').split('\n')[0].slice(0, 140);
      const latestDate = String(commitJson?.commit?.committer?.date || commitJson?.commit?.author?.date || '');
      const latestRelease = releaseJson?.tag_name ? String(releaseJson.tag_name) : null;
      let updateAvailable = currentCommit !== 'unknown' && latestCommit !== 'unknown' && currentCommit !== latestCommit;

      // Ignore docs-only changes (README, screenshots, licenses, etc.) so non-runtime edits don't trigger false update alerts
      if (updateAvailable) {
        const DOCS_ONLY_RE = /^(docs\/|\.github\/|[^/]+\.md$|LICENSE)/i;
        const compareRes = await fetch(
          `https://api.github.com/repos/${GITHUB_REPO}/compare/${currentCommit}...${latestCommit}`,
          { headers, signal: AbortSignal.timeout(8000) }
        ).catch(() => null);
        if (compareRes && compareRes.ok) {
          const cmp: any = await compareRes.json().catch(() => null);
          if (cmp?.status === 'identical' || cmp?.status === 'behind') {
            updateAvailable = false;
          } else if (Array.isArray(cmp?.files) && cmp.files.length > 0) {
            const hasAppChanges = cmp.files.some((f: any) => !DOCS_ONLY_RE.test(String(f?.filename || '')));
            if (!hasAppChanges) updateAvailable = false;
          }
        }
      }

      const data = {
        repo: GITHUB_REPO,
        currentCommit,
        latestCommit,
        latestMessage,
        latestDate,
        latestRelease,
        updateAvailable,
        compareUrl: currentCommit !== 'unknown' && latestCommit !== 'unknown'
          ? `https://github.com/${GITHUB_REPO}/compare/${currentCommit}...${latestCommit}`
          : `https://github.com/${GITHUB_REPO}/commits/main`,
        releaseUrl: releaseJson?.html_url || `https://github.com/${GITHUB_REPO}/releases`,
        webhookConfigured: Boolean((process.env.UPDATE_WEBHOOK_URL || '').trim()),
        updateCommand: 'git pull && ./scripts/update.sh --yes',
        checkedAt: Date.now(),
      };
      updateCache = { at: Date.now(), data };
      res.json(data);
    } catch (error) {
      if (updateCache) return res.json(updateCache.data);
      console.error('Update Check Error:', error);
      res.status(502).json({ message: 'Could not check GitHub for updates.' });
    }
  });

  app.post('/api/admin/updates/apply', authMiddleware, adminMiddleware, async (_req, res) => {
    const url = (process.env.UPDATE_WEBHOOK_URL || '').trim();
    if (!url || !/^https?:\/\/.+/.test(url)) {
      return res.status(400).json({ message: 'No host update webhook configured. Run "git pull && ./scripts/update.sh --yes" on your server.' });
    }
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const token = (process.env.UPDATE_WEBHOOK_TOKEN || '').trim();
      if (token) headers.Authorization = `Bearer ${token}`;
      const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ trigger: 'admin-ui' }), signal: AbortSignal.timeout(15000) });
      if (!r.ok) return res.status(502).json({ message: `Host updater responded with HTTP ${r.status}.` });
      updateCache = null;
      res.json({ ok: true, message: 'Update triggered on host! The app will briefly restart when ready.' });
    } catch (error: any) {
      res.status(502).json({ message: error?.message || 'Could not reach host update webhook.' });
    }
  });
};
