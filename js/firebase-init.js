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
    return app;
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

  return { init, isConfigured, serverTimestamp, auth, firestore };
})();
