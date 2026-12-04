import express from 'express';
import * as mysql from '../services/mysqlService';
import { isLiveChatEnabled } from '../services/settings';
import { getNotificationsForUser } from '../services/notifications';
import * as help from '../services/helpdesk';
import * as tts from '../services/tts';
import { fetchImage } from '../services/media';
import { SAMPLE_COURSE, SAMPLE_TOPIC } from '../services/sampleCourse';
import { UserAvatar } from '../types';
import { parseBody, v } from '../lib/validate';
import { MIN15, authMiddleware, limited, noteOwner, planOwner, selfOnly, text } from './shared';

const inviteResponseSchema = v.object({ status: v.oneOf(['accepted', 'declined'] as const, 'Invalid response.') });
const voteSchema = v.object({ voteType: v.oneOf(['up', 'down'] as const, 'Invalid vote.') });
const found = (res: express.Response, val: unknown) => (val ? res.json(val) : res.status(404).json({ message: 'That report isn’t here.' }));

let mediaInFlight = 0;
const speaking = new Map<string, number>();

export const mountCommunityRoutes = (app: express.Express) => {
  // --- Invitations ---
  app.get('/api/plans/:planId/people', authMiddleware, planOwner, async (req, res) => {
    if (limited(`people:${req.user!.id}`, 60, MIN15)) return res.status(429).json({ message: 'That’s a lot of searches. Wait a few minutes, then try again.' });
    res.json(await mysql.searchPeople(req.params.planId, req.user!.id, text(req.query.q, 200)));
  });

  app.post('/api/plans/:planId/invitations', authMiddleware, planOwner, async (req, res) => {
    try {
      if (limited(`inv:${req.user!.id}`, 30, MIN15)) return res.status(429).json({ message: 'Too many invitations sent. Please wait a few minutes and try again.' });
      let inviteeEmail = text(req.body.inviteeEmail, 200);
      const picked = typeof req.body.userId === 'string';
      if (picked) {
        const person = await mysql.getUserById(text(req.body.userId, 255));
        const priv = person?.privacy;
        if (!person || (priv?.nameSearch === 'nobody' && priv?.emailSearch === 'nobody')) return res.status(201).json({ message: mysql.NEUTRAL_INVITE });
        inviteeEmail = person.email;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteeEmail)) return res.status(400).json({ message: 'Enter a whole email address, like name@example.com.' });
      await mysql.createInvitation(req.params.planId, req.user!.id, inviteeEmail, picked, Boolean(req.user!.isAdmin));
      res.status(201).json({ message: mysql.NEUTRAL_INVITE });
    } catch (error: any) {
      if (error?.status === 400) return res.status(400).json({ message: error.message });
      console.error('Invitation Error:', error);
      res.status(500).json({ message: 'The invite could not be sent. Try again.' });
    }
  });

  app.get('/api/invitations', authMiddleware, async (req, res) => {
    try {
      res.json(await mysql.getInvitationsForUser(req.user!.email));
    } catch (error) {
      console.error('Get Invitations Error:', error);
      res.status(500).json({ message: 'Failed to retrieve invitations.' });
    }
  });

  app.put('/api/invitations/:invitationId', authMiddleware, async (req, res) => {
    try {
      const { status } = parseBody(inviteResponseSchema, req.body);
      await mysql.respondToInvitation(req.params.invitationId, req.user!.id, status);
      res.status(204).send();
    } catch (error: any) {
      if (error?.status) return res.status(error.status).json({ message: error.message });
      console.error('Respond to Invitation Error:', error);
      res.status(500).json({ message: 'Failed to respond to invitation.' });
    }
  });

  // --- Notes ---
  app.get('/api/users/:userId/notes', authMiddleware, selfOnly, async (req, res) => res.json(await mysql.getNotesForUser(req.params.userId)));
  app.post('/api/users/:userId/notes', authMiddleware, selfOnly, async (req, res) => res.status(201).json(await mysql.addNoteForUser(req.params.userId, req.body)));
  app.put('/api/notes/:noteId', authMiddleware, noteOwner, async (req, res) => { await mysql.updateNote(req.params.noteId, req.body); res.status(204).send(); });
  app.delete('/api/notes/:noteId', authMiddleware, noteOwner, async (req, res) => { await mysql.deleteNote(req.params.noteId); res.status(204).send(); });

  // --- Help desk ---
  app.get('/api/help', authMiddleware, async (req, res) => res.json(await help.myReports(req.user!.id)));
  app.get('/api/help/unread', authMiddleware, async (req, res) => res.json({ count: await help.myUnread(req.user!.id) }));
  app.post('/api/help', authMiddleware, async (req, res) => res.status(201).json(await help.createReport(req.user!.id, req.body)));
  app.get('/api/help/:id', authMiddleware, async (req, res) => found(res, await help.myReport(req.user!.id, req.params.id)));
  app.post('/api/help/:id/messages', authMiddleware, async (req, res) => found(res, await help.addToMyReport(req.user!.id, req.params.id, req.body)));

  // --- Media proxy & Kokoro TTS ---
  app.get('/api/media', async (req, res) => {
    if (limited(`media:${req.ip}`, 120, 60_000)) return res.status(429).json({ message: 'Too many requests.' });
    if (mediaInFlight >= 16) return res.status(503).json({ message: 'Busy.' });
    mediaInFlight += 1;
    try {
      const img = await fetchImage(String(req.query.u || '').slice(0, 2000)).catch(() => null);
      if (!img) return res.status(404).json({ message: 'Picture not found.' });
      res.set({ 'Content-Type': img.type, 'Cache-Control': 'public, max-age=604800, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" }).send(img.body);
    } finally {
      mediaInFlight -= 1;
    }
  });

  app.get('/api/tts/voices', authMiddleware, async (_req, res) => res.json({ voices: await tts.voices() }));
  app.post('/api/tts', authMiddleware, async (req, res) => {
    const id = req.user!.id;
    if (limited(`tts:${id}`, 300, MIN15)) return res.status(429).json({ message: 'That’s a lot of reading aloud. Wait a few minutes, then try again.' });
    const words = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!words || words.length > 500) return res.status(400).json({ message: 'Send 1 to 500 characters.' });
    const list = await tts.voices();
    if (!list.length) return res.status(503).json({ message: 'Kokoro voices aren’t set up on this site.' });
    if (!list.some(item => item.id === req.body?.voice)) return res.status(400).json({ message: 'Choose one of the voices.' });
    if ((speaking.get(id) || 0) >= 4) return res.status(429).json({ message: 'Already reading four parts for you. Wait for those first.' });
    speaking.set(id, (speaking.get(id) || 0) + 1);
    const stop = new AbortController();
    res.on('close', () => { if (!res.writableFinished) stop.abort(); });
    try {
      const audio = await tts.speak(words, req.body.voice, stop.signal);
      res.set({ 'Content-Type': audio.type, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' }).send(audio.data);
    } catch (e: any) {
      if (!res.headersSent && !stop.signal.aborted) res.status(e?.status === 400 ? 400 : 503).json({ message: e?.message || 'Kokoro couldn’t read this right now.' });
    } finally {
      const left = (speaking.get(id) || 1) - 1;
      if (left > 0) speaking.set(id, left); else speaking.delete(id);
    }
  });

  // --- Forum & Live Chat ---
  app.get('/api/forum/posts', async (_req, res) => res.json(await mysql.getForumPosts()));
  app.get('/api/forum/posts/:postId', async (req, res) => res.json(await mysql.getForumPost(req.params.postId)));
  app.get('/api/forum/posts/:postId/comments', async (req, res) => res.json(await mysql.getCommentsForPost(req.params.postId)));
  app.post('/api/forum/posts', authMiddleware, async (req, res) => {
    const title = text(req.body.title, 200), content = text(req.body.content, 20000);
    if (!title || !content) return res.status(400).json({ message: 'A title and some text are required.' });
    const u = req.user!;
    return res.status(201).json(await mysql.addForumPost({ title, content, userId: u.id, userName: u.username || u.name, userAvatar: u.avatar }));
  });
  app.post('/api/forum/posts/:postId/comments', authMiddleware, async (req, res) => {
    const content = text(req.body.content, 10000);
    const sharedPlanTitle = text(req.body.sharedPlanTitle, 300) || undefined;
    if (!content && !sharedPlanTitle) return res.status(400).json({ message: 'A comment cannot be empty.' });
    if (!(await mysql.getForumPost(req.params.postId))) return res.status(404).json({ message: 'Post not found.' });
    const u = req.user!;
    return res.status(201).json(await mysql.addCommentToPost({
      postId: req.params.postId, content, userId: u.id, userName: u.username || u.name, userAvatar: u.avatar, sharedPlanTitle,
      sharedPlanDescription: text(req.body.sharedPlanDescription, 2000) || undefined,
      sharedPlanTopic: (text(req.body.sharedPlanTopic, 300) === SAMPLE_TOPIC ? sharedPlanTitle || SAMPLE_COURSE.title : text(req.body.sharedPlanTopic, 300)) || undefined,
    }));
  });
  app.post('/api/vote/:collectionName/:docId', authMiddleware, async (req, res) => {
    if (!['forumPosts', 'forumComments'].includes(req.params.collectionName)) return res.status(400).json({ message: 'Invalid vote.' });
    const { voteType } = parseBody(voteSchema, req.body);
    await mysql.handleVote(req.params.collectionName as 'forumPosts' | 'forumComments', req.params.docId, req.user!.id, voteType);
    res.status(204).send();
  });
  app.get('/api/forum/plan-of-the-week', async (_req, res) => {
    try { res.json(await mysql.getPlanOfTheWeek()); } catch (error) {
      console.error('Get Plan of Week Error:', error);
      res.status(500).json({ message: 'Failed to fetch plan of the week.' });
    }
  });

  app.get('/api/features', authMiddleware, async (_req, res) => {
    res.json({ liveChat: await isLiveChatEnabled() });
  });

  app.get('/api/notifications', authMiddleware, async (req, res) => {
    try {
      res.json(await getNotificationsForUser(req.user!.id));
    } catch (error) {
      console.error('Get Notifications Error:', error);
      res.status(500).json({ message: 'Failed to load notifications.' });
    }
  });

  app.get('/api/chat/live', authMiddleware, async (req, res) => {
    try {
      if (!(await isLiveChatEnabled())) return res.status(403).json({ message: 'Live chat is disabled on this server.' });
      const since = req.query.since ? Number(req.query.since) : 0;
      const channel = typeof req.query.channel === 'string' ? req.query.channel : 'general';
      res.json(await mysql.getLiveChatMessages(since, channel));
    } catch (error) {
      console.error('Get Live Chat Error:', error);
      res.status(500).json({ message: 'Failed to fetch live chat messages.' });
    }
  });
  app.post('/api/chat/live', authMiddleware, async (req, res) => {
    try {
      if (!(await isLiveChatEnabled())) return res.status(403).json({ message: 'Live chat is disabled on this server.' });
      const { content, channel } = req.body;
      const u = req.user!;
      if (!content || typeof content !== 'string' || content.trim().length === 0) return res.status(400).json({ message: 'Message content cannot be empty.' });
      res.status(201).json(await mysql.addLiveChatMessage(u.id, u.username || u.name, u.avatar as UserAvatar, content.trim().slice(0, 4000), typeof channel === 'string' ? channel : 'general'));
    } catch (error) {
      console.error('Send Live Chat Error:', error);
      res.status(500).json({ message: 'Failed to send message.' });
    }
  });
  app.delete('/api/chat/live/:id', authMiddleware, async (req, res) => {
    try {
      if (!(await isLiveChatEnabled())) return res.status(403).json({ message: 'Live chat is disabled on this server.' });
      const ok = await mysql.deleteLiveChatMessage(req.params.id, req.user!.id, Boolean(req.user!.isAdmin));
      return ok ? res.status(204).send() : res.status(404).json({ message: 'Message not found.' });
    } catch (error) {
      console.error('Delete Live Chat Error:', error);
      res.status(500).json({ message: 'Failed to delete message.' });
    }
  });

  app.get('/api/chat/members', authMiddleware, async (req, res) => {
    try {
      if (!(await isLiveChatEnabled())) return res.status(403).json({ message: 'Live chat is disabled on this server.' });
      res.json(await mysql.getChatMembers(req.user!.id));
    } catch (error) {
      console.error('Get Chat Members Error:', error);
      res.status(500).json({ message: 'Failed to load members.' });
    }
  });
  app.get('/api/chat/dm/:peerId', authMiddleware, async (req, res) => {
    try {
      if (!(await isLiveChatEnabled())) return res.status(403).json({ message: 'Live chat is disabled on this server.' });
      const since = req.query.since ? Number(req.query.since) : 0;
      res.json(await mysql.getDirectMessages(req.user!.id, req.params.peerId, since));
    } catch (error) {
      console.error('Get DMs Error:', error);
      res.status(500).json({ message: 'Failed to load direct messages.' });
    }
  });
  app.post('/api/chat/dm/:peerId', authMiddleware, async (req, res) => {
    try {
      if (!(await isLiveChatEnabled())) return res.status(403).json({ message: 'Live chat is disabled on this server.' });
      const { content } = req.body;
      const u = req.user!;
      if (req.params.peerId === u.id) return res.status(400).json({ message: 'Cannot send a direct message to yourself.' });
      if (!content || typeof content !== 'string' || content.trim().length === 0) return res.status(400).json({ message: 'Message content cannot be empty.' });
      res.status(201).json(await mysql.addDirectMessage(u.id, u.username || u.name, u.avatar as UserAvatar, req.params.peerId, content.trim().slice(0, 4000)));
    } catch (error) {
      console.error('Send DM Error:', error);
      res.status(500).json({ message: 'Failed to send direct message.' });
    }
  });
  app.delete('/api/chat/dm/:id', authMiddleware, async (req, res) => {
    try {
      if (!(await isLiveChatEnabled())) return res.status(403).json({ message: 'Live chat is disabled on this server.' });
      const ok = await mysql.deleteDirectMessage(req.params.id, req.user!.id);
      return ok ? res.status(204).send() : res.status(404).json({ message: 'Message not found.' });
    } catch (error) {
      console.error('Delete DM Error:', error);
      res.status(500).json({ message: 'Failed to delete message.' });
    }
  });
};
