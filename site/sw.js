// Offline cache for the web build (the Android app loads from the APK and does not need it).
// Install saves the whole game (page, code, styles, icons) straight away, so it works offline
// after the very first visit. The page is network-first with a short wait, so updates still arrive.
const CACHE = 'overburden-v0.9.6-r2';
const SHELL = ['./', './manifest.webmanifest', './icon.svg', './apple-touch-icon.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // 'reload' skips the browser's own cache, which may still hold the previous version's page.
    const fresh = (urls) => urls.map((u) => new Request(u, { cache: 'reload' }));
    await c.addAll(fresh(SHELL));
    // The code and style files have hashed names: read them from the page itself.
    const html = await (await c.match('./', { ignoreVary: true })).text();
    const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
    await c.addAll(fresh(assets));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('overburden-v') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// How long a weak signal may hold up the page before the saved game opens instead.
const PATIENCE = 3000;

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/push-key') return;
  e.respondWith((async () => {
    const saved = await (await caches.open(CACHE)).match(e.request, { ignoreSearch: true, ignoreVary: true });
    // Everything but the page has a fixed name per version, so a saved copy is always the right one.
    if (saved && e.request.mode !== 'navigate') return saved;
    if (!saved) return fetch(e.request);
    // The page: the newest version if the network answers in time. It is never written into this
    // cache: a new page needs new code files, and the next version's install saves both together.
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), PATIENCE);
    try {
      const fresh = await fetch(e.request, { signal: stop.signal });
      return fresh.ok ? fresh : saved;
    } catch { return saved; }
    finally { clearTimeout(timer); }
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    const tabs = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    const tab = tabs.find(t => t.url.startsWith(scope));
    return tab ? tab.focus() : self.clients.openWindow(scope);
  })());
});

self.addEventListener('push', event => {
  if (!event.data) return;
  event.waitUntil((async () => {
    const msg = event.data.json();
    if (!msg || typeof msg.body !== 'string') return;
    const update = msg.kind === 'update';
    if (!['update', 'challenge', 'milestone', 'cap'].includes(msg.kind)) return;
    await self.registration.showNotification(update ? 'Overburden · Site news' : 'Overburden · Shift report', {
      body: msg.body.slice(0,180), tag: update ? 'ob-news' : 'ob-shift',
      icon: new URL('icon-192.png', self.registration.scope).href,
    });
  })());
});
