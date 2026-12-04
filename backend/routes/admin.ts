import express from 'express';
import * as mysql from '../services/mysqlService';
import * as plans from '../services/planService';
import * as help from '../services/helpdesk';
import * as passwordResets from '../services/passwordResets';
import * as cohorts from '../services/cohorts';
import { isDemoMode } from '../services/demo';
import { getBranding, isLiveChatEnabled, setBranding, setLiveChatEnabled } from '../services/settings';
import { clearSignupMode, createInvite, deleteInvite, isInviteOnly, listInvites, setSignupMode } from '../services/invites';
import { TASKS, aiStatus, assertBudget, removeApiKey, runAs, saveApiKey, saveProviderConfig, streamChat, toAiError } from '../services/aiService';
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
  app.get('/api/admin/ai', authMiddleware, adminMiddleware, (_req, res) => res.json(aiStatus()));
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
  app.delete('/api/admin/cohorts/:id', authMiddleware, adminMiddleware, async (req, res) => {
    await cohorts.deleteCohort(req.params.id);
    res.status(204).send();
  });

  app.get('/api/admin/invites', authMiddleware, adminMiddleware, async (_req, res) => res.json({ inviteOnly: await isInviteOnly(), invites: await listInvites() }));
  app.get('/api/admin/features', authMiddleware, adminMiddleware, async (_req, res) => res.json({ liveChat: await isLiveChatEnabled() }));
  app.put('/api/admin/features', authMiddleware, adminMiddleware, async (req, res) => {
    const liveChat = Boolean(req.body?.liveChat);
    await setLiveChatEnabled(liveChat);
    res.json({ liveChat });
  });
  app.put('/api/admin/signup', authMiddleware, adminMiddleware, async (req, res) => {
    const { mode } = parseBody(signupModeSchema, req.body);
    await setSignupMode(mode);
    res.json({ inviteOnly: mode === 'invite' });
  });
  app.post('/api/admin/invites', authMiddleware, adminMiddleware, async (req, res) => res.status(201).json(await createInvite(req.user!.id, req.body)));
  app.delete('/api/admin/invites/:code', authMiddleware, adminMiddleware, async (req, res) => { await deleteInvite(req.params.code); res.status(204).send(); });

  app.get('/api/admin/users', authMiddleware, adminMiddleware, async (_req, res) => res.json(await mysql.getAllUsers()));
  app.post('/api/admin/users/:userId/reset-link', authMiddleware, adminMiddleware, async (req, res) => {
    try { res.status(201).json(await passwordResets.createResetLink(req.user!.id, req.params.userId)); } catch (error: any) {
      if (error?.status) return res.status(error.status).json({ message: error.message });
      throw error;
    }
  });
  app.get('/api/admin/plans', authMiddleware, adminMiddleware, async (_req, res) => res.json(await plans.getAllPlans()));
  app.delete('/api/admin/users/:userIdToDelete', authMiddleware, adminMiddleware, async (req, res) => { await mysql.deleteUserAndData(req.params.userIdToDelete); res.status(204).send(); });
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
      const stream = runAs(req.user!.id, () => streamChat(context, req.body.messages, mode));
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
};
