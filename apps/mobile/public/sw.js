/**
 * Service worker (.ai/engineering/web.md): the app opens without a connection, and push
 * notifications arrive while no page is open. scripts/build-web.mjs fills in the two constants.
 */
const VERSION = '__VERSION__';
const FILES = ['__FILES__'];
const CACHE = `karyavali-${VERSION}`;
const PAGE_WAIT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('karyavali-') && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/** The newest page when the network answers in time, else the saved one. */
async function page(request) {
  const saved = () => caches.match('/index.html', { cacheName: CACHE });
  const network = fetch(request);
  const slow = new Promise((resolve) => setTimeout(resolve, PAGE_WAIT_MS));
  try {
    return (await Promise.race([network, slow])) ?? (await saved()) ?? (await network);
  } catch {
    return (await saved()) ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // `/__/` is Firebase Hosting's own (sign-in helper pages).
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/__/'))
    return;
  if (request.mode === 'navigate') event.respondWith(page(request));
  else
    event.respondWith(
      caches.match(request, { cacheName: CACHE }).then((hit) => hit ?? fetch(request)),
    );
});

// ---------- push ----------

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data?.json() ?? {};
  } catch {
    return;
  }
  const { notification, data = {} } = payload;
  event.waitUntil(
    (async () => {
      const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // As on phones: nothing pops up while the app is in front (the Inbox badge moves).
      if (!notification || pages.some((p) => p.visibilityState === 'visible')) return;
      await self.registration.showNotification(notification.title ?? 'Karyavali', {
        body: notification.body,
        icon: '/icon-192.png',
        badge: '/badge-96.png',
        tag: notification.tag || data.inboxId || undefined,
        data,
      });
      if (data.badge && self.navigator.setAppBadge)
        await self.navigator.setAppBadge(Number(data.badge)).catch(() => undefined);
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { data } = event.notification;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (open) {
        await open.focus();
        open.postMessage({ type: 'karyavali-push', data });
        return;
      }
      await self.clients.openWindow(`/?push=${encodeURIComponent(JSON.stringify(data ?? {}))}`);
    })(),
  );
});
