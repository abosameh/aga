/* ============================================================
 * firebase-init.js — Firebase app initialization
 * ------------------------------------------------------------
 * No-op when FIREBASE_CONFIG is empty (local/offline mode).
 * Include the Firebase compat SDKs BEFORE this file.
 * ============================================================ */

const FirebaseInit = (() => {
  let app = null;

  function init() {
    if (!isConfigured()) return null;
    if (app) return app;
    app = firebase.initializeApp(FIREBASE_CONFIG);
    initAppCheck(app);
    return app;
  }

  /* App Check (optional) — enabled only when a reCAPTCHA v3 key is set. */
  function initAppCheck(targetApp) {
    if (typeof APP_CHECK_SITE_KEY === 'undefined' || !APP_CHECK_SITE_KEY) return;
    if (typeof firebase.appCheck !== 'function') return;
    try {
      firebase.initializeAppCheck(targetApp, {
        provider: new firebase.appCheck.ReCaptchaV3Provider(APP_CHECK_SITE_KEY),
        isTokenAutoRefreshEnabled: true
      });
    } catch (_) { /* ignore */ }
  }

  function isConfigured() {
    return !!FIREBASE_CONFIG && typeof firebase !== 'undefined';
  }

  function serverTimestamp() {
    return firebase.firestore.FieldValue.serverTimestamp();
  }

  /* Auth instance — always on the initialized default app */
  function auth() {
    const app = init();
    return app ? app.auth() : null;
  }

  /* Firestore instance — always on the initialized default app */
  function firestore() {
    const app = init();
    return app ? app.firestore() : null;
  }

  /* Resolve the current user (or null) once auth state is settled.
   * More reliable than onAuthStateChanged's initial callback, which
   * can race page-load timing. */
  function currentUser() {
    return new Promise(resolve => {
      const a = auth();
      if (!a) { resolve(null); return; }
      const unsub = a.onAuthStateChanged(user => {
        unsub();
        resolve(user || null);
      });
    });
  }

  return { init, isConfigured, serverTimestamp, auth, firestore, currentUser };
})();
