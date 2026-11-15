/* Шешен сөз — офлайн режим (service worker).
   Фаза 7.5: кэш стратегиясы қайта қаралды.

   Стратегиялар:
   - HTML беттері:  network-first (жаңа мазмұн басым), қате болса кэш → offline.html
   - Скрипт/стиль: network-first (жаңару бірден), қате болса кэш
   - API GET кейбірі: network-first + қысқа TTL кэш (жауап сәтті болса ғана)
   - Сурет/қаріп: cache-first + фондық жаңарту
   - API POST/PUT/DELETE: кэштелмейді (әрқашан желі)
*/
const VERSION = 'sheshen-v3';
const OFFLINE_URL = '/offline.html';

// Алдын ала кэштейтін статикалық ресурстар (шағын, жиі қолданылатын).
const PRECACHE = [
  '/styles/styles.css',
  '/styles/a11y.css',
  '/scripts/nav.js',
  '/scripts/i18n.js',
  '/scripts/a11y.js',
  '/scripts/user-state.js',
  '/scripts/progress.js',
  '/scripts/glossary.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/favicon.svg',
  '/i18n/kk.json',
  '/i18n/ru.json',
  '/i18n/en.json',
  OFFLINE_URL
];

// Кэштейтін API жолдары (тек GET, тек бұл тізім).
const CACHEABLE_API = [
  '/api/people',
  '/api/people/graph',
  '/api/people/timeline',
  '/api/people/regions'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(VERSION)
      .then(cache => Promise.all(PRECACHE.map(url => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting())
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
  try {
    const cache = await caches.open(VERSION);
    await cache.put(request, response.clone());
  } catch { /* кэш жазу сәтсіз — өткіземіз */ }
};

const isApiGet = url => CACHEABLE_API.some(prefix => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`));

self.addEventListener('fetch', event => {
  const request = event.request;
  // Тек GET кэшке түседі; өзгерту сұраулары әрқашан желіге кетеді.
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  // ── API ────────────────────────────────────────────────────────────────
  if (url.pathname.startsWith('/api/')) {
    if (!isApiGet(url)) return;   // кэштелмейтін API — браузер өзі жүктейді
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) putInCache(request, response.clone());
        return response;
      } catch {
        const cached = await caches.match(request);
        if (cached) return cached;
        return new Response(JSON.stringify({ offline: true, message: 'Офлайн режим. Бұл дерек кэште жоқ.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
    })());
    return;
  }

  // ── Беттер (navigate) ──────────────────────────────────────────────────
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) putInCache(request, response.clone());
        return response;
      } catch {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        const offline = await caches.match(OFFLINE_URL);
        return offline || new Response(
          '<!doctype html><meta charset="utf-8"><title>Офлайн</title><p style="font-family:sans-serif;padding:20px">Интернет байланысы жоқ. Қосылымды тексеріп, қайталап көріңіз.</p>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
    })());
    return;
  }

  // ── Скрипт/стиль: network-first (жаңару дереу көрінеді) ────────────────
  if (request.destination === 'script' || request.destination === 'style' || request.destination === 'worker') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) putInCache(request, response.clone());
        return response;
      } catch {
        const cached = await caches.match(request);
        return cached || new Response('', { status: 504, statusText: 'Offline' });
      }
    })());
    return;
  }

  // ── JSON (i18n сияқты) ─────────────────────────────────────────────────
  if (url.pathname.startsWith('/i18n/')) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        putInCache(request, response.clone());
        return response;
      } catch {
        return new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } });
      }
    })());
    return;
  }

  // ── Сурет/қаріп: cache-first + фондық жаңарту ──────────────────────────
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
      return new Response('', { status: 504, statusText: 'Offline' });
    }
  })());
});
