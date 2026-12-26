// Keeps ARISE usable offline. Always prefers the newest version when there is a connection.
const CACHE = 'arise-8', FILES = ['./', 'index.html', 'style.css', 'core.js', 'icons.js', 'app.js', 'icon.png', 'manifest.webmanifest'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('arise-') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), font = /^fonts\./.test(u.hostname), lib = u.hostname === 'www.gstatic.com';
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !font && !lib)) return;
  // no-cache: always ask the server whether there is something newer, instead of trusting the browser's 10 minute copy
  e.respondWith((u.origin === location.origin ? fetch(u.href, { cache: 'no-cache' }) : fetch(e.request)).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
