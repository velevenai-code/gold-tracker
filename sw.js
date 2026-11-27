const VERSION = 'gold-v2';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'buy.js', 'manifest.webmanifest', 'vendor/uPlot.iife.min.js', 'vendor/uPlot.min.css',
  'icons/icon-192.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'data/prices.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // live price & AI go straight to network
  // network first (fresh prices & app updates), fall back to the cached copy when offline
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
