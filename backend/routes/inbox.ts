import express from 'express';
import * as inbox from '../services/inbox';
import { authMiddleware, limited, sendError } from './shared';

const viewOf = (v: unknown): inbox.View => (inbox.VIEWS.includes(v as inbox.View) ? (v as inbox.View) : 'inbox');
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

export const mountInboxRoutes = (app: express.Express) => {
  app.get('/api/inbox/threads', authMiddleware, async (req, res) => {
    res.json(await inbox.listThreads(req.user!.id, {
      view: viewOf(req.query.view), planId: str(req.query.planId), q: str(req.query.q),
      limit: Number(req.query.limit) || undefined, offset: Number(req.query.offset) || undefined,
    }));
  });
  app.get('/api/inbox/unread', authMiddleware, async (req, res) => res.json({ count: await inbox.unreadCount(req.user!.id, req.query.kind === 'conversation' ? 'conversation' : undefined) }));
  app.get('/api/inbox/recipients', authMiddleware, async (req, res) => res.json(await inbox.recipientsFor(req.user!)));
  app.get('/api/inbox/threads/:id', authMiddleware, async (req, res) => {
    const t = await inbox.getThread(req.user!.id, req.params.id);
    return t ? res.json(t) : res.status(404).json({ message: 'That conversation was not found.' });
  });
  app.post('/api/inbox/threads', authMiddleware, async (req, res) => {
    if (limited(`inbox-send:${req.user!.id}`, 30, 60_000)) return res.status(429).json({ message: 'Too many messages at once. Wait a minute and try again.' });
    try {
      res.status(201).json(await inbox.startConversation(req.user!, req.body || {}));
    } catch (e) { sendError(res, e); }
  });
  app.post('/api/inbox/threads/:id/messages', authMiddleware, async (req, res) => {
    if (limited(`inbox-send:${req.user!.id}`, 30, 60_000)) return res.status(429).json({ message: 'Too many messages at once. Wait a minute and try again.' });
    try {
      const u = req.user!;
      res.status(201).json(await inbox.reply(u.id, req.params.id, req.body?.body, u.username || u.name));
    } catch (e) { sendError(res, e); }
  });
  app.patch('/api/inbox/threads/:id', authMiddleware, async (req, res) => {
    try {
      const ok = await inbox.setFlags(req.user!.id, req.params.id, req.body || {});
      return ok ? res.status(204).send() : res.status(404).json({ message: 'That conversation was not found.' });
    } catch (e) { sendError(res, e); }
  });
};
