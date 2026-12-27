const CACHE_NAME = 'krikbuzz-shell-v5';
const APP_SHELL = [
  '/',
  '/manifest.webmanifest',
  '/icon.svg',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/hero/poster.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never intercept API calls, WebSocket upgrades, video files, audio files, or Range requests
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws') ||
    url.pathname.toLowerCase().endsWith('.mp4') ||
    url.pathname.toLowerCase().endsWith('.mp3') ||
    request.headers.has('range')
  ) {
    return;
  }

  // Network-first for HTML navigation so fresh deploys arrive online while offline reloads serve the cached shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', clone));
          }
          return res;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // Cache-first for static built bundles, styles, icons, and hero poster/media (supports offline scorecard reload)
  if (url.origin === self.location.origin) {
    const isCacheableStatic =
      url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/src/assets/') ||
      url.pathname === '/hero/poster.webp' ||
      url.pathname === '/manifest.webmanifest' ||
      /\.(js|css|svg|png|jpg|jpeg|webp|woff2?)$/i.test(url.pathname);

    if (isCacheableStatic) {
      event.respondWith(
        caches.match(request).then(
          (cached) =>
            cached ||
            fetch(request)
              .then((res) => {
                if (res.ok) {
                  const clone = res.clone();
                  caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
                }
                return res;
              })
              .catch(() => cached || Response.error())
        )
      );
    }
  }
});
