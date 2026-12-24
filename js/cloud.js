/* ============================================================
 * cloud.js — Firestore data access layer (modular SDK)
 * ------------------------------------------------------------
 * Mirrors the Storage API (js/storage.js).
 * Three logical "databases" = three collections:
 *   - users   : user accounts + roles + permissions
 *   - grids   : per-sheet, per-period grid snapshots
 *   - reports : saved invoice reports (searchable, downloadable)
 *
 * Guarded by FirebaseInit.ready() — every function is a no-op
 * returning null/[]/false when Firebase is unavailable (local
 * mode or CDN unreachable), awaited internally.
 * ============================================================ */

const Cloud = (() => {
  /* ---------------- users ---------------- */

  async function getCurrentUser() {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return null;
    return new Promise(resolve => {
      const unsub = sdk.A.onAuthStateChanged(sdk.auth, user => {
        unsub();
        resolve(user || null);
      });
    });
  }

  async function getUserDoc(uid) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return null;
    try {
      const snap = await sdk.F.getDoc(sdk.F.doc(sdk.db, 'users', uid));
      return snap.exists() ? { uid, ...normalizeProfile(snap.data()) } : null;
    } catch (e) {
      return null;
    }
  }

  async function listUsers() {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return [];
    try {
      const snap = await sdk.F.getDocs(sdk.F.collection(sdk.db, 'users'));
      return snap.docs.map(d => ({ uid: d.id, ...normalizeProfile(d.data()) }));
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
    const sdk = await FirebaseInit.ready();
    if (!sdk) return false;
    try {
      await sdk.F.updateDoc(sdk.F.doc(sdk.db, 'users', uid), patch);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- grids ---------------- */

  async function listGrids() {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return [];
    try {
      const q = sdk.F.query(sdk.F.collection(sdk.db, 'grids'), sdk.F.orderBy('updatedAt', 'desc'));
      const snap = await sdk.F.getDocs(q);
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      return [];
    }
  }

  async function listGridsWithStatus() {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return { docs: [], fetched: false };
    try {
      const q = sdk.F.query(sdk.F.collection(sdk.db, 'grids'), sdk.F.orderBy('updatedAt', 'desc'));
      const fetchDocs = sdk.F.getDocsServer || sdk.F.getDocsFromServer || sdk.F.getDocs;
      const snap = await fetchDocs(q);
      return { docs: snap.docs.map(d => ({ id: d.id, ...d.data() })), fetched: true };
    } catch (e) {
      return { docs: [], fetched: false };
    }
  }

  async function getGrid(sheetId, periodKey) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return null;
    try {
      const fetchDoc = sdk.F.getDocServer || sdk.F.getDocFromServer || sdk.F.getDoc;
      const snap = await fetchDoc(sdk.F.doc(sdk.db, 'grids', docId(periodKey)));
      return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    } catch (e) {
      return null;
    }
  }

  async function getGridWithStatus(sheetId, periodKey) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return { rec: null, fetched: false };
    try {
      const fetchDoc = sdk.F.getDocServer || sdk.F.getDocFromServer || sdk.F.getDoc;
      const snap = await fetchDoc(sdk.F.doc(sdk.db, 'grids', docId(periodKey)));
      return { rec: snap.exists() ? { id: snap.id, ...snap.data() } : null, fetched: true };
    } catch (e) {
      return { rec: null, fetched: false };
    }
  }

  async function saveGrid(sheetId, periodKey, data) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return false;
    try {
      await sdk.F.setDoc(sdk.F.doc(sdk.db, 'grids', docId(periodKey)), {
        sheetId: sheetIdOf(periodKey),
        periodKey,
        cells: data.cells || data,
        _meta: data._meta || {},
        updatedAt: sdk.F.serverTimestamp()
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  async function saveGridsBatch(items) {
    const sdk = await FirebaseInit.ready();
    if (!sdk || !items.length || typeof sdk.F.writeBatch !== 'function') return false;
    try {
      const batch = sdk.F.writeBatch(sdk.db);
      items.forEach(({ periodKey, cells, _meta }) => {
        batch.set(sdk.F.doc(sdk.db, 'grids', docId(periodKey)), {
          sheetId: sheetIdOf(periodKey),
          periodKey,
          cells: cells || {},
          _meta: _meta || {},
          updatedAt: sdk.F.serverTimestamp()
        });
      });
      await batch.commit();
      return true;
    } catch (e) {
      return false;
    }
  }

  async function deleteGrid(id) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return false;
    try {
      await sdk.F.deleteDoc(sdk.F.doc(sdk.db, 'grids', id));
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
    const sdk = await FirebaseInit.ready();
    if (!sdk) return [];
    try {
      const q = sdk.F.query(sdk.F.collection(sdk.db, 'reports'), sdk.F.orderBy('createdAt', 'desc'), sdk.F.limit(limit));
      const snap = await sdk.F.getDocs(q);
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      return [];
    }
  }

  async function listReportsWithStatus(limit = 200) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return { docs: [], fetched: false };
    try {
      const q = sdk.F.query(sdk.F.collection(sdk.db, 'reports'), sdk.F.orderBy('createdAt', 'desc'), sdk.F.limit(limit));
      const fetchDocs = sdk.F.getDocsServer || sdk.F.getDocsFromServer || sdk.F.getDocs;
      const snap = await fetchDocs(q);
      return { docs: snap.docs.map(d => ({ id: d.id, ...d.data() })), fetched: true };
    } catch (e) {
      return { docs: [], fetched: false };
    }
  }

  async function listMessages(limit = 200) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return [];
    try {
      const q = sdk.F.query(sdk.F.collection(sdk.db, 'messages'), sdk.F.orderBy('createdAt', 'desc'), sdk.F.limit(limit));
      const snap = await sdk.F.getDocs(q);
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      return [];
    }
  }

  async function deleteMessage(id) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return false;
    try {
      await sdk.F.deleteDoc(sdk.F.doc(sdk.db, 'messages', id));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- daily forms (page8 snapshots) ---------------- */

  async function listDailyForms() {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return [];
    try {
      const q = sdk.F.query(sdk.F.collection(sdk.db, 'dailyForms'), sdk.F.orderBy('dateKey', 'desc'));
      const fetchDocs = sdk.F.getDocsServer || sdk.F.getDocsFromServer || sdk.F.getDocs;
      const snap = await fetchDocs(q);
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      return [];
    }
  }

  async function getDailyForm(id) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return null;
    try {
      const fetchDoc = sdk.F.getDocServer || sdk.F.getDocFromServer || sdk.F.getDoc;
      const snap = await fetchDoc(sdk.F.doc(sdk.db, 'dailyForms', id));
      return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    } catch (e) {
      return null;
    }
  }

  function withTimeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
    ]);
  }

  function encodeFsValue(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(encodeFsValue) } };
    const fields = {};
    Object.entries(v).forEach(([k, val]) => { fields[k] = encodeFsValue(val); });
    return { mapValue: { fields } };
  }

  async function savePublicReport(data) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return { ok: false, error: 'SDK غير متاح' };
    const payload = { ...data, updatedAt: new Date().toISOString() };
    const user = sdk.auth && sdk.auth.currentUser;
    if (user && typeof user.getIdToken === 'function') {
      try {
        const idToken = await withTimeout(user.getIdToken(), 10000);
        const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/system/publicReport`;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 20000);
        const resp = await fetch(url, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields: encodeFsValue(payload).mapValue.fields }),
          signal: ctrl.signal
        });
        clearTimeout(timer);
        if (resp.ok) return { ok: true };
        const bodyText = await resp.text().catch(() => '');
        return { ok: false, error: `HTTP ${resp.status} ${bodyText.slice(0, 250)}` };
      } catch (e) {
        return { ok: false, error: String(e && e.message || e).slice(0, 250) };
      }
    }
    try {
      await withTimeout(sdk.F.setDoc(sdk.F.doc(sdk.db, 'system', 'publicReport'), {
        ...data,
        updatedAt: sdk.F.serverTimestamp()
      }), 20000);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e).slice(0, 250) };
    }
  }

  async function getPublicReport() {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return null;
    try {
      const fetchDoc = sdk.F.getDocServer || sdk.F.getDocFromServer || sdk.F.getDoc;
      const snap = await withTimeout(fetchDoc(sdk.F.doc(sdk.db, 'system', 'publicReport')), 10000);
      return snap.exists() ? snap.data() : null;
    } catch (e) {
      return null;
    }
  }

  async function saveDeepReport(data) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return { ok: false, error: 'SDK غير متاح' };
    const payload = { ...data, updatedAt: new Date().toISOString() };
    const user = sdk.auth && sdk.auth.currentUser;
    if (user && typeof user.getIdToken === 'function') {
      try {
        const idToken = await withTimeout(user.getIdToken(), 10000);
        const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/system/deepReport`;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 20000);
        const resp = await fetch(url, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields: encodeFsValue(payload).mapValue.fields }),
          signal: ctrl.signal
        });
        clearTimeout(timer);
        if (resp.ok) return { ok: true };
        const bodyText = await resp.text().catch(() => '');
        return { ok: false, error: `HTTP ${resp.status} ${bodyText.slice(0, 250)}` };
      } catch (e) {
        return { ok: false, error: String(e && e.message || e).slice(0, 250) };
      }
    }
    try {
      await withTimeout(sdk.F.setDoc(sdk.F.doc(sdk.db, 'system', 'deepReport'), {
        ...data,
        updatedAt: sdk.F.serverTimestamp()
      }), 20000);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e).slice(0, 250) };
    }
  }

  async function getDeepReport() {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return null;
    try {
      const fetchDoc = sdk.F.getDocServer || sdk.F.getDocFromServer || sdk.F.getDoc;
      const snap = await withTimeout(fetchDoc(sdk.F.doc(sdk.db, 'system', 'deepReport')), 10000);
      return snap.exists() ? snap.data() : null;
    } catch (e) {
      return null;
    }
  }

  async function saveDailyForm(id, data) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return false;
    try {
      await sdk.F.setDoc(sdk.F.doc(sdk.db, 'dailyForms', id), data);
      return true;
    } catch (e) {
      return false;
    }
  }

  async function deleteDailyForm(id) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return false;
    try {
      await sdk.F.deleteDoc(sdk.F.doc(sdk.db, 'dailyForms', id));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- daily form requests (page9 submissions, pending approval) ---------------- */

  async function saveDailyFormRequest(data) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return null;
    try {
      const id = `${data.uid}_${data.dateKey}`;
      await sdk.F.setDoc(sdk.F.doc(sdk.db, 'dailyFormRequests', id), {
        ...data, status: 'pending', createdAt: sdk.F.serverTimestamp()
      });
      return id;
    } catch (e) {
      return null;
    }
  }

  async function listDailyFormRequests(limit = 200) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return [];
    try {
      const q = sdk.F.query(sdk.F.collection(sdk.db, 'dailyFormRequests'), sdk.F.orderBy('dateKey', 'desc'), sdk.F.limit(limit));
      const snap = await sdk.F.getDocs(q);
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      return [];
    }
  }

  async function getDailyFormRequest(id) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return null;
    try {
      const snap = await sdk.F.getDoc(sdk.F.doc(sdk.db, 'dailyFormRequests', id));
      return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    } catch (e) {
      return null;
    }
  }

  async function deleteDailyFormRequest(id) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return false;
    try {
      await sdk.F.deleteDoc(sdk.F.doc(sdk.db, 'dailyFormRequests', id));
      return true;
    } catch (e) {
      return false;
    }
  }

  async function setDailyFormRequestStatus(id, status) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return false;
    try {
      await sdk.F.updateDoc(sdk.F.doc(sdk.db, 'dailyFormRequests', id), {
        status, reviewedAt: sdk.F.serverTimestamp()
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  async function approveDailyFormRequest(req) {
    const sdk = await FirebaseInit.ready();
    if (!sdk || !req || !req.dateKey) return false;
    try {
      await saveDailyForm('page8_' + req.dateKey, {
        dateKey: req.dateKey, year: req.year, month: req.month, day: req.day,
        weekday: req.weekday, cells: req.cells || {}, uid: req.uid,
        userName: req.userName || '', cellsCount: req.cellsCount || 0,
        updatedAt: sdk.F.serverTimestamp()
      });
      return await setDailyFormRequestStatus(req.id, 'approved');
    } catch (e) {
      return false;
    }
  }

  /* ---------------- backup / restore (admin) ---------------- */

  const BACKUP_COLLECTIONS = ['grids', 'reports', 'dailyForms', 'dailyFormRequests', 'users', 'messages'];
  const ALLOWED_IMPORT_COLLECTIONS = new Set(BACKUP_COLLECTIONS); // 'system' excluded — bootstrap state must not be importable

  function packValue(v) {
    if (v && typeof v.toDate === 'function') return { __type: 'timestamp', value: v.toDate().toISOString() };
    return v;
  }

  function unpackValue(sdk, v) {
    if (v && v.__type === 'timestamp' && v.value) return sdk.F.Timestamp.fromDate(new Date(v.value));
    return v;
  }

  function mapData(data, fn) {
    const out = {};
    Object.entries(data || {}).forEach(([k, v]) => { out[k] = fn(v); });
    return out;
  }

  async function exportAll() {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return null;
    const collections = {};
    const errors = {};
    for (const name of BACKUP_COLLECTIONS) {
      try {
        const snap = await sdk.F.getDocs(sdk.F.collection(sdk.db, name));
        collections[name] = snap.docs.map(d => ({ id: d.id, data: mapData(d.data(), packValue) }));
      } catch (e) {
        collections[name] = [];
        errors[name] = (e && e.message) || String(e);
      }
    }
    /* system is a fixed doc, not a listable collection under the rules */
    try {
      const sys = await sdk.F.getDoc(sdk.F.doc(sdk.db, 'system', 'status'));
      collections.system = sys.exists() ? [{ id: sys.id, data: mapData(sys.data(), packValue) }] : [];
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
    const sdk = await FirebaseInit.ready();
    if (!sdk) return { ok: false, error: 'الوضع المحلي' };
    if (!payload || !payload.collections) return { ok: false, error: 'ملف نسخة احتياطية غير صالح' };
    const counts = {};
    for (const [name, docs] of Object.entries(payload.collections)) {
      if (!ALLOWED_IMPORT_COLLECTIONS.has(name) || !Array.isArray(docs)) continue;
      let n = 0;
      for (const entry of docs) {
        const data = mapData(entry.data || {}, v => unpackValue(sdk, v));
        if (entry.id) await sdk.F.setDoc(sdk.F.doc(sdk.db, name, entry.id), data, { merge: true });
        else await sdk.F.addDoc(sdk.F.collection(sdk.db, name), data);
        n++;
      }
      counts[name] = n;
    }
    return { ok: true, counts };
  }

  async function saveReport(payload) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return null;
    try {
      const ref = await sdk.F.addDoc(sdk.F.collection(sdk.db, 'reports'), {
        ...payload,
        createdAt: sdk.F.serverTimestamp()
      });
      return ref.id;
    } catch (e) {
      return null;
    }
  }

  async function deleteReport(id) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return false;
    try {
      await sdk.F.deleteDoc(sdk.F.doc(sdk.db, 'reports', id));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- messages (contact form) ---------------- */

  async function saveMessage(payload) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return false;
    try {
      await sdk.F.addDoc(sdk.F.collection(sdk.db, 'messages'), {
        name: String(payload.name || '').slice(0, 120),
        email: String(payload.email || '').slice(0, 160),
        message: String(payload.message || '').slice(0, 2000),
        createdAt: sdk.F.serverTimestamp()
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- bootstrap (first admin) ---------------- */

  /* True when no admin exists yet (system/status.hasAdmin != true) */
  async function needsBootstrap() {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return false;
    try {
      const snap = await sdk.F.getDoc(sdk.F.doc(sdk.db, 'system', 'status'));
      return !(snap.exists() && snap.data().hasAdmin === true);
    } catch (e) {
      return false;
    }
  }

  /* Creates the first admin: auth account + users doc + status flag.
   * Caller must be signed out or signed in; the account is created
   * on the primary app (setup page is pre-login by design). */
  async function completeBootstrap({ name, email, password, permissions }) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return { ok: false, error: 'الوضع المحلي — لا يمكن إنشاء حساب' };
    try {
      const cred = await sdk.A.createUserWithEmailAndPassword(sdk.auth, email, password);
      await sdk.A.updateProfile(cred.user, { displayName: name });
      await sdk.F.setDoc(sdk.F.doc(sdk.db, 'users', cred.user.uid), {
        uid: cred.user.uid,
        name,
        email,
        role: 'admin',
        status: 'active',
        permissions: permissions || {},
        createdAt: sdk.F.serverTimestamp()
      });
      await sdk.F.setDoc(sdk.F.doc(sdk.db, 'system', 'status'), {
        hasAdmin: true,
        createdAt: sdk.F.serverTimestamp()
      });
      return { ok: true, uid: cred.user.uid };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل إنشاء الحساب' };
    }
  }

  return {
    getCurrentUser, getUserDoc, listUsers, updateUser,
    getGrid, getGridWithStatus, saveGrid, saveGridsBatch, listGrids, listGridsWithStatus, deleteGrid,
    listReports, listReportsWithStatus, saveReport, deleteReport,
    saveMessage, listMessages, deleteMessage,
    listDailyForms, getDailyForm, saveDailyForm, deleteDailyForm,
    saveDailyFormRequest, listDailyFormRequests, getDailyFormRequest, deleteDailyFormRequest, approveDailyFormRequest, setDailyFormRequestStatus,
    savePublicReport, getPublicReport, saveDeepReport, getDeepReport,
    exportAll, importAll,
    needsBootstrap, completeBootstrap
  };
})();
