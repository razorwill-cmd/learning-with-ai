
import 'dotenv/config';
import { fetchImage } from './services/media';
import { MaterialError, saveMaterial } from './services/materials';
import * as projects from './services/projectService';
import * as certs from './services/certificates';
import * as transcripts from './services/transcripts';
import { getStreak, localDay, recordActivity, tzOf } from './services/activity';
import { reminderKey, reminderSettings, sendTest, startReminders, subscribe, unsubscribe } from './services/reminders';
import express from 'express';
import * as mysql from './services/mysqlService';
import { connectToDatabase, pool } from './services/database';
import { dismissJob, drainJobs, getJob, listJobs, prepareAfterFinishing, prepareAhead, recoverJobs, startJob } from './services/jobs';
import * as review from './services/reviewService';
import * as plans from './services/planService';
import { runMigrations } from './services/migrations';
import { announceSetup, claimSetup } from './services/setup';
import { SAMPLE_COURSE, SAMPLE_TOPIC } from './services/sampleCourse';
import { claimInvite, clearSignupMode, createInvite, deleteInvite, isInviteOnly, listInvites, setSignupMode, signupStatus } from './services/invites';
import { TASKS, streamChat, toAiError, runAs, assertBudget, aiStatus, loadApiKey, removeApiKey, saveApiKey, teachBack, explainQuestion } from './services/aiService';
import { forgetTopicFailures, newTopic, storedTopic } from './services/dailyTopic';
import * as highlights from './services/highlights';
import * as help from './services/helpdesk';
import * as tts from './services/tts';
import * as passwordResets from './services/passwordResets';
import * as flashcards from './services/flashcards';
import { AppUser, UserAvatar } from './types';
import jwt from 'jsonwebtoken';

declare global {
  namespace Express {
    interface Request {
      user?: AppUser;
    }
  }
}

const app = express();
const port = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || '';
if (JWT_SECRET.length < 32) {
  console.error('JWT_SECRET must be set to at least 32 characters.');
  process.exit(1);
}

// Express 4 does not catch rejected promises, so one failed query could crash the server.
for (const method of ['get', 'post', 'put', 'delete'] as const) {
  const original = (app as any)[method].bind(app);
  (app as any)[method] = (path: string, ...handlers: any[]) =>
    handlers.length === 0 ? original(path) : original(path, ...handlers.map(h =>
      (req: express.Request, res: express.Response, next: express.NextFunction) =>
        Promise.resolve().then(() => h(req, res, next)).catch(next)));
}

// --- Middleware ---
app.set('trust proxy', 1); // nginx is the only client
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

const authMiddleware = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    let decoded: { id: string; tv?: number };
    try {
      decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as unknown as { id: string; tv?: number };
    } catch {
      return res.status(401).json({ message: 'Token is invalid or expired' });
    }
    const user = await mysql.getUserById(decoded.id);
    if (user && (decoded.tv ?? 0) === (user.tokenVersion ?? 0)) {
      const { tokenVersion: _tv, ...cleanUser } = user; void _tv;
      req.user = cleanUser;
      return next();
    }
  }
  return res.status(401).json({ message: 'Authorization token required' });
};

const adminMiddleware = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.user?.isAdmin) {
        return next();
    }
    return res.status(403).json({ message: 'Forbidden: Admin access required' });
};

// --- Access guards ---
type Mw = (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<unknown> | unknown;
const selfOnly: Mw = (req, res, next) =>
    req.user!.id === req.params.userId ? next() : res.status(403).json({ message: 'You can only access your own data.' });

const planAccess = (ownerOnly: boolean): Mw => async (req, res, next) => {
    const plan = await plans.getPlanMeta(req.params.planId);
    const me = req.user!;
    const allowed = plan && (plan.ownerId === me.id || (!ownerOnly && plan.collaborators.includes(me.id)) || (ownerOnly && me.isAdmin));
    if (!plan || !allowed) return res.status(404).json({ message: 'Plan not found.' });
    return next();
};
const planMember = planAccess(false);
const planOwner = planAccess(true);

const noteOwner: Mw = async (req, res, next) =>
    (await mysql.getNoteOwner(req.params.noteId)) === req.user!.id ? next() : res.status(404).json({ message: 'Note not found.' });

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
// Words in any language (Chinese and Japanese don't put spaces between them).
const words = new Intl.Segmenter(undefined, { granularity: 'word' });
const wordCount = (t: string) => [...words.segment(t)].filter(s => s.isWordLike).length;

// Simple in-memory limiter for logins and sign-ups.
const attempts = new Map<string, { n: number; until: number }>();
const MAX_ATTEMPTS = 10_000;
let lastPrune = 0;
const limited = (key: string, max: number, ms: number): boolean => {
    const now = Date.now();
    if (now - lastPrune > 60_000) {
        lastPrune = now;
        for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
    }
    const a = attempts.get(key);
    if (!a || a.until < now) {
        if (attempts.size >= MAX_ATTEMPTS) {
            const oldest = attempts.keys().next().value;
            if (oldest !== undefined) attempts.delete(oldest);
        }
        attempts.set(key, { n: 1, until: now + ms });
        return false;
    }
    a.n += 1;
    return a.n > max;
};
const MIN15 = 15 * 60 * 1000;

// --- API Routes ---
app.get('/api', (req: express.Request, res: express.Response) => {
  res.json({ message: 'Hello from the Learning AI Backend!' });
});

// --- Auth Routes ---
app.post('/api/auth/register', async (req: express.Request, res: express.Response) => {
  try {
    if (limited(`reg:${req.ip}`, 10, MIN15)) return res.status(429).json({ message: 'Too many sign-ups. Please try again later.' });
    const name = text(req.body.name, 100);
    const email = text(req.body.email, 200).toLowerCase();
    const password = req.body.password;
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ message: 'A name, a valid email, and a password of 8 to 72 characters are required.' });
    }
    // The setup code (new site, no admin yet) makes this account the admin and stands in for an invite.
    let setup: Awaited<ReturnType<typeof claimSetup>>;
    let invite: Awaited<ReturnType<typeof claimInvite>>;
    try {
      setup = await claimSetup(req.body.setupCode);
      try { invite = setup ? { release: async () => undefined, finish: async () => undefined } : await claimInvite(req.body.invite); }
      catch (e) { setup?.release(); throw e; }
    } catch (e: any) {
      if (!e?.status) throw e; // not a refusal: the outer handler answers 500 with a plain message
      return res.status(e.status).json({ message: e.message });
    }
    let result;
    try { result = await mysql.createUserWithEmailAndPassword(name, email, password, Boolean(setup)); }
    catch (e) { setup?.release(); await invite.release(); throw e; }
    setup?.finish();
    await invite.finish(result.user.id);
    // Every new account starts with the sample course (SAMPLE_COURSE=off in .env skips it). It never fails a sign-up.
    if ((process.env.SAMPLE_COURSE || 'on') !== 'off') await plans.addSampleCourse(result.user.id).catch(e => console.error('Adding the sample course failed:', e));
    res.status(201).json(result);
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ message: 'Email is already in use.' });
    }
    console.error('Registration Error:', error);
    res.status(500).json({ message: 'An error occurred during registration.' });
  }
});

// Whether sign-up needs an invite, and whether a given invite link can be used.
app.get('/api/auth/signup', async (req: express.Request, res: express.Response) => {
  if (limited(`signup:${req.ip}`, 60, MIN15)) return res.status(429).json({ message: 'Too many requests. Please try again later.' });
  res.json(await signupStatus(req.query.invite));
});

app.post('/api/auth/login', async (req: express.Request, res: express.Response) => {
  try {
    const email = text(req.body.email, 200).toLowerCase();
    const password = req.body.password;
    if (!email || typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }
    if (limited(`login-ip:${req.ip}`, 60, MIN15) || limited(`login:${req.ip}:${email}`, 10, MIN15)) return res.status(429).json({ message: 'Too many attempts. Please wait 15 minutes and try again.' });
    const result = await mysql.signInWithEmailAndPassword(email, password);
    res.json(result);
  } catch (error: any) {
    if (error.message.includes('Invalid credentials')) {
        return res.status(401).json({ message: 'Invalid credentials.' });
    }
    console.error('Login Error:', error);
    res.status(500).json({ message: 'An internal server error occurred.' });
  }
});

app.get('/api/auth/me', authMiddleware, (req: express.Request, res: express.Response) => {
    res.json(req.user);
});

app.post('/api/auth/logout', async (req: express.Request, res: express.Response) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
            const decoded = jwt.verify(authHeader.split(' ')[1], JWT_SECRET, { algorithms: ['HS256'] }) as unknown as { id: string };
            if (decoded?.id) await mysql.revokeUserSessions(decoded.id);
        } catch { /* already invalid */ }
    }
    res.status(204).send();
});

app.get('/api/auth/reset/:code', async (req: express.Request, res: express.Response) => {
    if (limited(`reset-get:${req.ip}`, 30, MIN15)) return res.status(429).json({ message: 'Too many requests. Please wait a few minutes.' });
    res.json(await passwordResets.lookupReset(req.params.code));
});
app.post('/api/auth/reset/:code', async (req: express.Request, res: express.Response) => {
    if (limited(`reset-post:${req.ip}`, 10, MIN15)) return res.status(429).json({ message: 'Too many attempts. Please wait 15 minutes and try again.' });
    try {
        await passwordResets.consumeReset(req.params.code, req.body?.password);
        res.status(204).send();
    } catch (error: any) {
        if (error?.status) return res.status(error.status).json({ message: error.message });
        console.error('Password Reset Error:', error);
        res.status(500).json({ message: 'Could not reset password.' });
    }
});

// --- User Routes ---
// The sample course's outline, for its Help page (the content lives only in sampleCourse.ts).
app.get('/api/sample', authMiddleware, (req: express.Request, res: express.Response) => {
  res.json({ title: SAMPLE_COURSE.title, modules: SAMPLE_COURSE.modules.map(m => ({ title: m.title, lessons: m.lessons.map(l => l.title) })) });
});
// The sample course for an account that doesn't have it yet (Help > Sample course).
app.post('/api/users/:userId/sample', authMiddleware, selfOnly, async (req: express.Request, res: express.Response) => {
  const planId = await plans.addSampleCourse(req.user!.id);
  if (!planId) return res.status(409).json({ message: 'You already have the sample course.' });
  res.status(201).json({ planId });
});
app.put('/api/users/:userId', authMiddleware, selfOnly, async (req: express.Request, res: express.Response) => {
    try {
        const updatedUser = await mysql.updateUser(req.params.userId, req.body);
        res.json(updatedUser);
    } catch (error: any) {
        if (error?.status) return res.status(error.status).json({ message: error.message });
        console.error('Update User Error:', error);
        res.status(500).json({ message: 'Failed to update user.' });
    }
});

// --- Plan Routes ---
app.get('/api/users/:userId/plans', authMiddleware, selfOnly, async (req: express.Request, res: express.Response) => res.json(await plans.getPlansForUser(req.params.userId)));
app.delete('/api/users/:userId/plans', authMiddleware, selfOnly, async (req: express.Request, res: express.Response) => { await plans.deleteAllPlansForUser(req.params.userId); res.status(204).send(); });

app.get('/api/plans/:planId', authMiddleware, planMember, async (req: express.Request, res: express.Response) => res.json(await plans.getPlan(req.params.planId, req.user!.id)));
app.get('/api/plans/:planId/export', authMiddleware, planMember, async (req: express.Request, res: express.Response) => res.json(await plans.exportSingleCourse(req.params.planId, req.user!.id)));
app.post('/api/plans/import', authMiddleware, async (req: express.Request, res: express.Response) => {
    try { res.status(201).json(await plans.importSingleCourse(req.user!.id, req.body)); } catch (e: any) {
        if (e?.status) return res.status(e.status).json({ message: e.message });
        throw e;
    }
});
app.delete('/api/plans/:planId', authMiddleware, planOwner, async (req: express.Request, res: express.Response) => { await plans.deletePlan(req.params.planId); res.status(204).send(); });

app.put('/api/plans/:planId/settings', authMiddleware, planMember, async (req: express.Request, res: express.Response) => {
    if ((await plans.getPlanMeta(req.params.planId))!.ownerId !== req.user!.id) return res.status(403).json({ message: 'Only the owner can change this.' });
    const settings: { useSources?: boolean; autoWrite?: boolean } = {};
    for (const name of ['useSources', 'autoWrite'] as const) if (typeof req.body[name] === 'boolean') settings[name] = req.body[name];
    if (!Object.keys(settings).length) return res.status(400).json({ message: 'Invalid setting.' });
    await plans.setPlanSettings(req.params.planId, settings);
    return res.status(204).send();
});

// --- Invitation Routes ---
// People to invite: by name as you type, or by a full email; each person's privacy choices apply.
app.get('/api/plans/:planId/people', authMiddleware, planOwner, async (req: express.Request, res: express.Response) => {
    if (limited(`people:${req.user!.id}`, 60, MIN15)) return res.status(429).json({ message: 'That’s a lot of searches. Wait a few minutes, then try again.' });
    res.json(await mysql.searchPeople(req.params.planId, req.user!.id, text(req.query.q, 200)));
});

// An invite to someone picked in the search (userId) or to a typed email. The answer is the same neutral wording
// whatever happened, so nobody's account or settings are revealed.
app.post('/api/plans/:planId/invitations', authMiddleware, planOwner, async (req: express.Request, res: express.Response) => {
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

app.get('/api/invitations', authMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        const invitations = await mysql.getInvitationsForUser(req.user!.email);
        res.json(invitations);
    } catch (error: any) {
        console.error('Get Invitations Error:', error);
        res.status(500).json({ message: 'Failed to retrieve invitations.' });
    }
});

app.put('/api/invitations/:invitationId', authMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        const { status } = req.body; // 'accepted' or 'declined'
        if (status !== 'accepted' && status !== 'declined') return res.status(400).json({ message: 'Invalid response.' });
        const { invitationId } = req.params;
        const inviteeId = req.user!.id;
        await mysql.respondToInvitation(invitationId, inviteeId, status);
        res.status(204).send();
    } catch (error: any) {
        if (error?.status) return res.status(error.status).json({ message: error.message });
        console.error('Respond to Invitation Error:', error);
        res.status(500).json({ message: 'Failed to respond to invitation.' });
    }
});


// --- Lesson/Module/Quiz Routes ---
const moduleOk: Mw = async (req, res, next) => (await plans.moduleInPlan(req.params.moduleId, req.params.planId)) ? next() : res.status(404).json({ message: 'Module not found.' });
const lessonOk: Mw = async (req, res, next) => (await plans.lessonInPlan(req.params.lessonId, req.params.planId)) ? next() : res.status(404).json({ message: 'Lesson not found.' });
// Counts today toward the learner's streak (see activity.ts). Never blocks the request.
const learned: Mw = (req, res, next) => { recordActivity(req.user!.id, tzOf(req.get('x-timezone-offset'))).catch(e => console.error('[streak]', e.message)); next(); };
const saved = (work: (req: express.Request) => Promise<unknown>) => async (req: express.Request, res: express.Response) => { await work(req); res.status(204).send(); };

app.post('/api/plans/:planId/modules/:moduleId/quiz/result', authMiddleware, planMember, moduleOk, learned, async (req: express.Request, res: express.Response) => res.json(await plans.gradeQuiz(req.user!.id, req.params.moduleId, req.body.answers)));
app.post('/api/plans/:planId/lessons/:lessonId/restore', authMiddleware, planMember, lessonOk, async (req: express.Request, res: express.Response) => {
    if ((await plans.getPlanMeta(req.params.planId))!.ownerId !== req.user!.id) return res.status(403).json({ message: 'Only the owner can change this.' });
    await plans.restoreContent(req.params.lessonId);
    return res.status(204).send();
});
app.post('/api/plans/:planId/lessons/:lessonId/complete', authMiddleware, planMember, lessonOk, learned, saved(async req => {
    await plans.completeLesson(req.user!.id, req.params.lessonId);
    await prepareAfterFinishing(req.user!.id, req.params.planId, req.params.lessonId);
}));

// --- Review Routes ---
app.get('/api/review', authMiddleware, async (req: express.Request, res: express.Response) => res.json(await review.getReview(req.user!.id, Number(req.query.tz), req.query.weak === '1')));

// --- Listen: Kokoro voices (the optional speech service) ---
app.get('/api/tts/voices', authMiddleware, async (req: express.Request, res: express.Response) => res.json({ voices: await tts.voices() }));
// A part of a lesson read aloud (the Listen bar sends a sentence or two). Any text a signed-in person sends, within
// limits: 500 characters, 4 at once, 300 a quarter hour; the speech service makes one at a time for everyone.
const speaking = new Map<string, number>();
app.post('/api/tts', authMiddleware, async (req: express.Request, res: express.Response) => {
    const id = req.user!.id;
    if (limited(`tts:${id}`, 300, MIN15)) return res.status(429).json({ message: 'That’s a lot of reading aloud. Wait a few minutes, then try again.' });
    const words = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!words || words.length > 500) return res.status(400).json({ message: 'Send 1 to 500 characters.' });
    const list = await tts.voices();
    if (!list.length) return res.status(503).json({ message: 'Kokoro voices aren’t set up on this site.' });
    if (!list.some(v => v.id === req.body?.voice)) return res.status(400).json({ message: 'Choose one of the voices.' });
    if ((speaking.get(id) || 0) >= 4) return res.status(429).json({ message: 'Already reading four parts for you. Wait for those first.' });
    speaking.set(id, (speaking.get(id) || 0) + 1);
    const stop = new AbortController();
    res.on('close', () => { if (!res.writableFinished) stop.abort(); }); // the listener moved on: don't make it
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

// --- Topic of the day, picked for each person ---
app.get('/api/topic-of-the-day', authMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        // The person's own day. Once made, today's topic is shown again at no cost, so the AI limit doesn't apply.
        const day = localDay(tzOf(req.get('x-timezone-offset')));
        const kept = await storedTopic(req.user!.id, day);
        if (kept) return res.json(kept);
        try { await assertBudget(req.user!.id); }
        catch (e) { const old = await storedTopic(req.user!.id, day, true); if (old) return res.json(old); throw e; } // past the limit: an older fallback beats nothing
        const [rows]: any[] = await pool.query('SELECT title FROM learning_plans WHERE ownerId = ? OR JSON_CONTAINS(collaborators, CAST(? AS JSON)) LIMIT 12', [req.user!.id, JSON.stringify(req.user!.id)]);
        res.json(await runAs(req.user!.id, () => newTopic(req.user!.id, day, rows.map((r: any) => String(r.title)))));
    } catch (error) {
        const e = toAiError(error);
        res.status(e.status).json({ message: e.message });
    }
});

// --- Help desk: a report is a conversation with the admins ---
const found = (res: express.Response, v: unknown) => (v ? res.json(v) : res.status(404).json({ message: 'That report isn’t here.' }));
app.get('/api/help', authMiddleware, async (req: express.Request, res: express.Response) => res.json(await help.myReports(req.user!.id)));
app.get('/api/help/unread', authMiddleware, async (req: express.Request, res: express.Response) => res.json({ count: await help.myUnread(req.user!.id) }));
app.post('/api/help', authMiddleware, async (req: express.Request, res: express.Response) => res.status(201).json(await help.createReport(req.user!.id, req.body)));
app.get('/api/help/:id', authMiddleware, async (req: express.Request, res: express.Response) => found(res, await help.myReport(req.user!.id, req.params.id)));
app.post('/api/help/:id/messages', authMiddleware, async (req: express.Request, res: express.Response) => found(res, await help.addToMyReport(req.user!.id, req.params.id, req.body)));
app.get('/api/admin/help', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => res.json(await help.allReports()));
app.get('/api/admin/help/:id', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => found(res, await help.anyReport(req.params.id)));
app.post('/api/admin/help/:id/messages', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => found(res, await help.replyToReport(req.user!.id, req.params.id, req.body)));
app.put('/api/admin/help/:id', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => found(res, await help.setReportStatus(req.params.id, req.body?.status)));

// --- Weak spots: questions missed and not yet answered right twice in a row ---
app.get('/api/weak-spots', authMiddleware, async (req: express.Request, res: express.Response) => res.json({ items: await review.weakSpotList(req.user!.id) }));
app.post('/api/weak-spots/:moduleId/:position/explain', authMiddleware, async (req: express.Request, res: express.Response) => {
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

// --- Teach it back: the learner's explanation, checked against the lesson ---
app.post('/api/plans/:planId/lessons/:lessonId/teach-back', authMiddleware, planMember, lessonOk, async (req: express.Request, res: express.Response) => {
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

// --- Highlights: private to their owner ---
app.get('/api/highlights', authMiddleware, async (req: express.Request, res: express.Response) => res.json(await highlights.listHighlights(req.user!.id)));
app.get('/api/plans/:planId/lessons/:lessonId/highlights', authMiddleware, planMember, lessonOk, async (req: express.Request, res: express.Response) => res.json(await highlights.lessonHighlights(req.user!.id, req.params.lessonId)));
app.post('/api/plans/:planId/lessons/:lessonId/highlights', authMiddleware, planMember, lessonOk, async (req: express.Request, res: express.Response) =>
    res.status(201).json(await highlights.addHighlight(req.user!.id, req.params.planId, req.params.lessonId, req.body)));
app.put('/api/highlights/:id', authMiddleware, async (req: express.Request, res: express.Response) => {
    const h = await highlights.setHighlightNote(req.user!.id, req.params.id, req.body?.note);
    return h ? res.json(h) : res.status(404).json({ message: 'Highlight not found.' });
});
app.delete('/api/highlights/:id', authMiddleware, async (req: express.Request, res: express.Response) =>
    (await highlights.removeHighlight(req.user!.id, req.params.id)) ? res.status(204).end() : res.status(404).json({ message: 'Highlight not found.' }));
app.post('/api/review/:moduleId/:position', authMiddleware, learned, async (req: express.Request, res: express.Response) => {
    const position = Number(req.params.position);
    const result = Number.isInteger(position) && position >= 0 ? await review.answerCard(req.user!.id, req.params.moduleId, position, req.body.answer) : null;
    return result ? res.json(result) : res.status(404).json({ message: 'That question is no longer available.' });
});

// --- Note Routes ---
app.get('/api/users/:userId/notes', authMiddleware, selfOnly, async (req: express.Request, res: express.Response) => res.json(await mysql.getNotesForUser(req.params.userId)));
app.post('/api/users/:userId/notes', authMiddleware, selfOnly, async (req: express.Request, res: express.Response) => res.status(201).json(await mysql.addNoteForUser(req.params.userId, req.body)));
app.put('/api/notes/:noteId', authMiddleware, noteOwner, async (req: express.Request, res: express.Response) => { await mysql.updateNote(req.params.noteId, req.body); res.status(204).send(); });
app.delete('/api/notes/:noteId', authMiddleware, noteOwner, async (req: express.Request, res: express.Response) => { await mysql.deleteNote(req.params.noteId); res.status(204).send(); });

// --- Forum Routes (Publicly readable, actions require auth) ---
// Lesson pictures, fetched from Wikipedia (media.ts allows nothing else).
// Plain <img> tags send no sign-in token, so this needs none.
let mediaInFlight = 0;
app.get('/api/media', async (req: express.Request, res: express.Response) => {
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
app.get('/api/forum/posts', async (req: express.Request, res: express.Response) => res.json(await mysql.getForumPosts()));
app.get('/api/forum/posts/:postId', async (req: express.Request, res: express.Response) => res.json(await mysql.getForumPost(req.params.postId)));
app.get('/api/forum/posts/:postId/comments', async (req: express.Request, res: express.Response) => res.json(await mysql.getCommentsForPost(req.params.postId)));
app.post('/api/forum/posts', authMiddleware, async (req: express.Request, res: express.Response) => {
    const title = text(req.body.title, 200), content = text(req.body.content, 20000);
    if (!title || !content) return res.status(400).json({ message: 'A title and some text are required.' });
    const u = req.user!;
    return res.status(201).json(await mysql.addForumPost({ title, content, userId: u.id, userName: u.name, userAvatar: u.avatar }));
});
app.post('/api/forum/posts/:postId/comments', authMiddleware, async (req: express.Request, res: express.Response) => {
    const content = text(req.body.content, 10000);
    const sharedPlanTitle = text(req.body.sharedPlanTitle, 300) || undefined;
    if (!content && !sharedPlanTitle) return res.status(400).json({ message: 'A comment cannot be empty.' });
    if (!(await mysql.getForumPost(req.params.postId))) return res.status(404).json({ message: 'Post not found.' });
    const u = req.user!;
    return res.status(201).json(await mysql.addCommentToPost({
        postId: req.params.postId, content, userId: u.id, userName: u.name, userAvatar: u.avatar, sharedPlanTitle,
        sharedPlanDescription: text(req.body.sharedPlanDescription, 2000) || undefined,
        // The sample course's topic is only a marker; a shared copy is built from its title instead.
        sharedPlanTopic: (text(req.body.sharedPlanTopic, 300) === SAMPLE_TOPIC ? sharedPlanTitle || SAMPLE_COURSE.title : text(req.body.sharedPlanTopic, 300)) || undefined,
    }));
});
app.post('/api/vote/:collectionName/:docId', authMiddleware, async (req: express.Request, res: express.Response) => {
    if (!['forumPosts', 'forumComments'].includes(req.params.collectionName) || !['up', 'down'].includes(req.body.voteType)) return res.status(400).json({ message: 'Invalid vote.' });
    await mysql.handleVote(req.params.collectionName as 'forumPosts' | 'forumComments', req.params.docId, req.user!.id, req.body.voteType);
    res.status(204).send();
});
app.get('/api/forum/plan-of-the-week', async (req: express.Request, res: express.Response) => {
    try {
        const plan = await mysql.getPlanOfTheWeek();
        res.json(plan);
    } catch (error) {
        console.error('Get Plan of Week Error:', error);
        res.status(500).json({ message: 'Failed to fetch plan of the week.' });
    }
});

// --- Live Chat Routes ---
app.get('/api/chat/live', authMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        const since = req.query.since ? Number(req.query.since) : 0;
        const messages = await mysql.getLiveChatMessages(since);
        res.json(messages);
    } catch (error) {
        console.error('Get Live Chat Error:', error);
        res.status(500).json({ message: 'Failed to fetch live chat messages.' });
    }
});

app.post('/api/chat/live', authMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        const { content } = req.body;
        const { id: userId, name: userName, avatar: userAvatar } = req.user!;
        if (!content || typeof content !== 'string' || content.trim().length === 0) {
            return res.status(400).json({ message: 'Message content cannot be empty.' });
        }
        const newMessage = await mysql.addLiveChatMessage(userId, userName, userAvatar as UserAvatar, content.trim().slice(0, 4000));
        res.status(201).json(newMessage);
    } catch (error) {
        console.error('Send Live Chat Error:', error);
        res.status(500).json({ message: 'Failed to send message.' });
    }
});


// --- Flashcards ---
app.get('/api/flashcards', authMiddleware, async (req: express.Request, res: express.Response) => res.json(await flashcards.listFlashcards(req.user!.id)));
app.post('/api/flashcards', authMiddleware, async (req: express.Request, res: express.Response) => {
  try { res.status(201).json(await flashcards.addFlashcard(req.user!.id, req.body)); } catch (e: any) {
    if (e?.status) return res.status(e.status).json({ message: e.message });
    throw e;
  }
});
app.post('/api/flashcards/:id/review', authMiddleware, async (req: express.Request, res: express.Response) => {
  const card = await flashcards.reviewFlashcard(req.user!.id, req.params.id, Boolean(req.body?.knew));
  if (!card) return res.status(404).json({ message: 'Flashcard not found.' });
  await recordActivity(req.user!.id, tzOf(req.get('x-timezone-offset'))).catch(() => undefined);
  return res.json(card);
});
app.delete('/api/flashcards/:id', authMiddleware, async (req: express.Request, res: express.Response) =>
  (await flashcards.removeFlashcard(req.user!.id, req.params.id)) ? res.status(204).send() : res.status(404).json({ message: 'Flashcard not found.' }));

// --- Data I/O Routes ---
app.get('/api/users/:userId/export', authMiddleware, selfOnly, async (req: express.Request, res: express.Response) => res.json(await plans.exportUserData(req.params.userId)));
app.post('/api/users/:userId/import', authMiddleware, selfOnly, async (req: express.Request, res: express.Response) => res.json(await plans.importUserData(req.params.userId, req.body)));

// --- Admin Routes ---
app.get('/api/admin/ai', authMiddleware, adminMiddleware, (req: express.Request, res: express.Response) => res.json(aiStatus()));
app.get('/api/admin/ai/usage', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => res.json(await mysql.getAiUsageReport()));
app.post('/api/admin/users/:userId/reset-link', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => {
  try { res.status(201).json(await passwordResets.createResetLink(req.user!.id, req.params.userId)); } catch (error: any) {
    if (error?.status) return res.status(error.status).json({ message: error.message });
    throw error;
  }
});
app.put('/api/admin/ai/key', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => {
  try {
    await saveApiKey(String(req.body?.key ?? '').slice(0, 400));
    forgetTopicFailures(); // a topic that failed for want of a key can be made now
    res.json(aiStatus());
  } catch (error) {
    const e = toAiError(error);
    res.status(e.status).json({ message: e.message });
  }
});
app.delete('/api/admin/ai/key', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => { await removeApiKey(); forgetTopicFailures(); res.json(aiStatus()); });
app.get('/api/admin/invites', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => res.json({ inviteOnly: await isInviteOnly(), invites: await listInvites() }));
// Who may sign up: 'invite' (invite links only) or 'open' (anyone). Overrides SIGNUP in .env from now on.
app.put('/api/admin/signup', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => {
  const next = req.body?.mode;
  if (next !== 'invite' && next !== 'open') return res.status(400).json({ message: "The mode must be 'invite' or 'open'." });
  await setSignupMode(next);
  res.json({ inviteOnly: next === 'invite' });
});
app.post('/api/admin/invites', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => res.status(201).json(await createInvite(req.user!.id, req.body)));
app.delete('/api/admin/invites/:code', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => { await deleteInvite(req.params.code); res.status(204).send(); });
app.get('/api/admin/users', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => res.json(await mysql.getAllUsers()));
app.get('/api/admin/plans', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => res.json(await plans.getAllPlans()));
app.delete('/api/admin/users/:userIdToDelete', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => { await mysql.deleteUserAndData(req.params.userIdToDelete); res.status(204).send(); });
app.delete('/api/admin/posts/:postId', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => { await mysql.deletePostAndComments(req.params.postId); res.status(204).send(); });
app.delete('/api/admin/database', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => { await mysql.clearEntireDatabase(); await clearSignupMode(); await mysql.seedStaticPosts(); res.status(204).send(); });
app.post('/api/admin/plan-of-the-week', authMiddleware, adminMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        const { commentId } = req.body;
        if (!commentId) {
            return res.status(400).json({ message: 'commentId is required.' });
        }
        await mysql.setPlanOfTheWeek(commentId);
        res.status(204).send();
    } catch (error) {
        console.error('Set Plan of Week Error:', error);
        res.status(500).json({ message: 'Failed to set plan of the week.' });
    }
});


// --- AI jobs: course writing, done and saved by the server ---
app.post('/api/jobs', authMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        res.status(202).json(await startJob(req.user!.id, req.body));
    } catch (error) {
        const e = toAiError(error);
        res.status(e.status).json({ message: e.message });
    }
});
// Opening a lesson or a quiz prepares what comes after it.
app.post('/api/plans/:planId/ahead', authMiddleware, planMember, async (req: express.Request, res: express.Response) => res.json(await prepareAhead(req.user!.id, req.params.planId, text(req.body.lessonId, 100), text(req.body.moduleId, 100))));
// A learner's own material for a new course: turned into text now, attached when the course is made.
app.post('/api/materials', authMiddleware, async (req: express.Request, res: express.Response) => {
  if (limited(`mat:${req.user!.id}`, 30, MIN15)) return res.status(429).json({ message: 'Too many uploads. Please wait a few minutes and try again.' });
  try {
    res.json(await saveMaterial(req.user!.id, req.body));
  } catch (error: any) {
    if (error instanceof MaterialError) return res.status(error.status).json({ message: error.message });
    throw error;
  }
});
// Module projects. Writing the brief and giving feedback use AI, so they count toward the daily limit.
const projectRoute = (fn: (req: express.Request) => Promise<any>) => async (req: express.Request, res: express.Response) => {
  try { res.json(await fn(req)); } catch (error: any) {
    if (error?.status === 400) return res.status(400).json({ message: error.message });
    const e = toAiError(error); res.status(e.status).json({ message: e.message });
  }
};
app.get('/api/plans/:planId/modules/:moduleId/project', authMiddleware, planMember, moduleOk, projectRoute(req => projects.getProject(req.user!.id, req.params.planId, req.params.moduleId)));
app.post('/api/plans/:planId/modules/:moduleId/project', authMiddleware, planMember, moduleOk, projectRoute(async req => { await assertBudget(req.user!.id); return runAs(req.user!.id, () => projects.makeProject(req.user!.id, req.params.planId, req.params.moduleId)); }));
app.post('/api/plans/:planId/modules/:moduleId/project/submissions', authMiddleware, planMember, moduleOk, learned, projectRoute(async req => { await assertBudget(req.user!.id); return runAs(req.user!.id, () => projects.submitProject(req.user!.id, req.params.planId, req.params.moduleId, req.body?.work)); }));
// Certificates: issue, read and remove your own; anyone can check one by its code.
app.get('/api/plans/:planId/certificate', authMiddleware, planMember, async (req: express.Request, res: express.Response) => res.json(await certs.getMyCertificate(req.user!.id, req.params.planId)));
app.post('/api/plans/:planId/certificate', authMiddleware, planMember, async (req: express.Request, res: express.Response) => {
  try { res.json(await certs.issueCertificate(req.user!.id, req.params.planId)); } catch (error: any) {
    if (error?.status) return res.status(error.status).json({ message: error.message });
    throw error;
  }
});
app.delete('/api/plans/:planId/certificate', authMiddleware, planMember, async (req: express.Request, res: express.Response) => { await certs.removeCertificate(req.user!.id, req.params.planId); res.status(204).send(); });
app.get('/api/certificates/:code', async (req: express.Request, res: express.Response) => {
  const cert = await certs.lookupCertificate(req.params.code);
  return cert ? res.json(cert) : res.status(404).json({ message: 'No certificate has this code. It may have been removed.' });
});
// Transcripts: issue, list and withdraw your own; anyone can check one by its code.
const DAY = 24 * 60 * 60 * 1000;
const sendError = (res: express.Response, error: any) => { if (error?.status) return res.status(error.status).json({ message: error.message }); throw error; };
app.get('/api/transcripts/courses', authMiddleware, async (req: express.Request, res: express.Response) => res.json(await transcripts.eligibleCourses(req.user!.id)));
app.get('/api/transcripts', authMiddleware, async (req: express.Request, res: express.Response) => res.json(await transcripts.listTranscripts(req.user!.id)));
app.post('/api/transcripts', authMiddleware, async (req: express.Request, res: express.Response) => {
  const ids = req.body?.planIds;
  if (!Array.isArray(ids) || ids.length > 200 || !ids.every(x => typeof x === 'string' && x.length <= 255)) return res.status(400).json({ message: 'Choose at least one course.' });
  if (limited(`transcript:${req.user!.id}`, 20, DAY)) return res.status(429).json({ message: 'You have issued many transcripts today. Please try again tomorrow.' });
  try { res.status(201).json(await transcripts.issueTranscript(req.user!.id, ids)); } catch (error: any) { sendError(res, error); }
});
app.delete('/api/transcripts/:code', authMiddleware, async (req: express.Request, res: express.Response) =>
  (await transcripts.withdrawTranscript(req.user!.id, req.params.code)) ? res.status(204).send() : res.status(404).json({ message: 'Transcript not found.' }));
app.get('/api/transcripts/:code', async (req: express.Request, res: express.Response) => {
  const t = await transcripts.lookupTranscript(req.params.code);
  return t ? res.json(t) : res.status(404).json({ message: 'No transcript has this code. It may have been withdrawn by its owner.' });
});
// Streaks and daily reminders.
app.get('/api/streak', authMiddleware, async (req: express.Request, res: express.Response) => res.json(await getStreak(req.user!.id, tzOf(req.get('x-timezone-offset')))));
app.get('/api/reminders/key', authMiddleware, (req: express.Request, res: express.Response) => res.json({ key: reminderKey() }));
app.post('/api/reminders/status', authMiddleware, async (req: express.Request, res: express.Response) => res.json(await reminderSettings(req.user!.id, req.body?.endpoint)));
app.put('/api/reminders', authMiddleware, async (req: express.Request, res: express.Response) => {
  try { await subscribe(req.user!.id, req.body); res.status(204).send(); } catch (e: any) { res.status(e?.status || 500).json({ message: e?.status ? e.message : 'Failed to save reminder settings.' }); }
});
app.post('/api/reminders/off', authMiddleware, async (req: express.Request, res: express.Response) => { await unsubscribe(req.user!.id, req.body?.endpoint); res.status(204).send(); });
app.post('/api/reminders/test', authMiddleware, async (req: express.Request, res: express.Response) => {
  try { await sendTest(req.user!.id, req.body?.endpoint); res.status(204).send(); } catch (e: any) { res.status(e?.status || 502).json({ message: e?.status ? e.message : 'The test reminder could not be sent.' }); }
});
app.get('/api/jobs', authMiddleware, async (req: express.Request, res: express.Response) => res.json(await listJobs(req.user!.id)));
app.get('/api/jobs/:id', authMiddleware, async (req: express.Request, res: express.Response) => {
    const job = await getJob(req.params.id, req.user!.id);
    return job ? res.json(job) : res.status(404).json({ message: 'Not found.' });
});
app.delete('/api/jobs/:id', authMiddleware, async (req: express.Request, res: express.Response) => { await dismissJob(req.params.id, req.user!.id); res.status(204).send(); });

// --- AI Routes (login required; the API key never leaves the server) ---
app.post('/api/ai/chat', authMiddleware, async (req: express.Request, res: express.Response) => {
    try {
        await assertBudget(req.user!.id);
        const planId = text(req.body.planId, 100), lessonId = text(req.body.lessonId, 100);
        const meta = planId ? await plans.getPlanMeta(planId) : null;
        const allowed = meta && (meta.ownerId === req.user!.id || meta.collaborators.includes(req.user!.id));
        const context = allowed ? await plans.getTutorContext(planId, lessonId || undefined) : null;
        const stream = runAs(req.user!.id, () => streamChat(context, req.body.messages));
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

app.post('/api/ai/:task', authMiddleware, async (req: express.Request, res: express.Response) => {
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


// --- Errors ---
app.use('/api', (req: express.Request, res: express.Response) => res.status(404).json({ message: 'Not found.' }));
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    if (err?.type === 'entity.too.large') return res.status(413).json({ message: 'That is too large to upload.' });
    if (err?.type === 'entity.parse.failed' || err instanceof URIError) return res.status(400).json({ message: 'Invalid request.' });
    if (err?.status === 400) return res.status(400).json({ message: err.message });
    console.error('Unhandled error:', err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
});

// --- Start the server ---
connectToDatabase().then(async () => {
    await runMigrations();
    await loadApiKey();
    await announceSetup(); // prints the setup code while the site has no admin
    await startReminders();
    await recoverJobs();
    await mysql.seedStaticPosts(); // Ensure static posts exist on startup
    const server = app.listen(port, () => {
        console.log(`Backend server is listening at http://localhost:${port}`);
    });
    // On restart, let requests in progress (AI answers can take a while) finish first.
    let stopping = false;
    const stop = () => {
        if (stopping) return;
        stopping = true;
        console.log('Stopping: waiting for requests in progress.');
        const closed = new Promise<void>(resolve => server.close(() => resolve()));
        Promise.all([closed, drainJobs()]).then(() => process.exit(0));
        server.closeIdleConnections();
        setInterval(() => server.closeIdleConnections(), 500);
        setTimeout(() => process.exit(0), 100_000);
    };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
}).catch(err => {
    console.error("Failed to connect to the database. Server is not running.", err);
    (process as any).exit(1);
});
