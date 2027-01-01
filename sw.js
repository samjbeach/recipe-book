// Works offline. Every file comes from one versioned cache, so a half-finished update can never mix versions.
// A new version installs in the background and is used the next time the app opens. See tools/stamp.mjs.
const V = 'bench-46b2b6ddb7', FILES = ['./', 'index.html', 'app.css', 'js/app.js', 'js/parse.js', 'js/prompt.js', 'js/store.js', 'js/samples.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2', 'fonts/atkinson-hyperlegible-next-latin-wght-italic.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('bench-') && x !== V && x !== 'bench-shared').map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.origin !== location.origin) return;
  if (e.request.method === 'POST' && u.pathname.endsWith('/share')) { // Android share sheet. The text stays on the phone.
    e.respondWith((async () => { const f = await e.request.formData(), t = f.get('text') || f.get('url') || '', title = f.get('title') || ''; await (await caches.open('bench-shared')).put('text', new Response(title && !t.includes(title) ? `# ${title}\n\n${t}` : t)); return Response.redirect('./?shared', 303); })());
    return;
  }
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const c = await caches.open(V), hit = await c.match(e.request, { ignoreSearch: true });
    return hit || fetch(e.request).catch(() => e.request.mode === 'navigate' ? c.match('index.html') : Response.error());
  })());
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({ type: 'window' }).then(w => w[0] ? w[0].focus() : clients.openWindow('./'))); });
