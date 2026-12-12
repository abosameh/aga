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
    if (typeof pageInit === 'function') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', pageInit);
      } else {
        pageInit();
      }
    }
  },

  registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(err => {
          console.warn('Service worker registration failed:', err);
        });
      });
    }
  },

  wireOfflineIndicator() {
    const show = offline => {
      document.body.classList.toggle('offline', offline);
    };
    window.addEventListener('online', () => show(false));
    window.addEventListener('offline', () => show(true));
    show(!navigator.onLine);
  }
};
