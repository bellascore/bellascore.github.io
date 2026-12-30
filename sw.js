// Cache only Bella Score's own static files. User scores live in localStorage.
const PREFIX = 'bella-score-shell-';
const CACHE = PREFIX + '2.0.0-gh.1';
const FILES = [
  './', './index.html', './style.css', './app.js', './scoring.js', './storage.js',
  './manifest.webmanifest','./mark.svg','./aces.svg','./icon.svg',
  './icon-180.png','./icon-192.png','./icon-512.png'
];
const BASE = self.registration.scope;
const known = new Set(FILES.map(path=>new URL(path,BASE).href));
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const store = await caches.open(CACHE);
    await store.addAll(FILES.map(path=>new Request(new URL(path,BASE),{cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys = await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith(PREFIX) && k!==CACHE).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req = event.request;
  if (req.method!=='GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  url.search = '';
  url.hash = '';
  if (!known.has(url.href)) return;
  event.respondWith((async()=>{
    const store = await caches.open(CACHE);
    const cached = await store.match(url.href, {ignoreVary:true});
    return cached || fetch(req);
  })());
});
