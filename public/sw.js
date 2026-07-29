/* Closed Circle service worker.
 *
 * Deliberately thin. This app is a clock — a cached pledge is a lie about how
 * much time someone has left, so nothing dynamic is ever served from cache.
 * The worker exists for two reasons only:
 *
 *   1. push  — Supabase Realtime is a websocket and dies with the tab. This is
 *              the only path that reaches a locked phone, which is the exact
 *              moment a deadline matters.
 *   2. fetch — Chrome refuses to offer installation without a fetch handler.
 *              Ours is network-first and caches nothing but the shell assets
 *              and one offline card.
 */

const SHELL = 'cc-shell-v1';
const SHELL_FILES = [
  '/offline.html',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/badge-72.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Network-first, always. On a dead connection a navigation gets the offline
   card; everything else is allowed to fail honestly rather than lie. */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/icons/')) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
  }
});

/* ---------------- push ---------------- */

self.addEventListener('push', (event) => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch { p = { body: event.data && event.data.text() }; }

  const title = p.title || 'Closed Circle';
  const options = {
    body: p.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-72.png',
    tag: p.tag || 'cc',
    // A lapse or an expiring clock should not be silently stacked under an
    // older notification with the same tag.
    renotify: !!p.tag,
    requireInteraction: p.kind === 'lapse' || p.kind === 'check',
    timestamp: Date.now(),
    data: { url: p.url || '/notifications' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

/* Open the thing the notification is about — the post, not the person.
   Reuse an open tab when there is one so we never spawn duplicates. */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/notifications';

  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of all) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();
        if ('navigate' in client) { try { await client.navigate(target); } catch { /* focus is enough */ } }
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
