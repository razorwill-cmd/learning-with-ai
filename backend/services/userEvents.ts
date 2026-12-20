import express from 'express';

// These subscriptions have no natural end. Finish them on shutdown so server.close()
// can still wait for ordinary requests and AI jobs without hitting the hard timeout.
const eventStreams = new Set<express.Response>();
let stopping = false;
export const trackEventStream = (res: express.Response) => {
  if (stopping) { res.status(503).end(); return false; }
  eventStreams.add(res);
  res.once('close', () => eventStreams.delete(res));
  return true;
};

export const endEventStreams = () => {
  stopping = true;
  for (const res of eventStreams) {
    if (!res.writableEnded) res.end();
  }
};

const MAX_USER_STREAMS = 10;
interface ClientStream {
  res: express.Response;
  cleanup: () => void;
}
const clients = new Map<string, Set<ClientStream>>();

const writeEvent = (res: express.Response, event: string, data: unknown) => {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    /* stream closed */
  }
};

export const subscribeUserEvents = (userId: string, req: express.Request, res: express.Response) => {
  if (!trackEventStream(res)) return;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let set = clients.get(userId);
  if (!set) {
    set = new Set();
    clients.set(userId, set);
  }
  while (set.size >= MAX_USER_STREAMS) {
    const oldest = set.values().next().value;
    if (!oldest) break;
    oldest.cleanup();
    try { oldest.res.end(); } catch { /* ignore */ }
  }
  writeEvent(res, 'connected', { ok: true });

  let cleaned = false;
  const entry: ClientStream = {
    res,
    cleanup: () => {
      if (cleaned) return;
      cleaned = true;
      clearInterval(heartbeat);
      const cur = clients.get(userId);
      if (!cur) return;
      cur.delete(entry);
      if (cur.size === 0) clients.delete(userId);
    },
  };
  set.add(entry);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      entry.cleanup();
    }
  }, 25_000);

  req.on('close', entry.cleanup);
  res.on('close', entry.cleanup);
};

export const disconnectUserEvents = (userId: string) => {
  const set = clients.get(userId);
  if (!set) return;
  const entries = [...set];
  clients.delete(userId);
  for (const entry of entries) {
    entry.cleanup();
    try { entry.res.end(); } catch { /* ignore */ }
  }
};

export const pushUserEvent = (
  targetUserIds: string[] | 'all',
  event: string,
  data: unknown,
  exceptUserId?: string,
) => {
  if (targetUserIds === 'all') {
    for (const [uid, set] of clients.entries()) {
      if (uid === exceptUserId) continue;
      for (const entry of set) writeEvent(entry.res, event, data);
    }
    return;
  }
  for (const uid of targetUserIds) {
    if (uid === exceptUserId) continue;
    const set = clients.get(uid);
    if (!set) continue;
    for (const entry of set) writeEvent(entry.res, event, data);
  }
};
