const CACHE = 'somespace-v36';
const ASSETS = [
  '/',
  '/CSS/style.css?v=36',
  '/CSS/home.css?v=36',
  '/CSS/music.css?v=36',
  '/JS/theme.js?v=36',
  '/JS/palette.js?v=36',
  '/JS/site.js?v=36',
  '/JS/lightbox.js?v=36',
  '/JS/about.js?v=36',
  '/JS/email.js?v=36',
  '/JS/music/visualizer.js?v=36',
  '/JS/music/audio-engine.js?v=36',
  '/JS/music/track-list.js?v=36',
  '/JS/music/popover.js?v=36',
  '/JS/music/now-playing-label.js?v=36',
  '/JS/music/player-controls.js?v=36',
  '/JS/music/player.js?v=36',
  '/manifest.json',
  '/Fonts/Heavitas.woff2',
  '/favicon.ico',
  '/Media/Images/favicon-16x16.png',
  '/Media/Images/favicon-32x32.png',
  '/Media/Images/apple-touch-icon.png',
  '/Media/Images/creature-icon-192.png',
  '/Media/Images/creature-icon-512.png'
];

function offlineResponse() {
  return new Response('Offline', {
    status: 503,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/plain' }
  });
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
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
        .catch(() =>
          caches
            .match(req)
            .then((cached) => cached || caches.match('/'))
            .then((fallback) => fallback || offlineResponse())
        )
    );
    return;
  }

  // Cache-first with background refresh for static assets.
  e.respondWith(
    caches.match(req).then((cached) => {
      if (cached) {
        fetch(req)
          .then((res) => putInCache(req, res))
          .catch(() => {});
        return cached;
      }
      return fetch(req)
        .then((res) => putInCache(req, res))
        .catch(() => offlineResponse());
    })
  );
});
