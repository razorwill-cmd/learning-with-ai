// Service Worker: daily reminder push notifications + offline reading cache for courses, lessons, flashcards & notes.
const STATIC_CACHE = 'lwa-static-v3';
const API_CACHE = 'lwa-api-v3';

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC_CACHE && k !== API_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'CLEAR_API_CACHE') {
    event.waitUntil(caches.delete(API_CACHE));
  }
});

const isCacheableApi = (url) =>
  url.pathname === '/api/auth/me' ||
  url.pathname === '/api/branding' ||
  url.pathname === '/api/features' ||
  url.pathname === '/api/review' ||
  url.pathname === '/api/activity' ||
  url.pathname === '/api/activity/heatmap' ||
  url.pathname === '/api/flashcards' ||
  url.pathname === '/api/projects' ||
  url.pathname === '/api/podcasts' ||
  /^\/api\/users\/[^/]+\/plans$/.test(url.pathname) ||
  /^\/api\/users\/[^/]+\/notes$/.test(url.pathname) ||
  /^\/api\/plans\/[^/]+$/.test(url.pathname) ||
  url.pathname === '/api/media';

const isStaticAsset = (url) =>
  url.pathname.startsWith('/assets/') ||
  url.pathname === '/icon.svg' ||
  url.pathname === '/theme.js' ||
  url.pathname === '/manifest.webmanifest';

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Never intercept sandboxed iframe navigations (/runner/* or /api/*/lab/frame) or overwrite '/' cache with them.
    if (url.pathname.startsWith('/runner/') || url.pathname.startsWith('/api/')) return;
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(STATIC_CACHE).then((c) => c.put('/', copy)).catch(() => undefined); }
        return res;
      }).catch(() => caches.match('/'))
    );
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(STATIC_CACHE).then((c) => c.put(req, copy)).catch(() => undefined); }
        return res;
      }))
    );
    return;
  }

  if (isCacheableApi(url)) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(API_CACHE).then((c) => c.put(req, copy)).catch(() => undefined); }
        return res;
      }).catch(() => caches.match(req))
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* not JSON */ }
  event.waitUntil(self.registration.showNotification(data.title || 'Time to learn', {
    body: data.body || '', icon: '/icon.svg', badge: '/icon.svg', tag: 'daily-reminder', data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let url = self.location.origin + '/';
  try {
    const parsed = new URL(event.notification.data?.url || '/', self.location.origin);
    if (parsed.origin === self.location.origin) url = parsed.href;
  } catch { /* fallback to app root */ }
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.location.origin));
    return open ? open.focus().then((c) => c.navigate(url)) : self.clients.openWindow(url);
  }));
});
