'use strict';
/* ============================================================
 * preload.js — Firebase-compatible shim over the SQLite backend
 * ------------------------------------------------------------
 * The app is written against the Firebase compat API. In the desktop
 * build the real SDK is blocked (see main.js) and this shim provides
 * the subset the app uses — auth + firestore — backed by SQLite via
 * IPC. So the existing renderer code runs unchanged, fully offline.
 * ============================================================ */

const { ipcRenderer } = require('electron');

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

/* ---------------- timestamps ---------------- */
const TS_KEYS = ['createdAt', 'updatedAt', 'savedAt'];

function toTs(iso) {
  const d = new Date(iso);
  return { seconds: Math.floor(d.getTime() / 1000), nanoseconds: 0, __iso: iso, toDate: () => d };
}

function hydrate(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = (TS_KEYS.includes(k) && typeof v === 'string') ? toTs(v) : v;
  }
  return out;
}

function dehydrate(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v && typeof v === 'object' && v.__serverTimestamp) out[k] = new Date().toISOString();
    else if (v && typeof v === 'object' && typeof v.__iso === 'string') out[k] = v.__iso;
    else out[k] = v;
  }
  return out;
}

/* ---------------- firestore shim ---------------- */

const FieldValue = { serverTimestamp: () => ({ __serverTimestamp: true }) };
const Timestamp = { fromDate: (d) => toTs(d.toISOString()), now: () => toTs(new Date().toISOString()) };

function docRef(coll, id) {
  return {
    async get() {
      const data = await invoke('db:get', { coll, id });
      return { exists: data !== null && data !== undefined, id, data: () => (data == null ? undefined : hydrate(data)) };
    },
    async set(data, opts) {
      await invoke('db:set', { coll, id, data: dehydrate(data), merge: !!(opts && opts.merge) });
      return true;
    },
    async update(patch) { await invoke('db:update', { coll, id, patch: dehydrate(patch) }); return true; },
    async delete() { await invoke('db:delete', { coll, id }); return true; }
  };
}

function colRef(coll) {
  const q = { orderBy: null, dir: 'asc', limit: null, whereField: null, whereOp: null, whereValue: undefined };
  const api = {
    doc: (id) => docRef(coll, id),
    async get() {
      const rows = await invoke('db:list', { coll, orderBy: q.orderBy, dir: q.dir, limit: q.limit, whereField: q.whereField, whereOp: q.whereOp, whereValue: q.whereValue });
      return { docs: rows.map(r => ({ id: r.id, data: () => hydrate(r.data) })), size: rows.length };
    },
    async add(data) { const id = await invoke('db:add', { coll, data: dehydrate(data) }); return { id }; },
    orderBy(field, dir) { q.orderBy = field; q.dir = dir || 'asc'; return api; },
    limit(n) { q.limit = n; return api; },
    where(field, op, value) { q.whereField = field; q.whereOp = op; q.whereValue = value; return api; }
  };
  return api;
}

const firestoreInstance = () => ({
  collection: (c) => colRef(c),
  batch: () => {
    const ops = [];
    return {
      set: (ref, data, opts) => ops.push(() => ref.set(data, opts)),
      update: (ref, patch) => ops.push(() => ref.update(patch)),
      delete: (ref) => ops.push(() => ref.delete()),
      commit: async () => { for (const op of ops) await op(); return true; }
    };
  },
  FieldValue, Timestamp
});

/* ---------------- auth shim ---------------- */

function authFor(appName) {
  const sessionKey = appName === '[DEFAULT]' ? 'session_uid' : 'session_uid::' + appName;
  let currentUser = null;
  const listeners = new Set();

  async function loadSession() {
    const uid = await invoke('kv:get', sessionKey);
    if (!uid) { currentUser = null; return; }
    const cred = await invoke('auth:byUid', uid);
    if (!cred) { currentUser = null; return; }
    currentUser = {
      uid: cred.uid,
      email: cred.email,
      displayName: cred.displayName || '',
      async updateProfile({ displayName }) {
        await invoke('auth:setName', { uid: cred.uid, name: displayName || '' });
        cred.displayName = displayName || '';
        currentUser.displayName = displayName || '';
      },
      async updatePassword(newPassword) {
        await invoke('auth:setPassword', { uid: cred.uid, password: newPassword });
      },
      async reauthenticateWithCredential(credential) {
        const c = await invoke('auth:byUid', cred.uid);
        const ok = await invoke('auth:verify', { password: credential.password, hash: c.hash });
        if (!ok) { const e = new Error('wrong password'); e.code = 'auth/wrong-password'; throw e; }
      }
    };
  }

  function notify() { listeners.forEach(cb => { try { cb(currentUser); } catch (_) { /* ignore */ } }); }

  const instance = {
    get currentUser() { return currentUser; },
    onAuthStateChanged(cb) {
      listeners.add(cb);
      loadSession().then(() => cb(currentUser));
      return () => listeners.delete(cb);
    },
    async signInWithEmailAndPassword(email, password) {
      const cred = await invoke('auth:byEmail', email);
      if (!cred) { const e = new Error('not found'); e.code = 'auth/user-not-found'; throw e; }
      const ok = await invoke('auth:verify', { password, hash: cred.hash });
      if (!ok) { const e = new Error('wrong password'); e.code = 'auth/wrong-password'; throw e; }
      await invoke('kv:set', { k: sessionKey, v: cred.uid });
      await loadSession(); notify();
      return { user: currentUser };
    },
    async createUserWithEmailAndPassword(email, password) {
      const existing = await invoke('auth:byEmail', email);
      if (existing) { const e = new Error('in use'); e.code = 'auth/email-already-in-use'; throw e; }
      const cred = await invoke('auth:create', { email, password, name: '' });
      await invoke('kv:set', { k: sessionKey, v: cred.uid });
      await loadSession(); notify();
      return { user: currentUser };
    },
    async signOut() { await invoke('kv:del', sessionKey); currentUser = null; notify(); }
  };
  return instance;
}

/* ---------------- firebase facade ---------------- */

const authInstances = {};

function appAuth(appName) {
  if (!authInstances[appName]) authInstances[appName] = authFor(appName);
  return authInstances[appName];
}

const firebase = {
  apps: [],
  initializeApp(config, name) {
    const appName = name || '[DEFAULT]';
    const existing = firebase.apps.find(a => a.name === appName);
    if (existing) return existing;
    const app = {
      name: appName,
      auth: () => appAuth(appName),
      firestore: () => firestoreInstance(),
      async delete() { firebase.apps = firebase.apps.filter(a => a !== app); return true; }
    };
    firebase.apps.push(app);
    return app;
  },
  auth: Object.assign(() => appAuth('[DEFAULT]'), {
    EmailAuthProvider: { credential: (email, password) => ({ email, password }) }
  }),
  firestore: Object.assign(() => firestoreInstance(), { FieldValue, Timestamp })
};

if (typeof window !== 'undefined') {
  window.firebase = firebase;
  window.aga = Object.assign(window.aga || {}, { isDesktop: true, backend: 'sqlite' });
  window.electronAPI = {
    print: (options) => ipcRenderer.invoke('print', options),
    nvidiaVision: ({ base64, mimeType, apiKey }) => ipcRenderer.invoke('nvidia-vision', { base64, mimeType, apiKey })
  };
}
