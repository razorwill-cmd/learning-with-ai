import * as hub from '../services/communityHub';
import express from 'express';
import crypto from 'crypto';
import * as requests from '../services/featureRequests';
import * as mysql from '../services/mysqlService';
import * as plans from '../services/planService';
import * as courseShares from '../services/courseShares';
import { REQUEST_MODULE_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import { pool } from '../services/database';
import { isDevModeEnabled, isLiveChatEnabled } from '../services/settings';
import { getNotificationsForUser } from '../services/notifications';
import { joinRoomSse, handleRoomSignal, closeRoom, isUserKicked } from '../services/webrtcSignaling';
import { subscribeUserEvents, pushUserEvent } from '../services/userEvents';
import { tzOf } from '../services/activity';
import * as help from '../services/helpdesk';
import * as inbox from '../services/inbox';
import * as tts from '../services/tts';
import * as depth from '../services/depth';
import { fetchImage } from '../services/media';
import { SAMPLE_COURSE, SAMPLE_TOPIC } from '../services/sampleCourse';
import { UserAvatar } from '../types';
import { parseBody, v } from '../lib/validate';
import { MIN15, authMiddleware, limited, noteOwner, planOwner, selfOnly, text } from './shared';

const inviteResponseSchema = v.object({ status: v.oneOf(['accepted', 'declined'] as const, 'Invalid response.') });
const voteSchema = v.object({ voteType: v.oneOf(['up', 'down'] as const, 'Invalid vote.') });
const found = (res: express.Response, val: unknown) => (val ? res.json(val) : res.status(404).json({ message: 'That report isn’t here.' }));

let mediaInFlight = 0;
let depthInFlight = 0;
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

  // --- Media proxy, 3D depth maps & Kokoro TTS ---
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

  app.get('/api/depth/status', async (_req, res) => res.json({ available: await depth.available() }));
  app.get('/api/depth', authMiddleware, async (req, res) => {
    if (limited(`depth:${req.user!.id}`, 30, 60_000)) return res.status(429).json({ message: 'Too many 3D depth requests. Wait a moment and try again.' });
    if (!(await depth.available())) return res.status(503).json({ message: '3D depth explorer is not set up on this site.' });
    if (depthInFlight >= 4) return res.status(503).json({ message: 'Busy.' });
    depthInFlight += 1;
    const stop = new AbortController();
    res.on('close', () => { if (!res.writableFinished) stop.abort(); });
    try {
      const img = await fetchImage(String(req.query.u || '').slice(0, 2000)).catch(() => null);
      if (!img) return res.status(404).json({ message: 'Picture not found.' });
      const map = await depth.estimateDepth(img.body, img.type, stop.signal);
      res.set({
        'Content-Type': map.type,
        'Cache-Control': 'private, max-age=604800',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      }).send(map.data);
    } catch (e: any) {
      if (!res.headersSent && !stop.signal.aborted) {
        res.status(e?.status === 400 ? 400 : 503).json({ message: e?.message || 'Could not build a 3D depth map right now.' });
      }
    } finally {
      depthInFlight -= 1;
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
  app.get('/api/forum/trending', authMiddleware, async (_req, res) => {
    res.json(await hub.trendingDiscussions());
  });
  app.get('/api/forum/hub', authMiddleware, async (req, res) => {
    res.set('Cache-Control', 'private, no-store').json(await hub.getHub(req.user!.id));
  });
  app.put('/api/forum/posts/:postId/mark', authMiddleware, async (req, res) => {
    const { key, value } = req.body || {};
    if ((key !== 'saved' && key !== 'following') || typeof value !== 'boolean') {
      return res.status(400).json({ message: 'Choose a bookmark or follow setting.' });
    }
    if (!await hub.setMark(req.user!.id, req.params.postId, key, value)) {
      return res.status(404).json({ message: 'Discussion not found.' });
    }
    res.status(204).send();
  });
  app.get('/api/forum/posts', async (_req, res) => res.json(await mysql.getForumPosts()));
  app.get('/api/forum/posts/:postId', async (req, res) => {
    const post = await mysql.getForumPost(req.params.postId);
    return post ? res.json(post) : res.status(404).json({ message: 'Post not found.' });
  });
  app.get('/api/forum/posts/:postId/comments', async (req, res) => res.json(await mysql.getCommentsForPost(req.params.postId)));
  app.post('/api/forum/posts', authMiddleware, async (req, res) => {
    if (limited(`forum-post:${req.user!.id}`, 20, MIN15)) return res.status(429).json({ message: 'Too many posts. Please wait a few minutes.' });
    const title = text(req.body.title, 200), content = text(req.body.content, 20000);
    if (!title || !content) return res.status(400).json({ message: 'A title and some text are required.' });
    const u = req.user!;
    const post = await mysql.addForumPost({ title, content, userId: u.id, userName: u.username || u.name, userAvatar: u.avatar });
    await hub.published(post).catch(error => console.error('Post alert failed', error));
    return res.status(201).json(post);
  });
  app.post('/api/forum/posts/:postId/comments', authMiddleware, async (req, res) => {
    if (limited(`forum-comment:${req.user!.id}`, 60, MIN15)) return res.status(429).json({ message: 'Too many comments. Please wait a few minutes.' });
    const content = text(req.body.content, 10000);
    const isBoard = req.params.postId === REQUEST_MODULE_POST_ID;
    const sharedPlanTitle = isBoard ? undefined : text(req.body.sharedPlanTitle, 300) || undefined;
    if (!content && !sharedPlanTitle) return res.status(400).json({ message: 'A comment cannot be empty.' });
    const post = await mysql.getForumPost(req.params.postId);
    if (!post) return res.status(404).json({ message: 'Post not found.' });
    const u = req.user!;
    const requestInfo = isBoard ? await requests.parseSubmission(req.body) : undefined;
    // A course the sharer owns is shared as a copy: its Share link goes on, and learners copy it through that link.
    // Any other course (a class course, one shared with them) is shared as before: title, topic and summary.
    const planId = text(req.body.sharedPlanId, 255);
    const sharedPlan = planId && req.params.postId === SHARE_PLAN_POST_ID && (await plans.getPlanMeta(planId))?.ownerId === u.id
      ? { planId, token: (await courseShares.createShare(planId, u.id)).token }
      : undefined;
    const comment = await mysql.addCommentToPost({
      postId: req.params.postId, content, requestInfo, userId: u.id, userName: u.username || u.name, userAvatar: u.avatar, sharedPlanTitle, sharedPlan,
      sharedPlanDescription: text(req.body.sharedPlanDescription, 2000) || undefined,
      sharedPlanTopic: (text(req.body.sharedPlanTopic, 300) === SAMPLE_TOPIC ? sharedPlanTitle || SAMPLE_COURSE.title : text(req.body.sharedPlanTopic, 300)) || undefined,
    });
    await hub.published(post, comment).catch(error => console.error('Reply alert failed', error));
    return res.status(201).json(comment);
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

  const userHasMeetOrDmAccess = async (u: { id: string; isAdmin?: boolean }): Promise<{ liveChat: boolean; liveMeet: boolean; hasLiveMeet: boolean }> => {
    const liveChat = await isLiveChatEnabled();
    let hasLiveMeet = false;
    let hasScheduledOrLiveMeet = false;
    try {
      const [rows]: any[] = await pool.query(
        `SELECT m.status FROM live_meetings m
         LEFT JOIN live_meeting_invites i ON i.meetingId = m.id AND i.userId = ?
         WHERE m.status IN ('live', 'scheduled')
           AND (? = 1 OR m.isPrivate = 0 OR m.createdBy = ? OR i.userId IS NOT NULL)
         LIMIT 5`,
        [u.id, u.isAdmin ? 1 : 0, u.id],
      );
      hasScheduledOrLiveMeet = rows.length > 0;
      hasLiveMeet = rows.some((r: any) => r.status === 'live');
    } catch { /* ignore */ }
    if (u.isAdmin) return { liveChat, liveMeet: true, hasLiveMeet };
    return { liveChat, liveMeet: liveChat || hasScheduledOrLiveMeet, hasLiveMeet };
  };

  const canViewMeetOrChat = async (u: { id: string; isAdmin?: boolean }) => {
    const { liveChat, liveMeet } = await userHasMeetOrDmAccess(u);
    return liveChat || liveMeet;
  };

  // Learners can only send chat messages while an Admin-started Live Chat is open OR while a Live Meet they're in is LIVE.
  const canSendChatNow = async (u: { id: string; isAdmin?: boolean }) => {
    if (u.isAdmin) return true;
    const { liveChat, hasLiveMeet } = await userHasMeetOrDmAccess(u);
    return liveChat || hasLiveMeet;
  };

  const canJoinMeeting = async (meetingId: string, u: { id: string; isAdmin?: boolean }, requireLive = false): Promise<boolean> => {
    const [[m]]: any[] = await pool.query('SELECT isPrivate, createdBy, status FROM live_meetings WHERE id = ?', [meetingId]);
    if (!m) return false;
    if (requireLive && m.status !== 'live') return false;
    if (u.isAdmin || !m.isPrivate || m.createdBy === u.id) return true;
    const [[inv]]: any[] = await pool.query('SELECT 1 AS ok FROM live_meeting_invites WHERE meetingId = ? AND userId = ?', [meetingId, u.id]);
    return Boolean(inv?.ok);
  };

  app.get('/api/features', authMiddleware, async (req, res) => {
    const [access, devMode] = await Promise.all([
      userHasMeetOrDmAccess(req.user!),
      isDevModeEnabled().catch(() => false),
    ]);
    res.json({ ...access, devMode: devMode && Boolean(req.user!.isAdmin) }); // the developer panel is for admins
  });

  app.get('/api/notifications', authMiddleware, async (req, res) => {
    try {
      const tz = tzOf(req.query.tz ?? req.get('x-timezone-offset'));
      res.json(await getNotificationsForUser(req.user!.id, tz));
    } catch (error) {
      console.error('Get Notifications Error:', error);
      res.status(500).json({ message: 'Failed to load notifications.' });
    }
  });

  app.get('/api/notifications/stream', authMiddleware, (req, res) => {
    subscribeUserEvents(req.user!.id, req, res);
  });

  app.get('/api/chat/live', authMiddleware, async (req, res) => {
    try {
      if (!(await canViewMeetOrChat(req.user!))) return res.status(403).json({ message: 'Live Meet & Chat is currently closed.' });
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
      if (!(await canSendChatNow(req.user!))) return res.status(403).json({ message: 'Chat is currently closed. It opens when an admin starts a Live Meet or Live Chat.' });
      const { content, channel } = req.body;
      const u = req.user!;
      if (!content || typeof content !== 'string' || content.trim().length === 0) return res.status(400).json({ message: 'Message content cannot be empty.' });
      res.status(201).json(await mysql.addLiveChatMessage(u.id, u.username || u.name, u.avatar as UserAvatar, content.trim().slice(0, 4000), typeof channel === 'string' ? channel : 'general'));
    } catch (error) {
      console.error('Send Live Chat Error:', error);
      res.status(500).json({ message: 'Failed to send message.' });
    }
  });
  app.delete('/api/chat/live', authMiddleware, async (req, res) => {
    try {
      if (!req.user!.isAdmin) return res.status(403).json({ message: 'Only admins can clear chat channels.' });
      const channel = mysql.normalizeChannel(typeof req.query.channel === 'string' ? req.query.channel : 'general');
      await pool.query('DELETE FROM live_chat_messages WHERE channel = ?', [channel]);
      res.status(204).send();
    } catch (error) {
      console.error('Clear Live Chat Error:', error);
      res.status(500).json({ message: 'Failed to clear chat.' });
    }
  });

  app.delete('/api/chat/live/:id', authMiddleware, async (req, res) => {
    try {
      if (!(await canViewMeetOrChat(req.user!))) return res.status(403).json({ message: 'Live Meet & Chat is currently closed.' });
      const ok = await mysql.deleteLiveChatMessage(req.params.id, req.user!.id, Boolean(req.user!.isAdmin));
      return ok ? res.status(204).send() : res.status(404).json({ message: 'Message not found.' });
    } catch (error) {
      console.error('Delete Live Chat Error:', error);
      res.status(500).json({ message: 'Failed to delete message.' });
    }
  });

  app.get('/api/chat/members', authMiddleware, async (req, res) => {
    try {
      const u = req.user!;
      const allMembers = await mysql.getChatMembers(u.id);
      if (u.isAdmin) return res.json(allMembers);
      // Non-admin learners can only see/reply to admins who have messaged them (never other learners)
      const [adminRows]: any[] = await pool.query('SELECT id FROM users WHERE isAdmin = 1');
      const adminIds = new Set(adminRows.map((r: any) => String(r.id)));
      res.json(allMembers.filter(m => adminIds.has(m.id) && (m.lastMessageAt !== null || m.unreadCount > 0)));
    } catch (error) {
      console.error('Get Chat Members Error:', error);
      res.status(500).json({ message: 'Failed to load members.' });
    }
  });
  app.get('/api/chat/dm/:peerId', authMiddleware, async (req, res) => {
    try {
      const u = req.user!;
      if (!u.isAdmin) {
        const [[peer]]: any[] = await pool.query('SELECT isAdmin FROM users WHERE id = ?', [req.params.peerId]);
        if (!peer?.isAdmin) return res.status(403).json({ message: 'Direct messages are only available with administrators.' });
      }
      const since = req.query.since ? Number(req.query.since) : 0;
      res.json(await mysql.getDirectMessages(u.id, req.params.peerId, since));
    } catch (error) {
      console.error('Get DMs Error:', error);
      res.status(500).json({ message: 'Failed to load direct messages.' });
    }
  });
  app.post('/api/chat/dm/:peerId', authMiddleware, async (req, res) => {
    try {
      const u = req.user!;
      if (!u.isAdmin) {
        const [[peer]]: any[] = await pool.query('SELECT isAdmin FROM users WHERE id = ?', [req.params.peerId]);
        if (!peer?.isAdmin) return res.status(403).json({ message: 'Only administrators can initiate direct messages with learners.' });
        if (limited(`inbox-send:${u.id}`, 30, 60_000)) return res.status(429).json({ message: 'Too many messages at once. Wait a minute and try again.' });
        try { await inbox.checkLearnerDm(u.id, req.params.peerId); } catch (e: any) { return res.status(e?.status || 500).json({ message: e?.message || 'Failed to send direct message.' }); }
      }
      const { content } = req.body;
      if (req.params.peerId === u.id) return res.status(400).json({ message: 'Cannot send a direct message to yourself.' });
      if (!content || typeof content !== 'string' || content.trim().length === 0) return res.status(400).json({ message: 'Message content cannot be empty.' });
      const created = await mysql.addDirectMessage(u.id, u.username || u.name, u.avatar as UserAvatar, req.params.peerId, content.trim().slice(0, 4000));
      pushUserEvent(
        [req.params.peerId],
        'dm',
        {
          from: u.username || u.name,
          fromId: u.id,
          toast: `💬 Private message from ${u.username || u.name}`,
        },
        u.id,
      );
      pushUserEvent([req.params.peerId], 'inbox', {}, u.id);
      res.status(201).json(created);
    } catch (error) {
      console.error('Send DM Error:', error);
      res.status(500).json({ message: 'Failed to send direct message.' });
    }
  });
  app.delete('/api/chat/dm/:id', authMiddleware, async (req, res) => {
    try {
      const ok = await mysql.deleteDirectMessage(req.params.id, req.user!.id);
      return ok ? res.status(204).send() : res.status(404).json({ message: 'Message not found.' });
    } catch (error) {
      console.error('Delete DM Error:', error);
      res.status(500).json({ message: 'Failed to delete message.' });
    }
  });

  // --- Live Conference Meetings (Admin-scheduled, private invites supported, native WebRTC or external link) ---
  app.get('/api/chat/meetings', authMiddleware, async (req, res) => {
    try {
      const u = req.user!;
      if (!(await canViewMeetOrChat(u))) return res.status(403).json({ message: 'Live Meet is currently closed.' });
      const [rows]: any[] = await pool.query(
        `SELECT m.*,
                COUNT(DISTINCT r.userId) AS rsvpCount,
                MAX(CASE WHEN r.userId = ? THEN 1 ELSE 0 END) AS rsvped
         FROM live_meetings m
         LEFT JOIN live_meeting_rsvps r ON r.meetingId = m.id
         WHERE (? = 1 OR m.isPrivate = 0 OR m.createdBy = ? OR EXISTS (SELECT 1 FROM live_meeting_invites i WHERE i.meetingId = m.id AND i.userId = ?))
         GROUP BY m.id
         ORDER BY FIELD(m.status, 'live', 'scheduled', 'ended'), m.scheduledAt ASC
         LIMIT 40`,
        [u.id, u.isAdmin ? 1 : 0, u.id, u.id],
      );
      const ids = rows.map((r: any) => String(r.id));
      const inviteMap = new Map<string, { userId: string; name: string }[]>();
      if (ids.length) {
        const [invRows]: any[] = await pool.query(
          `SELECT i.meetingId, i.userId, COALESCE(NULLIF(u.username, ''), u.name, 'Learner') AS displayName
           FROM live_meeting_invites i
           JOIN users u ON u.id = i.userId
           WHERE i.meetingId IN (?)`,
          [ids],
        );
        for (const ir of invRows) {
          const mid = String(ir.meetingId);
          const list = inviteMap.get(mid) || [];
          list.push({ userId: String(ir.userId), name: String(ir.displayName) });
          inviteMap.set(mid, list);
        }
      }
      res.json(
        rows.map((r: any) => {
          const invs = inviteMap.get(String(r.id)) || [];
          return {
            id: String(r.id),
            title: String(r.title),
            description: r.description ? String(r.description) : '',
            scheduledAt: Number(r.scheduledAt),
            durationMin: Number(r.durationMin) || 60,
            roomSlug: String(r.roomSlug),
            externalUrl: r.externalUrl ? String(r.externalUrl) : null,
            status: String(r.status) as 'scheduled' | 'live' | 'ended',
            isPrivate: Boolean(r.isPrivate),
            invitedUserIds: invs.map(x => x.userId),
            invitedNames: invs.map(x => x.name),
            createdBy: String(r.createdBy),
            createdByName: String(r.createdByName),
            createdAt: Number(r.createdAt),
            rsvpCount: Number(r.rsvpCount) || 0,
            rsvped: Boolean(r.rsvped),
          };
        }),
      );
    } catch (error) {
      console.error('List Meetings Error:', error);
      res.status(500).json({ message: 'Failed to load meetings.' });
    }
  });

  app.post('/api/chat/meetings', authMiddleware, async (req, res) => {
    try {
      const u = req.user!;
      if (!u.isAdmin) return res.status(403).json({ message: 'Only admins can schedule or announce meetings.' });
      const title = text(req.body?.title, 200);
      if (!title) return res.status(400).json({ message: 'Meeting title is required.' });
      const description = text(req.body?.description, 1000);
      const scheduledAt = Number(req.body?.scheduledAt) || Date.now();
      const durationMin = Math.min(480, Math.max(10, Number(req.body?.durationMin) || 60));
      const startNow = Boolean(req.body?.startNow);
      const announceInChat = req.body?.announceInChat !== false;
      const isPrivate = Boolean(req.body?.isPrivate);
      const invitedUserIds: string[] = isPrivate && Array.isArray(req.body?.invitedUserIds)
        ? [...new Set(req.body.invitedUserIds.map((x: unknown) => String(x || '').trim()).filter(Boolean))].slice(0, 100) as string[]
        : [];
      if (isPrivate && invitedUserIds.length === 0) {
        return res.status(400).json({ message: 'Select at least one person to invite for a private meeting.' });
      }
      let externalUrl: string | null = null;
      const rawUrl = text(req.body?.externalUrl, 500);
      if (rawUrl) {
        try {
          const parsed = new URL(rawUrl);
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('bad');
          externalUrl = parsed.toString();
        } catch {
          return res.status(400).json({ message: 'External meeting link must be a valid https:// URL.' });
        }
      }
      const id = `meet-${crypto.randomBytes(6).toString('hex')}`;
      const roomSlug = `LearningWithAI-${crypto.randomBytes(6).toString('hex')}`;
      const status = startNow ? 'live' : 'scheduled';
      const now = Date.now();
      const authorName = u.username || u.name || 'Admin';

      await pool.query(
        `INSERT INTO live_meetings (id, title, description, scheduledAt, durationMin, roomSlug, externalUrl, status, isPrivate, createdBy, createdByName, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, title, description || null, startNow ? now : scheduledAt, durationMin, roomSlug, externalUrl, status, isPrivate ? 1 : 0, u.id, authorName, now],
      );

      for (const targetUid of invitedUserIds) {
        await pool.query(
          'INSERT IGNORE INTO live_meeting_invites (meetingId, userId, createdAt) VALUES (?, ?, ?)',
          [id, targetUid, now],
        ).catch(() => undefined);
      }

      // Real-time push notifications handle meeting alerts cleanly without spamming the chat feed.
      void announceInChat;

      pushUserEvent(
        isPrivate ? invitedUserIds : 'all',
        'meeting',
        {
          id,
          status,
          toast: startNow
            ? `🔴 Live Meet now: "${title}"`
            : `📅 New Meet scheduled: "${title}"`,
        },
        u.id,
      );

      res.status(201).json({
        id, title, description, scheduledAt: startNow ? now : scheduledAt, durationMin, roomSlug, externalUrl, status,
        isPrivate, invitedUserIds, invitedNames: [],
        createdBy: u.id, createdByName: authorName, createdAt: now, rsvpCount: 0, rsvped: false,
      });
    } catch (error) {
      console.error('Create Meeting Error:', error);
      res.status(500).json({ message: 'Failed to schedule meeting.' });
    }
  });

  app.patch('/api/chat/meetings/:id', authMiddleware, async (req, res) => {
    try {
      const u = req.user!;
      if (!u.isAdmin) return res.status(403).json({ message: 'Only admins can update meetings.' });
      const status = String(req.body?.status || '');
      if (!['scheduled', 'live', 'ended'].includes(status)) return res.status(400).json({ message: 'Invalid status.' });
      const [[existing]]: any[] = await pool.query('SELECT * FROM live_meetings WHERE id = ?', [req.params.id]);
      if (!existing) return res.status(404).json({ message: 'Meeting not found.' });
      await pool.query('UPDATE live_meetings SET status = ? WHERE id = ?', [status, req.params.id]);
      if (status === 'ended') {
        closeRoom(req.params.id, 'ended');
      }
      let targets: string[] | 'all' = 'all';
      if (existing.isPrivate) {
        const [invs]: any[] = await pool.query('SELECT userId FROM live_meeting_invites WHERE meetingId = ?', [req.params.id]);
        targets = invs.map((row: any) => String(row.userId));
      }
      pushUserEvent(
        targets,
        'meeting',
        {
          id: req.params.id,
          status,
          toast: status === 'live' && existing.status !== 'live' ? `🔴 Live Meet now: "${existing.title}"` : undefined,
        },
        u.id,
      );
      res.json({ ok: true, id: req.params.id, status });
    } catch (error) {
      console.error('Update Meeting Error:', error);
      res.status(500).json({ message: 'Failed to update meeting.' });
    }
  });

  app.delete('/api/chat/meetings/:id', authMiddleware, async (req, res) => {
    try {
      if (!req.user!.isAdmin) return res.status(403).json({ message: 'Only admins can delete meetings.' });
      const [[m]]: any[] = await pool.query('SELECT isPrivate FROM live_meetings WHERE id = ?', [req.params.id]);
      if (!m) return res.status(404).json({ message: 'Meeting not found.' });
      let invitees: string[] = [];
      if (m.isPrivate) {
        const [invRows]: any[] = await pool.query('SELECT userId FROM live_meeting_invites WHERE meetingId = ?', [req.params.id]);
        const [adminRows]: any[] = await pool.query('SELECT id FROM users WHERE isAdmin = 1');
        invitees = [...new Set([...invRows.map((r: any) => String(r.userId)), ...adminRows.map((r: any) => String(r.id))])];
      }
      closeRoom(req.params.id, 'deleted');
      await pool.query('DELETE FROM live_meetings WHERE id = ?', [req.params.id]);
      pushUserEvent(m.isPrivate ? invitees : 'all', 'meeting', { id: req.params.id, status: 'deleted' }, req.user!.id);
      return res.status(204).send();
    } catch (error) {
      console.error('Delete Meeting Error:', error);
      res.status(500).json({ message: 'Failed to delete meeting.' });
    }
  });

  app.post('/api/chat/meetings/:id/rsvp', authMiddleware, async (req, res) => {
    try {
      const u = req.user!;
      if (!(await canJoinMeeting(req.params.id, u))) return res.status(403).json({ message: 'You are not invited to this meeting.' });
      const [[has]]: any[] = await pool.query('SELECT 1 AS ok FROM live_meeting_rsvps WHERE meetingId = ? AND userId = ?', [req.params.id, u.id]);
      let rsvped = false;
      if (has) {
        await pool.query('DELETE FROM live_meeting_rsvps WHERE meetingId = ? AND userId = ?', [req.params.id, u.id]);
      } else {
        await pool.query('INSERT IGNORE INTO live_meeting_rsvps (meetingId, userId, createdAt) VALUES (?, ?, ?)', [req.params.id, u.id, Date.now()]);
        rsvped = true;
      }
      const [[cnt]]: any[] = await pool.query('SELECT COUNT(*) AS n FROM live_meeting_rsvps WHERE meetingId = ?', [req.params.id]);
      res.json({ rsvped, rsvpCount: Number(cnt?.n) || 0 });
    } catch (error) {
      console.error('RSVP Meeting Error:', error);
      res.status(500).json({ message: 'Failed to update RSVP.' });
    }
  });

  // --- Native Self-Hosted WebRTC Conference Signaling (SSE + POST) ---
  app.get('/api/chat/meetings/ice-config', authMiddleware, (_req, res) => {
    const iceServers: { urls: string | string[]; username?: string; credential?: string }[] = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];
    const turnUrls = String(process.env.TURN_URL || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    if (turnUrls.length > 0) {
      const username = String(process.env.TURN_USERNAME || '').trim();
      const credential = String(process.env.TURN_PASSWORD || '').trim();
      iceServers.push({
        urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
        ...(username ? { username } : {}),
        ...(credential ? { credential } : {}),
      });
    }
    res.json({ iceServers });
  });

  app.get('/api/chat/meetings/:id/events', authMiddleware, async (req, res) => {
    try {
      const u = req.user!;
      if (!(await canJoinMeeting(req.params.id, u, true))) return res.status(403).json({ message: 'This meeting is not currently live or you are not invited.' });
      if (!u.isAdmin && isUserKicked(req.params.id, u.id)) return res.status(403).json({ message: 'You were removed from this meeting.' });
      joinRoomSse(
        req.params.id,
        { id: u.id, name: u.username || u.name || 'Learner', avatar: (u.avatar || 'avatar01') as UserAvatar, isAdmin: Boolean(u.isAdmin) },
        req,
        res,
      );
    } catch (error) {
      console.error('Meeting SSE Error:', error);
      if (!res.headersSent) res.status(500).json({ message: 'Could not join conference room.' });
    }
  });

  app.post('/api/chat/meetings/:id/signal', authMiddleware, async (req, res) => {
    try {
      const u = req.user!;
      if (!(await canJoinMeeting(req.params.id, u, true))) return res.status(403).json({ message: 'This meeting is not currently live or you are not invited.' });
      if (!u.isAdmin && isUserKicked(req.params.id, u.id)) return res.status(403).json({ message: 'You were removed from this meeting.' });
      const result = handleRoomSignal(req.params.id, { id: u.id, isAdmin: Boolean(u.isAdmin) }, req.body || {});
      if (!result.ok) return res.status(result.status || 400).json({ message: result.message || 'Signal rejected.' });
      res.json({ ok: true });
    } catch (error) {
      console.error('Meeting Signal Error:', error);
      res.status(500).json({ message: 'Could not relay WebRTC signal.' });
    }
  });

  // --- Chat Attachments (Images, Videos, Files) ---
  const SAFE_INLINE_IMAGES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);
  const SAFE_INLINE_VIDEOS = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg']);
  const MAX_CHAT_UPLOAD = 25 * 1024 * 1024;

  app.post(
    '/api/chat/attachments',
    authMiddleware,
    express.raw({ type: '*/*', limit: '26mb' }),
    async (req, res) => {
      try {
        if (!(await canSendChatNow(req.user!))) return res.status(403).json({ message: 'Chat is currently closed.' });
        if (limited(`chat-att:${req.user!.id}`, 30, MIN15)) return res.status(429).json({ message: 'Too many uploads. Wait a few minutes and try again.' });
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (!buf.length) return res.status(400).json({ message: 'Empty file upload.' });
        if (buf.length > MAX_CHAT_UPLOAD) return res.status(413).json({ message: 'File exceeds the 25 MB limit.' });

        let rawName = String(req.headers['x-file-name'] || 'attachment');
        try { rawName = decodeURIComponent(rawName); } catch { /* keep raw */ }
        const filename = rawName.replace(/[\\/\r\n\0|[\]]+/g, '_').trim().slice(0, 180) || 'attachment';
        const rawMime = String(req.headers['x-file-type'] || req.headers['content-type'] || 'application/octet-stream')
          .split(';')[0]
          .trim()
          .toLowerCase()
          .slice(0, 100);
        const mimeType = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(rawMime) ? rawMime : 'application/octet-stream';
        const kind: 'image' | 'video' | 'file' = SAFE_INLINE_IMAGES.has(mimeType)
          ? 'image'
          : SAFE_INLINE_VIDEOS.has(mimeType)
            ? 'video'
            : 'file';

        const id = `att-${crypto.randomBytes(8).toString('hex')}`;
        const now = Date.now();
        await pool.query(
          `INSERT INTO chat_attachments (id, userId, filename, mimeType, kind, sizeBytes, data, createdAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, req.user!.id, filename, mimeType, kind, buf.length, buf, now],
        );

        res.status(201).json({
          id,
          filename,
          mimeType,
          kind,
          sizeBytes: buf.length,
          url: `/api/chat/attachments/${id}`,
        });
      } catch (error) {
        console.error('Chat Attachment Upload Error:', error);
        res.status(500).json({ message: 'Failed to upload attachment.' });
      }
    },
  );

  app.get('/api/chat/attachments/:id', authMiddleware, async (req, res) => {
    try {
      const u = req.user!;
      const attId = String(req.params.id || '');
      if (!/^[a-zA-Z0-9-]{4,64}$/.test(attId)) return res.status(404).json({ message: 'Attachment not found.' });
      const [[row]]: any[] = await pool.query(
        'SELECT userId, filename, mimeType, kind, sizeBytes, data FROM chat_attachments WHERE id = ?',
        [attId],
      );
      if (!row || !row.data) return res.status(404).json({ message: 'Attachment not found.' });

      const isOwnerOrAdmin = u.isAdmin || String(row.userId) === u.id;
      if (!isOwnerOrAdmin) {
        const needle = `%/api/chat/attachments/${attId}%`;
        const uploaderId = String(row.userId);
        // Only treat an attachment as shared when the uploader themselves posted it into the thread or chat.
        const [[inInbox]]: any[] = await pool.query(
          `SELECT 1 AS ok FROM inbox_messages m
           JOIN inbox_participants p ON p.threadId = m.threadId AND p.userId = ?
           WHERE m.senderId = ? AND m.body LIKE ? LIMIT 1`,
          [u.id, uploaderId, needle],
        ).catch(() => [[null]]);
        if (!inInbox?.ok) {
          const [[inLive]]: any[] = await pool.query(
            'SELECT 1 AS ok FROM live_chat_messages WHERE userId = ? AND content LIKE ? LIMIT 1',
            [uploaderId, needle],
          ).catch(() => [[null]]);
          if (!inLive?.ok || !(await canViewMeetOrChat(u))) {
            return res.status(403).json({ message: 'You do not have access to this attachment.' });
          }
        }
      }

      const data: Buffer = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
      const total = data.length;
      const forceDownload = req.query.download === '1' || row.kind === 'file';
      const safeName = String(row.filename || 'file').replace(/["\\]/g, '_');

      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', forceDownload ? 'application/octet-stream' : String(row.mimeType));
      res.setHeader('Content-Disposition', `${forceDownload ? 'attachment' : 'inline'}; filename="${safeName}"`);

      const range = req.headers.range;
      if (range && !forceDownload && total > 0) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (m && (m[1] || m[2])) {
          let start: number;
          let end: number;
          if (!m[1] && m[2]) {
            const suffix = parseInt(m[2], 10);
            start = Math.max(0, total - suffix);
            end = total - 1;
          } else {
            start = parseInt(m[1], 10);
            end = m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
          }
          if (start >= 0 && start <= end && start < total) {
            res.status(206);
            res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
            res.setHeader('Content-Length', String(end - start + 1));
            return res.end(data.subarray(start, end + 1));
          }
        }
      }

      res.setHeader('Content-Length', String(total));
      return res.end(data);
    } catch (error) {
      console.error('Chat Attachment Fetch Error:', error);
      res.status(500).json({ message: 'Failed to load attachment.' });
    }
  });
};
