// AGA Hospital Meal System - Service Worker
// Version: update on each deploy to bust cache
const CACHE_VERSION = 'v1.0.0';
const CACHE_NAME = `aga-${CACHE_VERSION}`;
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/auth.html',
  '/admin.html',
  '/workers.html',
  '/page1.html',
  '/page2.html',
  '/page3.html',
  '/page4.html',
  '/page5.html',
  '/page6.html',
  '/page7.html',
  '/logo.png',
  '/src/css/shared.css',
  '/src/js/shared.js',
  '/src/js/main.js',
  'https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap',
  'https://www.gstatic.com/firebasejs/11.0.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/11.0.0/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore-compat.js'
];

// Install - cache static assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Some assets failed to cache:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// Activate - clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch - network first for HTML, cache first for static assets
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') return;

  // Skip cross-origin requests (Firebase, Fonts) - let browser handle
  if (url.origin !== location.origin) {
    // Exception: allow Firebase and Fonts to be cached
    if (url.hostname === 'www.gstatic.com' || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
      event.respondWith(cacheFirst(request));
    }
    return;
  }

  // HTML pages - network first (always fresh)
  if (request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Static assets - cache first
  event.respondWith(cacheFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    return cached || new Response('Offline', { status: 503 });
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('Offline', { status: 503 });
  }
}

// Background sync for pending Firestore writes (when online)
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-meals') {
    event.waitUntil(syncPendingWrites());
  }
});

async function syncPendingWrites() {
  // Implementation would read from IndexedDB and replay to Firestore
  // Requires firebase SDK in SW context (use firebase/app-compat)
  console.log('[SW] Background sync triggered');
}