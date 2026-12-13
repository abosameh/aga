/* ============================================================
 * app-bootstrap.js — Shared page bootstrap
 * ------------------------------------------------------------
 * 1. Registers the service worker (offline support).
 * 2. Runs the page's init callback on DOM ready.
 * 3. Shows a subtle indicator when the app works offline.
 *
 * Pages include this file + their own init line:
 *   <script>AppBootstrap.init(() => SheetApp.init('page1'))</script>
 * ============================================================ */

const AppBootstrap = {
  init(pageInit) {
    this.registerServiceWorker();
    this.wireOfflineIndicator();
    this.wireNav();
    if (typeof pageInit === 'function') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', pageInit);
      } else {
        pageInit();
      }
    }
  },

  registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(err => {
        console.warn('Service worker registration failed:', err);
      });
    });
    /* When a new service worker takes control, reload once so the page
     * picks up fresh assets (skip on the very first install). */
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) window.location.reload();
    });
  },

  wireOfflineIndicator() {
    const show = offline => {
      document.body.classList.toggle('offline', offline);
    };
    window.addEventListener('online', () => show(false));
    window.addEventListener('offline', () => show(true));
    show(!navigator.onLine);
  },

  /* Collapsible nav + active-page highlight (shared by hub and sheets) */
  wireNav() {
    const nav = document.querySelector('.nav-list, .nav-links');
    const btn = document.querySelector('.mobile-menu-btn');
    if (nav && btn) {
      const close = () => {
        nav.classList.remove('active');
        btn.setAttribute('aria-expanded', 'false');
      };
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const open = nav.classList.toggle('active');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      nav.querySelectorAll('a').forEach(a => a.addEventListener('click', close));
      document.addEventListener('click', e => {
        if (e.target !== btn && !nav.contains(e.target)) close();
      });
    }
    const current = location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.nav-list a, .nav-links a').forEach(a => {
      const href = (a.getAttribute('href') || '').split(/[?#]/)[0];
      if (href && href === current) a.classList.add('active');
    });
  }
};
