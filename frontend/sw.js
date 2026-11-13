/* Шешен сөз — офлайн режим (service worker). */
const VERSION = 'sheshen-v2';
const STATIC = [
  '/styles/styles.css',
  '/styles/admin.css',
  '/scripts/script.js',
  '/scripts/nav.js',
  '/scripts/learning.js',
  '/scripts/features.js',
  '/scripts/progress.js',
  '/scripts/progress-page.js',
  '/scripts/glossary.js',
  '/scripts/share.js',
  '/scripts/certificate.js',
  '/scripts/portraits.js',
  '/scripts/videos.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/favicon.svg',
  '/images/kazakhstan.svg',
  '/offline.html'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(VERSION).then(cache => Promise.all(
      STATIC.map(url => cache.add(url).catch(() => null))
    )).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== VERSION).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

const putInCache = async (request, response) => {
  if (!response || !response.ok || response.type === 'opaque') return;
  const cache = await caches.open(VERSION);
  await cache.put(request, response.clone());
};

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  // API: желіден, болмаса кэштен
  if (url.pathname.startsWith('/api/')) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) putInCache(request, response.clone());
        return response;
      } catch {
        const cached = await caches.match(request);
        return cached || new Response(JSON.stringify({ offline: true }), {
          status: 503,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
    })());
    return;
  }

  // Беттер: желіден, болмаса кэштен, болмаса офлайн беті
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok && response.status === 200) putInCache(request, response.clone());
        return response;
      } catch {
        const cached = await caches.match(request, { ignoreSearch: true });
        return cached || caches.match('/offline.html');
      }
    })());
    return;
  }

  // Скрипт/стиль: әуелі желіден (жаңару бірден көрінеді), болмаса кэштен
  if (request.destination === 'script' || request.destination === 'style') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        putInCache(request, response.clone());
        return response;
      } catch {
        const cached = await caches.match(request);
        return cached || new Response('', { status: 504 });
      }
    })());
    return;
  }

  // Суреттер мен қаріптер: кэштен, болмаса желіден
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) {
      fetch(request).then(response => putInCache(request, response)).catch(() => {});
      return cached;
    }
    try {
      const response = await fetch(request);
      putInCache(request, response.clone());
      return response;
    } catch {
      return new Response('', { status: 504 });
    }
  })());
});
