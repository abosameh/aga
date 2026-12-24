/* ============================================================
 * sw.js — Service worker: offline-first caching
 * ------------------------------------------------------------
 * Strategy:
 *   - install : precache every app asset (HTML, CSS, JS, logo)
 *   - navigate: network-first → cached copy when offline
 *   - assets  : network-first → cached copy when offline
 *               (keeps JS/CSS fresh right after a deploy)
 *
 * Bump VERSION below whenever you change app files and want a
 * guaranteed refresh for returning users.
 * ============================================================ */
'use strict';

const VERSION = 'v106';
const CACHE_NAME = `aga-meal-${VERSION}`;

/* Everything the app needs to run fully offline */
const PRECACHE = [
  './',
  './index.html',
  './auth.html',
  './admin.html',
  './setup.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './page1.html',
  './page2.html',
  './page3.html',
  './page4.html',
  './page5.html',
  './page6.html',
  './page7.html',
  './page8.html',
  './page9.html',
  './page10.html',
  './report.html',
  './report-public.html',
  './deep.html',
  './ocr.html',
  './css/hub.css',
  './css/sheet.css',
  './js/config.js',
  './js/utils.js',
  './js/firebase-init.js',
  './js/cloud.js',
  './js/auth.js',
  './js/storage.js',
  './js/cells.js',
  './js/ocr-parser.js',
  './js/sheet-engine.js',
  './js/summary-engine.js',
  './js/work-engine.js',
  './js/page10-engine.js',
  './js/app-bootstrap.js',
  './50.jpg',
  './logo.png',
  './sw.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  /* Only handle same-origin requests; Google Fonts etc. pass through */
  if (url.origin !== self.location.origin) return;

  /* Page navigations: network-first, cache as offline fallback */
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          return response;
        })
        .catch(() =>
          caches.match(request).then(hit => hit || caches.match('./index.html'))
        )
    );
    return;
  }

  /* Static assets: network-first (always fresh when online), cache as
   * offline fallback. Prevents stale JS/CSS being served after a deploy. */
  event.respondWith(
    fetch(request)
      .then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
