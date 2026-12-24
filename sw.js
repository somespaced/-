const CACHE = 'somespace-v25';
const ASSETS = [
  '/',
  '/CSS/style.css?v=25',
  '/CSS/music.css?v=25',
  '/JS/theme.js?v=25',
  '/JS/palette.js?v=25',
  '/JS/site.js?v=25',
  '/JS/lightbox.js?v=25',
  '/JS/music/visualizer.js?v=25',
  '/JS/music/player.js?v=25',
  '/manifest.json',
  '/Fonts/Heavitas.woff2',
  '/favicon.ico',
  '/Media/Images/favicon-16x16.png',
  '/Media/Images/favicon-32x32.png',
  '/Media/Images/apple-touch-icon.png',
  '/Media/Images/creature-icon-192.png',
  '/Media/Images/creature-icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

function putInCache(req, res) {
  if (res && res.status === 200 && res.type === 'basic') {
    const clone = res.clone();
    caches.open(CACHE).then((c) => c.put(req, clone)).catch(() => {});
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  // Network-first for page navigations so deployed HTML is never stale.
  // Falls back to the cached page (or the home page) when offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => putInCache(req, res))
        .catch(() => caches.match(req).then((cached) => cached || caches.match('/')))
    );
    return;
  }

  // Cache-first with background refresh for static assets.
  e.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => putInCache(req, res))
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});