/* ============================================================
 * cloud.js — Firestore data access layer
 * ------------------------------------------------------------
 * Mirrors the Storage API (js/storage.js) but against Firestore.
 * Three logical "databases" = three collections:
 *   - users   : user accounts + roles + permissions
 *   - grids   : per-sheet, per-period grid snapshots
 *   - reports : saved invoice reports (searchable, downloadable)
 *
 * Guarded by FirebaseInit — every function is a no-op returning
 * null/[] when Firebase is not configured.
 * ============================================================ */

const Cloud = (() => {
  function db() {
    const app = FirebaseInit.init();
    return app ? app.firestore() : null;
  }

  function auth() {
    const app = FirebaseInit.init();
    return app ? app.auth() : null;
  }

  /* ---------------- users ---------------- */

  async function getCurrentUser() {
    const a = auth();
    if (!a) return null;
    return new Promise(resolve => {
      const unsub = a.onAuthStateChanged(user => {
        unsub();
        resolve(user || null);
      });
    });
  }

  async function getUserDoc(uid) {
    const d = db();
    if (!d) return null;
    try {
      const snap = await d.collection('users').doc(uid).get();
      return snap.exists ? { uid, ...snap.data() } : null;
    } catch (e) {
      return null;
    }
  }

  async function listUsers() {
    const d = db();
    if (!d) return [];
    try {
      const snap = await d.collection('users').get();
      return snap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));
    } catch (e) {
      return [];
    }
  }

  async function updateUser(uid, patch) {
    const d = db();
    if (!d) return false;
    try {
      await d.collection('users').doc(uid).update(patch);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- grids ---------------- */

  async function getGrid(sheetId, periodKey) {
    const d = db();
    if (!d) return null;
    try {
      const snap = await d.collection('grids').doc(`${sheetId}_${periodKey}`).get();
      return snap.exists ? { id: snap.id, ...snap.data() } : null;
    } catch (e) {
      return null;
    }
  }

  async function saveGrid(sheetId, periodKey, data) {
    const d = db();
    if (!d) return false;
    try {
      await d.collection('grids').doc(`${sheetId}_${periodKey}`).set({
        sheetId,
        periodKey,
        cells: data.cells || data,
        _meta: data._meta || {},
        updatedAt: FirebaseInit.serverTimestamp()
      }, { merge: true });
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- reports ---------------- */

  async function listReports() {
    const d = db();
    if (!d) return [];
    try {
      const snap = await d.collection('reports').orderBy('createdAt', 'desc').get();
      return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (e) {
      return [];
    }
  }

  async function saveReport(payload) {
    const d = db();
    if (!d) return null;
    try {
      const ref = await d.collection('reports').add({
        ...payload,
        createdAt: FirebaseInit.serverTimestamp()
      });
      return ref.id;
    } catch (e) {
      return null;
    }
  }

  async function deleteReport(id) {
    const d = db();
    if (!d) return false;
    try {
      await d.collection('reports').doc(id).delete();
      return true;
    } catch (e) {
      return false;
    }
  }

  return {
    getCurrentUser, getUserDoc, listUsers, updateUser,
    getGrid, saveGrid,
    listReports, saveReport, deleteReport
  };
})();
