// Bump VERSION on every deploy (matches APP_VERSION in app.js). A changed sw.js is what tells
// installed copies that an update exists; the page then shows "Update available · tap to refresh".
const VERSION = 'gold-1.9.1';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'buy.js', 'compare.js', 'buyers.html', 'buyers.js', 'currencies.js', 'analytics.js', 'analytics-config.js', 'manifest.webmanifest', 'vendor/uPlot.iife.min.js', 'vendor/uPlot.min.css',
  'icons/icon-192.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'data/prices.json', 'data/buyers.json',
  'privacy.html', 'fonts/instrument-serif.woff2', 'fonts/instrument-serif-italic.woff2', 'fonts/inter-latin.woff2'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
  // first install activates right away; updates wait for the user's tap (SKIP_WAITING)
  if (!self.registration.active) self.skipWaiting();
});
self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // live price & AI go straight to network
  // Network first, bypassing the HTTP cache (revalidate), so a new deploy is never hidden by a stale copy.
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
