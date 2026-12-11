/**
 * AGA Hospital Meal System — Main Entry Point
 * Imports shared modules, initializes Firebase, sets up global error handling
 */

import { initFirebase } from './shared.js';

// Initialize Firebase immediately
initFirebase();

// Global error handling
window.addEventListener('error', (e) => {
  console.error('[AGA] Uncaught error:', e.error);
  if (e.error) {
    // Report to monitoring service in production
    // Sentry, LogRocket, etc.
  }
});

window.addEventListener('unhandledrejection', (e) => {
  console.error('[AGA] Unhandled rejection:', e.reason);
  e.preventDefault();
});

// Export for page scripts
window.AGA = AGA;

// Development helpers
if (import.meta.env.DEV) {
  console.log('[AGA] Development mode');
  console.log('[AGA] Version:', import.meta.env.APP_VERSION);
  console.log('[AGA] Build time:', import.meta.env.BUILD_TIME);

  // Expose store for debugging
  window.__AGA_STORE__ = AGA.Store;
  window.__AGA_AUTH__ = AGA.Auth;
  window.__AGA_SYNC__ = AGA.Sync;
}

// Service Worker registration (for offline support)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // SW registration failed - not critical
    });
  });
}