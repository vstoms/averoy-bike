// Keeps the whole ride on the rider's computer, so it opens and runs without internet.
// tools/build-site.mjs writes this to site/sw.js with the list of files filled in. Each file is stored under a hash of its
// contents, so after an update only the files that changed are downloaded again.
const FILES = {/* path: hash */};

const CACHE = 'averoya-offline';
const root = new URL('./', self.location).href;
const key = path => `${root}${path}?sha=${FILES[path]}`;
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', jpg: 'image/jpeg', png: 'image/png', mp3: 'audio/mpeg' };

async function save(cache, path) {
  if (await cache.match(key(path))) return;
  // index.html is asked for as the folder, because some servers redirect the full name. 'no-cache' asks the server whether the
  // copy the browser already has is current, so files the page just loaded are normally not sent twice.
  const r = await fetch(root + (path === 'index.html' ? '' : path), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const body = await r.arrayBuffer();
  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', body))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  if (sha !== FILES[path]) throw new Error(`${path} is not the version this list was made for`);      // half-uploaded site: try again next visit
  await cache.put(key(path), new Response(body, { headers: { 'content-type': TYPES[path.split('.').pop()] || 'application/octet-stream' } }));
}

// All or nothing: if one file fails the worker is not installed, and the next visit carries on with what is missing.
async function saveAll() {
  const cache = await caches.open(CACHE), todo = Object.keys(FILES);
  const next = async () => { while (todo.length) await save(cache, todo.shift()); };
  await Promise.all([next(), next(), next(), next()]);
}
self.addEventListener('install', e => e.waitUntil(saveAll()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE), keep = new Set(Object.keys(FILES).map(key));
  for (const r of await cache.keys()) if (r.url.startsWith(root) && !keep.has(r.url)) await cache.delete(r);
  await self.clients.claim();
})()));

self.addEventListener('message', e => {
  if (e.data === 'activate') e.waitUntil(self.skipWaiting());
  if (e.ports[0] && (e.data === 'offline-status' || e.data === 'restore')) e.waitUntil((async () => {
    try {
      if (e.data === 'restore') await saveAll();
      const cache = await caches.open(CACHE);
      const saved = new Set((await cache.keys()).map(request => request.url));
      e.ports[0].postMessage(Object.keys(FILES).every(path => saved.has(key(path))));
    } catch { e.ports[0].postMessage(false); }
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(root)) return;
  const path = decodeURIComponent((url.origin + url.pathname).slice(root.length)) || 'index.html';
  if (!Object.hasOwn(FILES, path)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(key(path))).then(r => r || fetch(e.request)));
});
