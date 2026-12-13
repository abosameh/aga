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
    return FirebaseInit.firestore();
  }

  function auth() {
    return FirebaseInit.auth();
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
      return snap.exists ? { uid, ...normalizeProfile(snap.data()) } : null;
    } catch (e) {
      return null;
    }
  }

  async function listUsers() {
    const d = db();
    if (!d) return [];
    try {
      const snap = await d.collection('users').get();
      return snap.docs.map(doc => ({ uid: doc.id, ...normalizeProfile(doc.data()) }));
    } catch (e) {
      return [];
    }
  }

  /* Map legacy permission schema ({view,edit,save}) to the new
   * CRUD schema ({create,read,update,delete,save,search}) for
   * existing users created by the old app. */
  function normalizeProfile(data) {
    if (!data || !data.permissions) return data;
    const legacy = data.permissions;
    const hasNew = Object.values(legacy).some(p => p && (p.read === true || p.create === true));
    if (hasNew) return data;
    const mapped = {};
    Object.keys(legacy).forEach(pageId => {
      const p = legacy[pageId] || {};
      mapped[pageId] = {
        create: !!p.edit,
        read: !!p.view,
        update: !!p.edit,
        delete: false,
        save: !!p.save,
        search: !!p.view
      };
    });
    return { ...data, permissions: mapped };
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

  async function listGrids() {
    const d = db();
    if (!d) return [];
    try {
      const snap = await d.collection('grids').orderBy('updatedAt', 'desc').get();
      return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (e) {
      return [];
    }
  }

  async function getGrid(sheetId, periodKey) {
    const d = db();
    if (!d) return null;
    try {
      const snap = await d.collection('grids').doc(docId(periodKey)).get();
      return snap.exists ? { id: snap.id, ...snap.data() } : null;
    } catch (e) {
      return null;
    }
  }

  async function saveGrid(sheetId, periodKey, data) {
    const d = db();
    if (!d) return false;
    try {
      await d.collection('grids').doc(docId(periodKey)).set({
        sheetId: sheetIdOf(periodKey),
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

  /* periodKey already includes the sheet prefix (page1_2026_12_P1).
   * If a caller passes the sheetId separately, never double-prefix. */
  function docId(periodKey) {
    return String(periodKey);
  }

  function sheetIdOf(periodKey) {
    return String(periodKey).split('_')[0];
  }

  /* ---------------- reports ---------------- */

  async function listReports(limit = 200) {
    const d = db();
    if (!d) return [];
    try {
      const snap = await d.collection('reports').orderBy('createdAt', 'desc').limit(limit).get();
      return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (e) {
      return [];
    }
  }

  async function listMessages(limit = 200) {
    const d = db();
    if (!d) return [];
    try {
      const snap = await d.collection('messages').orderBy('createdAt', 'desc').limit(limit).get();
      return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (e) {
      return [];
    }
  }

  async function deleteMessage(id) {
    const d = db();
    if (!d) return false;
    try {
      await d.collection('messages').doc(id).delete();
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- backup / restore (admin) ---------------- */

  const BACKUP_COLLECTIONS = ['grids', 'reports', 'users', 'messages'];

  function packValue(v) {
    if (v && typeof v.toDate === 'function') return { __type: 'timestamp', value: v.toDate().toISOString() };
    return v;
  }

  function unpackValue(v) {
    if (v && v.__type === 'timestamp' && v.value) return firebase.firestore.Timestamp.fromDate(new Date(v.value));
    return v;
  }

  function mapData(data, fn) {
    const out = {};
    Object.entries(data || {}).forEach(([k, v]) => { out[k] = fn(v); });
    return out;
  }

  async function exportAll() {
    const d = db();
    if (!d) return null;
    const collections = {};
    const errors = {};
    for (const name of BACKUP_COLLECTIONS) {
      try {
        const snap = await d.collection(name).get();
        collections[name] = snap.docs.map(doc => ({ id: doc.id, data: mapData(doc.data(), packValue) }));
      } catch (e) {
        collections[name] = [];
        errors[name] = (e && e.message) || String(e);
      }
    }
    /* system is a fixed doc, not a listable collection under the rules */
    try {
      const sys = await d.collection('system').doc('status').get();
      collections.system = sys.exists ? [{ id: sys.id, data: mapData(sys.data(), packValue) }] : [];
    } catch (e) {
      collections.system = [];
      errors.system = (e && e.message) || String(e);
    }
    return {
      meta: {
        app: 'aga-meal',
        projectId: FIREBASE_CONFIG.projectId,
        exportedAt: new Date().toISOString(),
        version: 1,
        errors
      },
      collections
    };
  }

  async function importAll(payload) {
    const d = db();
    if (!d) return { ok: false, error: 'الوضع المحلي' };
    if (!payload || !payload.collections) return { ok: false, error: 'ملف نسخة احتياطية غير صالح' };
    const counts = {};
    for (const [name, docs] of Object.entries(payload.collections)) {
      if (!Array.isArray(docs)) continue;
      let n = 0;
      for (const entry of docs) {
        const data = mapData(entry.data || {}, unpackValue);
        if (entry.id) await d.collection(name).doc(entry.id).set(data, { merge: true });
        else await d.collection(name).add(data);
        n++;
      }
      counts[name] = n;
    }
    return { ok: true, counts };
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

  /* ---------------- messages (contact form) ---------------- */

  async function saveMessage(payload) {
    const d = db();
    if (!d) return false;
    try {
      await d.collection('messages').add({
        name: String(payload.name || '').slice(0, 120),
        email: String(payload.email || '').slice(0, 160),
        message: String(payload.message || '').slice(0, 2000),
        createdAt: FirebaseInit.serverTimestamp()
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- bootstrap (first admin) ---------------- */

  /* True when no admin exists yet (system/status.hasAdmin != true) */
  async function needsBootstrap() {
    const d = db();
    if (!d) return false;
    try {
      const snap = await d.collection('system').doc('status').get();
      return !(snap.exists && snap.data().hasAdmin === true);
    } catch (e) {
      return false;
    }
  }

  /* Creates the first admin: auth account + users doc + status flag.
   * Caller must be signed out or signed in; the account is created
   * on the primary app (setup page is pre-login by design). */
  async function completeBootstrap({ name, email, password, permissions }) {
    const app = FirebaseInit.init();
    if (!app) return { ok: false, error: 'الوضع المحلي — لا يمكن إنشاء حساب' };
    try {
      const d = app.firestore();
      const a = app.auth();
      const cred = await a.createUserWithEmailAndPassword(email, password);
      await cred.user.updateProfile({ displayName: name });
      await d.collection('users').doc(cred.user.uid).set({
        uid: cred.user.uid,
        name,
        email,
        role: 'admin',
        status: 'active',
        permissions: permissions || {},
        createdAt: FirebaseInit.serverTimestamp()
      });
      await d.collection('system').doc('status').set({
        hasAdmin: true,
        createdAt: FirebaseInit.serverTimestamp()
      });
      return { ok: true, uid: cred.user.uid };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل إنشاء الحساب' };
    }
  }

  return {
    getCurrentUser, getUserDoc, listUsers, updateUser,
    getGrid, saveGrid, listGrids,
    listReports, saveReport, deleteReport,
    saveMessage, listMessages, deleteMessage,
    exportAll, importAll,
    needsBootstrap, completeBootstrap
  };
})();
