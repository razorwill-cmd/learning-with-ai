import 'dotenv/config';
import express from 'express';
import { gzip } from 'zlib';
import * as mysql from './services/mysqlService';
import { connectToDatabase } from './services/database';
import { recoverImports } from './services/imports';
import { drainJobs, recoverJobs } from './services/jobs';
import { endEventStreams } from './services/userEvents';
import { cleanUploads } from './services/uploads';
import { runMigrations } from './services/migrations';
import { announceSetup } from './services/setup';
import { loadApiKey } from './services/aiService';
import { startReminders } from './services/reminders';
import { mountAuthRoutes } from './routes/auth';
import { mountLearningRoutes } from './routes/learning';
import { mountCommunityRoutes } from './routes/community';
import { mountAdminAndAiRoutes } from './routes/admin';
import { mountBrandingRoutes } from './routes/branding';
import { mountInboxRoutes } from './routes/inbox';
import { ensureDemoUser, isDemoMode } from './services/demo';
import { debugHttpMiddleware, installConsoleCapture, loadPersistedDebugErrors, logUnhandledError } from './services/debugLog';
import { AppUser } from './types';

installConsoleCapture();

declare global {
  namespace Express {
    interface Request {
      user?: AppUser;
    }
  }
}

const app = express();
const port = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 16) {
  console.error('FATAL ERROR: JWT_SECRET must be set to a random string of at least 16 characters.');
  process.exit(1);
}

// Express 4 does not catch rejected promises from async handlers. Wrap them so errors reach the error handler.
for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
  const orig = (app as any)[method].bind(app);
  (app as any)[method] = (path: any, ...handlers: any[]) =>
    orig(path, ...handlers.map(h => (req: any, res: any, next: any) =>
      Promise.resolve().then(() => h(req, res, next)).catch(next)));
}

app.set('trust proxy', 1); // nginx is the only client
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));
app.use('/api', debugHttpMiddleware);

// Compress JSON API responses >= 1 KB when the client accepts gzip (never touches SSE or binary streams).
app.use('/api', (req, res, next) => {
  const accept = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(accept)) return next();
  const origJson = res.json.bind(res);
  (res as any).json = (body: unknown) => {
    if (res.headersSent) return origJson(body);
    const json = JSON.stringify(body);
    if (!json || json.length < 1024) return origJson(body);
    const buf = Buffer.from(json, 'utf8');
    gzip(buf, { level: 5 }, (err, compressed) => {
      if (err || res.headersSent) return origJson(body);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      res.end(compressed);
    });
    return res;
  };
  next();
});

app.get('/api', (_req, res) => {
  res.json({ message: 'Hello from the Learning AI Backend!' });
});

// In public DEMO_MODE, block all deletions and sensitive admin/account mutations while keeping learning interactive.
app.use('/api', (req, res, next) => {
  if (!isDemoMode()) return next();
  const p = (req.path || '').toLowerCase().replace(/\/+$/, '') || '/';
  if (req.method === 'DELETE') {
    return res.status(403).json({ message: 'Deleting items is disabled in this public demo.' });
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (p.startsWith('/admin/debug') || p === '/admin/users' || p.startsWith('/admin/xapi') || p.startsWith('/admin/updates')) {
      return res.status(403).json({ message: 'This diagnostics view is disabled in the public demo.' });
    }
    return next();
  }
  if (
    p.startsWith('/admin') ||
    p.includes('/password') ||
    p.endsWith('/import') ||
    p.startsWith('/portfolio') ||
    p.startsWith('/users/') ||
    p.startsWith('/chat/meetings') ||
    p.startsWith('/chat/attachments') ||
    p.startsWith('/chat/dm') ||
    p.startsWith('/inbox/threads') ||
    p.startsWith('/marketplace/install') ||
    /^\/shared\/[^/]+\/clone$/.test(p)
  ) {
    return res.status(403).json({ message: 'This setting is read-only in the public demo.' });
  }
  next();
});

// Mount modular route groups
mountAuthRoutes(app);
mountLearningRoutes(app);
mountCommunityRoutes(app);
mountInboxRoutes(app);
mountAdminAndAiRoutes(app);
mountBrandingRoutes(app);  // after the admin routes, so their demo-mode guard on /api/admin runs first

// --- Errors ---
app.use('/api', (_req, res) => res.status(404).json({ message: 'Not found.' }));
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(err);
  if (err?.type === 'entity.too.large') return res.status(413).json({ message: 'That is too large to upload.' });
  if (err?.type === 'entity.parse.failed' || err instanceof URIError) return res.status(400).json({ message: 'Invalid request.' });
  if (err?.status && err.status >= 400 && err.status < 500) return res.status(err.status).json({ message: err.message });
  logUnhandledError(err, req);
  console.error('Unhandled error:', err);
  return res.status(500).json({ message: 'Something went wrong. Please try again.' });
});

// --- Start the server ---
connectToDatabase().then(async () => {
  await runMigrations();
  await loadPersistedDebugErrors();
  await loadApiKey();
  if (isDemoMode()) await ensureDemoUser();
  await announceSetup(); // prints the setup code while the site has no admin
  await startReminders();
  await recoverJobs();
  await recoverImports();
  await cleanUploads(true);
  setInterval(() => { cleanUploads().catch(e => console.error('Could not clean up old uploads:', e?.code)); }, 900_000).unref();
  await mysql.seedStaticPosts();
  const server = app.listen(port, () => {
    console.log(`Backend server is listening at http://localhost:${port}`);
  });
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    console.log('Stopping: waiting for requests in progress.');
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    endEventStreams();
    Promise.all([closed, drainJobs()]).then(() => process.exit(0));
    server.closeIdleConnections();
    setInterval(() => server.closeIdleConnections(), 500);
    setTimeout(() => process.exit(0), 100_000);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}).catch(err => {
  console.error('Failed to connect to the database. Server is not running.', err);
  (process as any).exit(1);
});
