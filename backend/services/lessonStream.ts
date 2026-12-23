import express from 'express';
import {
  AiError,
  Research,
  assertBudget,
  findMedia,
  parseStreamedLessonMarkdown,
  research,
  reviewLesson,
  runAs,
  streamLessonContent,
  toAiError,
} from './aiService';
import { checkReferences } from './citations';
import { pool } from './database';
import { prepareAhead } from './jobs';
import { formatSseEvent, type LessonStreamEvent, type LessonStreamPhase } from './lessonStreamFormat';
import { planMaterial, relevant } from './materials';
import * as plans from './planService';
import { weakSpots } from './reviewService';
import { trackEventStream } from './userEvents';

export { formatSseEvent, type LessonStreamEvent, type LessonStreamPhase };

const writeSse = (res: express.Response, event: LessonStreamEvent): boolean => {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(formatSseEvent(event));
    return true;
  } catch {
    return false;
  }
};

const openSseHeaders = (res: express.Response) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
};

const isRetryableStatus = (status: number): boolean =>
  status === 0 || status === 408 || status === 429 || status >= 500;

interface ActiveSession {
  key: string;
  controller: AbortController;
  clients: Set<express.Response>;
  lastStatus: Extract<LessonStreamEvent, { type: 'status' }> | null;
  buffer: string;
  ended: boolean;
}

const activeSessions = new Map<string, ActiveSession>();

const attachClientToSession = (session: ActiveSession, res: express.Response): boolean => {
  if (res.destroyed || res.writableEnded) return false;
  if (!trackEventStream(res)) return false;
  openSseHeaders(res);

  if (session.lastStatus) writeSse(res, session.lastStatus);
  if (session.buffer) writeSse(res, { type: 'token', text: session.buffer });

  session.clients.add(res);

  const heartbeat = setInterval(() => {
    if (res.writableEnded || res.destroyed) return;
    try {
      res.write(': ping\n\n');
    } catch {
      cleanup();
    }
  }, 20_000);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(heartbeat);
    session.clients.delete(res);
    // Abort upstream generation immediately once all listening clients disconnect.
    if (!session.ended && session.clients.size === 0) {
      session.controller.abort();
    }
  };

  // For POST requests, `req` may emit 'close' as soon as the JSON body is read; listen on `res` instead.
  res.on('close', cleanup);
  res.on('error', cleanup);
  return true;
};

const broadcast = (session: ActiveSession, event: LessonStreamEvent) => {
  if (event.type === 'status') session.lastStatus = event;
  if (event.type === 'token') session.buffer += event.text;
  for (const client of [...session.clients]) {
    if (!writeSse(client, event)) session.clients.delete(client);
  }
  if (!session.ended && session.clients.size === 0) {
    session.controller.abort();
  }
};

const closeSession = (session: ActiveSession, finalEvent?: LessonStreamEvent) => {
  if (session.ended) return;
  session.ended = true;
  if (finalEvent) broadcast(session, finalEvent);
  for (const client of [...session.clients]) {
    if (!client.writableEnded) {
      try { client.end(); } catch { /* ignore */ }
    }
  }
  session.clients.clear();
  if (activeSessions.get(session.key) === session) {
    activeSessions.delete(session.key);
  }
};

const referencesAgainst = (
  own: { text: string } | null,
  given: { text: string } | undefined,
  parts: any[],
): { parts: any[]; checked: boolean } => {
  if (!own || !given || !own.text.startsWith('[Page ')) return { parts, checked: false };
  try {
    const r = checkReferences(parts, own.text, given.text);
    console.log(`[lesson-stream] page references: ${r.kept} kept, ${r.corrected} corrected, ${r.removed} removed`);
    return { parts: r.parts, checked: r.kept + r.corrected + r.removed > 0 };
  } catch (e: any) {
    console.error('[lesson-stream] page references not checked:', e?.name || 'error');
    return { parts, checked: false };
  }
};

const JOB_STEP_STATUS: { phase: LessonStreamPhase; message: string; progress: number }[] = [
  { phase: 'researching', message: 'Searching current web sources...', progress: 25 },
  { phase: 'writing', message: 'Writing lesson in the background...', progress: 60 },
  { phase: 'finalizing', message: 'Checking references and accuracy...', progress: 88 },
  { phase: 'finalizing', message: 'Saving lesson...', progress: 96 },
];

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new AiError(499, 'Request cancelled.'));
    const onAbort = () => { clearTimeout(timer); reject(new AiError(499, 'Request cancelled.')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });

// If a background write-ahead job in ai_jobs is already generating this lesson, tail it over SSE
// instead of spawning a duplicate AI generation request.
const tailRunningJob = async (
  jobId: string,
  lessonId: string,
  res: express.Response,
): Promise<void> => {
  if (res.destroyed || res.writableEnded) return;
  if (!trackEventStream(res)) return;
  openSseHeaders(res);

  const ac = new AbortController();
  const heartbeat = setInterval(() => {
    if (!res.writableEnded && !res.destroyed) {
      try { res.write(': ping\n\n'); } catch { ac.abort(); }
    }
  }, 20_000);
  const cleanup = () => { clearInterval(heartbeat); ac.abort(); };
  res.on('close', cleanup);
  res.on('error', cleanup);

  let lastStep = -1;
  try {
    for (;;) {
      if (ac.signal.aborted) return;
      const [rows]: any[] = await pool.query('SELECT status, step, error FROM ai_jobs WHERE id = ? LIMIT 1', [jobId]);
      if (!rows.length) {
        writeSse(res, { type: 'error', message: 'Lesson generation was interrupted. Please try again.', code: 500, retryable: true });
        break;
      }
      const row = rows[0];
      const stepIdx = Math.max(0, Math.min(Number(row.step) || 0, JOB_STEP_STATUS.length - 1));
      if (stepIdx !== lastStep) {
        lastStep = stepIdx;
        const info = JOB_STEP_STATUS[stepIdx];
        writeSse(res, { type: 'status', ...info });
      }
      if (row.status === 'done') {
        const [lRows]: any[] = await pool.query(
          'SELECT COALESCE(JSON_LENGTH(contentParts), 0) AS partsCount, COALESCE(JSON_LENGTH(sources), 0) AS sourcesCount, referencesChecked FROM plan_lessons WHERE id = ? LIMIT 1',
          [lessonId],
        );
        const l = lRows[0];
        writeSse(res, {
          type: 'done',
          status: 'complete',
          lessonId,
          partsCount: Number(l?.partsCount) || 0,
          sourcesCount: Number(l?.sourcesCount) || 0,
          referencesChecked: Boolean(l?.referencesChecked),
        });
        break;
      }
      if (row.status === 'failed') {
        writeSse(res, {
          type: 'error',
          message: String(row.error || 'Could not generate this lesson. Please try again.'),
          code: 502,
          retryable: true,
        });
        break;
      }
      await sleep(500, ac.signal);
    }
  } catch (e) {
    if (!ac.signal.aborted) {
      const err = toAiError(e);
      writeSse(res, { type: 'error', message: err.message, code: err.status, retryable: isRetryableStatus(err.status) });
    }
  } finally {
    clearInterval(heartbeat);
    if (!res.writableEnded) {
      try { res.end(); } catch { /* ignore */ }
    }
  }
};

export const handleLessonGenerationStream = async (req: express.Request, res: express.Response): Promise<void> => {
  const userId = req.user!.id;
  const { planId, lessonId } = req.params;
  const refresh = Boolean(req.body?.refresh);

  const lesson = await plans.getLesson(lessonId, planId);
  if (!lesson) {
    res.status(404).json({ message: 'Lesson not found.' });
    return;
  }

  if (refresh) {
    const planMeta = await plans.getPlanMeta(planId);
    if (!planMeta || (planMeta.ownerId !== userId && !req.user!.isAdmin)) {
      res.status(403).json({ message: 'Only the owner can update a lesson.' });
      return;
    }
    if (!lesson.hasContent) {
      res.status(400).json({ message: 'This lesson has not been written yet.' });
      return;
    }
  } else if (lesson.hasContent) {
    // Already generated (e.g. background write-ahead completed just before opening): emit immediate completion.
    if (!trackEventStream(res)) return;
    openSseHeaders(res);
    const [lRows]: any[] = await pool.query(
      'SELECT COALESCE(JSON_LENGTH(contentParts), 0) AS partsCount, COALESCE(JSON_LENGTH(sources), 0) AS sourcesCount, referencesChecked FROM plan_lessons WHERE id = ? LIMIT 1',
      [lessonId],
    );
    const l = lRows[0];
    writeSse(res, {
      type: 'done',
      status: 'complete',
      lessonId,
      partsCount: Number(l?.partsCount) || 0,
      sourcesCount: Number(l?.sourcesCount) || 0,
      referencesChecked: Boolean(l?.referencesChecked),
    });
    res.end();
    return;
  }

  // Join an in-flight interactive SSE session for this same lesson if one is already running.
  const sessionKey = `content:${lessonId}`;
  const existing = activeSessions.get(sessionKey);
  if (existing && !existing.ended && !existing.controller.signal.aborted) {
    attachClientToSession(existing, res);
    return;
  }

  // If a background write-ahead job is already generating this lesson, tail it over SSE.
  const [runningJobs]: any[] = await pool.query(
    "SELECT id FROM ai_jobs WHERE activeKey = ? AND status = 'running' LIMIT 1",
    [sessionKey],
  );
  if (runningJobs.length) {
    await tailRunningJob(String(runningJobs[0].id), lessonId, res);
    return;
  }

  try {
    await assertBudget(userId);
  } catch (error) {
    const e = toAiError(error);
    res.status(e.status).json({ message: e.message });
    return;
  }

  const session: ActiveSession = {
    key: sessionKey,
    controller: new AbortController(),
    clients: new Set(),
    lastStatus: null,
    buffer: '',
    ended: false,
  };
  activeSessions.set(sessionKey, session);
  if (!attachClientToSession(session, res)) {
    activeSessions.delete(sessionKey);
    return;
  }

  // Run the streaming pipeline detached from the individual req/res lifecycle,
  // controlled solely by session.controller (aborted automatically when all clients disconnect).
  void runAs(userId, async () => {
    const { signal } = session.controller;
    const ensureLive = () => {
      if (signal.aborted) throw new AiError(499, 'Request cancelled.');
    };

    try {
      broadcast(session, {
        type: 'status',
        phase: 'analyzing',
        message: 'Analyzing course context and key concepts...',
        progress: 12,
      });

      const [meta, own, weak] = await Promise.all([
        plans.getTutorContext(planId),
        planMaterial(planId),
        weakSpots(userId, planId).catch(() => []),
      ]);
      ensureLive();

      const prefs = meta?.preferences;
      const materialExcerpt = own
        ? { name: own.name, text: relevant(own.text, `${lesson.title} ${lesson.description} ${(lesson.concepts || []).join(' ')}`) }
        : undefined;
      const about = {
        planTitle: meta?.title,
        title: lesson.title,
        description: lesson.description,
        concepts: lesson.concepts,
        material: materialExcerpt,
      };

      if (own) {
        broadcast(session, {
          type: 'status',
          phase: 'analyzing',
          message: `Analyzing ${own.name}...`,
          progress: 20,
        });
      }

      let found: Research | undefined;
      const mediaPromise = findMedia(about, signal).catch(() => ({ images: [], videos: [] }));

      if (refresh || meta?.useSources) {
        broadcast(session, {
          type: 'status',
          phase: 'researching',
          message: 'Checking current web sources and media...',
          progress: 28,
        });
        if (refresh) {
          found = await research(about, signal);
        } else {
          found = await research(about, signal).catch(e => {
            if (signal.aborted) throw e;
            console.error('[lesson-stream] research failed:', toAiError(e).message);
            return undefined;
          });
        }
        ensureLive();
        if (refresh && !found?.sources.length) {
          throw new AiError(502, 'No web sources were found. The lesson was not changed.');
        }
      }

      broadcast(session, {
        type: 'status',
        phase: 'outlining',
        message: 'Outlining sections and examples...',
        progress: 40,
      });

      const media = await mediaPromise;
      ensureLive();

      const tokenStream = streamLessonContent({ ...about, preferences: prefs, research: found, media, weak }, signal);
      let fullMarkdown = '';
      let startedWriting = false;
      let lineBuf = '';
      let sectionCount = 0;
      let inFence = false;
      let fenceChar = '';
      let fenceLen = 0;

      for await (const chunk of tokenStream) {
        ensureLive();
        if (!chunk) continue;
        if (!startedWriting) {
          startedWriting = true;
          broadcast(session, {
            type: 'status',
            phase: 'writing',
            message: refresh ? 'Rewriting lesson...' : 'Writing lesson...',
            progress: 48,
          });
        }
        fullMarkdown += chunk;
        broadcast(session, { type: 'token', text: chunk });

        // Surface live section progress as `## Heading` lines stream in (ignoring comments inside code fences).
        lineBuf += chunk;
        let nl = lineBuf.indexOf('\n');
        while (nl >= 0) {
          const completedLine = lineBuf.slice(0, nl).replace(/\r$/, '');
          lineBuf = lineBuf.slice(nl + 1);
          if (inFence) {
            if (new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`).test(completedLine)) inFence = false;
          } else {
            const fenceMatch = completedLine.match(/^(`{3,}|~{3,})/);
            if (fenceMatch) {
              inFence = true;
              fenceChar = fenceMatch[1][0];
              fenceLen = fenceMatch[1].length;
            } else {
              const headingMatch = completedLine.trim().match(/^##\s+(.+?)\s*#*$/);
              if (headingMatch) {
                sectionCount += 1;
                const title = headingMatch[1].trim().slice(0, 72);
                const pct = Math.min(88, 48 + Math.round((sectionCount / 16) * 40));
                broadcast(session, {
                  type: 'status',
                  phase: 'writing',
                  message: `Writing: ${title}`,
                  progress: pct,
                });
              }
            }
          }
          nl = lineBuf.indexOf('\n');
        }
      }
      ensureLive();

      broadcast(session, {
        type: 'status',
        phase: 'finalizing',
        message: 'Formatting lesson and checking details...',
        progress: 92,
      });

      const draftParts = parseStreamedLessonMarkdown(fullMarkdown, { research: found, media });
      if (!draftParts.length) {
        throw new AiError(502, 'The AI returned an empty lesson. Please try again.');
      }

      const reviewedParts = await reviewLesson({ ...about, research: found }, draftParts);
      ensureLive();

      const { parts, checked } = referencesAgainst(own, about.material, reviewedParts);
      ensureLive();

      broadcast(session, {
        type: 'status',
        phase: 'finalizing',
        message: 'Saving lesson...',
        progress: 97,
      });

      if (refresh) {
        await plans.replaceContent(lessonId, parts, found!.sources, checked);
      } else {
        await plans.saveContent(lessonId, parts, found?.sources, checked);
      }

      closeSession(session, {
        type: 'done',
        status: 'complete',
        lessonId,
        partsCount: parts.length,
        sourcesCount: found?.sources.length || 0,
        referencesChecked: checked,
      });

      // Kick off background write-ahead for the next lesson without blocking completion.
      if (!refresh) {
        void prepareAhead(userId, planId, lessonId, '').catch(err => {
          console.log(`[lesson-stream] write-ahead skipped: ${toAiError(err).message}`);
        });
      }
    } catch (error) {
      if (signal.aborted) {
        closeSession(session);
        return;
      }
      const e = toAiError(error);
      if (e.status === 499) {
        closeSession(session);
        return;
      }
      console.error(`[lesson-stream] failed (${lessonId}): ${e.message}`);
      closeSession(session, {
        type: 'error',
        message: e.message,
        code: e.status,
        retryable: isRetryableStatus(e.status),
      });
    }
  });
};
