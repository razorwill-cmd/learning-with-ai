import express from 'express';

const clients = new Map<string, Set<express.Response>>();

const writeEvent = (res: express.Response, event: string, data: unknown) => {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    /* stream closed */
  }
};

export const subscribeUserEvents = (userId: string, req: express.Request, res: express.Response) => {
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
  set.add(res);
  writeEvent(res, 'connected', { ok: true });

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* ignore */
    }
  }, 25_000);

  const cleanup = () => {
    clearInterval(heartbeat);
    const cur = clients.get(userId);
    if (!cur) return;
    cur.delete(res);
    if (cur.size === 0) clients.delete(userId);
  };

  req.on('close', cleanup);
  res.on('close', cleanup);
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
      for (const res of set) writeEvent(res, event, data);
    }
    return;
  }
  for (const uid of targetUserIds) {
    if (uid === exceptUserId) continue;
    const set = clients.get(uid);
    if (!set) continue;
    for (const res of set) writeEvent(res, event, data);
  }
};
