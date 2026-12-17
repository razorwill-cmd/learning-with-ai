import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { AppUser } from '../types';
import { debugHttpMiddleware, pushLog, queryLogs } from './debugLog';

// As in server.ts, which a test doesn't load.
declare global { namespace Express { interface Request { user?: AppUser } } }

test('a line logged while answering a request carries its ID, also with several at once', async () => {
  const answer = (name: string, ms: number) => new Promise<string>(resolve => {
    let id = '';
    const res: any = Object.assign(new EventEmitter(), { statusCode: 500, setHeader: (_: string, v: string) => { id = v; }, getHeader: () => undefined });
    debugHttpMiddleware({ method: 'GET', path: `/api/${name}`, originalUrl: `/api/${name}`, headers: {} } as any, res, async () => {
      await new Promise(r => setTimeout(r, ms));
      pushLog({ level: 'error', source: 'error', message: `${name} broke` });
      res.emit('finish');
      resolve(id);
    });
  });
  const [a, b] = await Promise.all([answer('a', 20), answer('b', 5)]);
  assert.notEqual(a, b);
  const lines = (id: string) => queryLogs({ q: id }).logs.filter(l => l.requestId === id).map(l => l.message.replace(/ \(.*/, '')).sort();
  assert.deepEqual(lines(a), ['GET /api/a → 500', 'a broke']);
  assert.deepEqual(lines(b), ['GET /api/b → 500', 'b broke']);
  assert.equal(pushLog({ level: 'info', source: 'system', message: 'on its own' }).requestId, undefined);
});
