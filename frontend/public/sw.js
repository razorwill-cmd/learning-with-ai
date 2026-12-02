// Shows the daily learning reminder the server pushes (see backend/services/reminders.ts),
// and opens the app when it is clicked. It does nothing else: no caching, no offline copy.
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
