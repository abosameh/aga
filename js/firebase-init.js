/* ============================================================
 * firebase-init.js — Firebase initialization (modular SDK)
 * ------------------------------------------------------------
 * Web: dynamic-imports the pinned modular SDK from the CDN.
 * Electron: the preload SQLite shim (window.aga.isDesktop) is
 * wrapped in a modular-shaped adapter, so renderer code is
 * identical in both builds. No compat scripts are needed.
 *
 * Usage: const sdk = await FirebaseInit.ready();
 *   sdk = { app, auth, db, A, F, App } or null when unavailable
 *   (not configured, or CDN unreachable → local mode).
 * ============================================================ */

const FirebaseInit = (() => {
  const SDK_VERSION = '12.19.0';
  const CDN = `https://www.gstatic.com/firebasejs/${SDK_VERSION}`;
  let sdkPromise = null;
  let sdk = null;

  const isElectron = () =>
    typeof window !== 'undefined' && !!(window.aga && window.aga.isDesktop) &&
    typeof firebase !== 'undefined';

  function isConfigured() {
    return !!FIREBASE_CONFIG && !!FIREBASE_CONFIG.apiKey;
  }

  /* Modular-shaped adapter over the Electron compat shim. */
  function shimSdk() {
    const fb = firebase;
    const app = fb.initializeApp(FIREBASE_CONFIG);
    const auth = app.auth();
    const db = app.firestore();
    const wrapSnap = snap => ({
      id: snap.id,
      exists: () => !!snap.exists,
      data: () => snap.data()
    });
    const A = {
      initializeApp: (cfg, name) => fb.initializeApp(cfg, name),
      deleteApp: a => a.delete(),
      getAuth: a => (a ? a.auth() : auth),
      onAuthStateChanged: (au, cb) => au.onAuthStateChanged(cb),
      signInWithEmailAndPassword: (au, email, pw) => au.signInWithEmailAndPassword(email, pw),
      createUserWithEmailAndPassword: (au, email, pw) => au.createUserWithEmailAndPassword(email, pw),
      signOut: au => au.signOut(),
      updateProfile: (u, profile) => u.updateProfile(profile),
      updatePassword: (u, pw) => u.updatePassword(pw),
      reauthenticateWithCredential: (u, cred) => u.reauthenticateWithCredential(cred),
      EmailAuthProvider: fb.auth.EmailAuthProvider
    };
    const F = {
      getFirestore: () => db,
      collection: (d, name) => d.collection(name),
      doc: (parent, name, id) => (id === undefined ? parent.doc(name) : parent.collection(name).doc(id)),
      getDoc: async ref => wrapSnap(await ref.get()),
      getDocServer: async ref => wrapSnap(await ref.get({ source: 'server' })),
      getDocsServer: async q => { const snap = await q.get({ source: 'server' }); return { docs: snap.docs.map(wrapSnap), size: snap.size }; },
      setDoc: (ref, data, opts) => ref.set(data, opts),
      updateDoc: (ref, data) => ref.update(data),
      deleteDoc: ref => ref.delete(),
      writeBatch: d => { const b = d.batch(); return { set: (ref, data) => b.set(ref, data), commit: () => b.commit() }; },
      addDoc: (colRef, data) => colRef.add(data),
      query: (colRef, ...conds) => {
        conds.forEach(c => {
          if (c.__where) colRef.where(c.__where[0], c.__where[1], c.__where[2]);
          if (c.__orderBy) colRef.orderBy(c.__orderBy[0], c.__orderBy[1]);
          if (c.__limit !== undefined) colRef.limit(c.__limit);
        });
        return colRef;
      },
      where: (field, op, value) => ({ __where: [field, op, value] }),
      orderBy: (field, dir) => ({ __orderBy: [field, dir] }),
      limit: n => ({ __limit: n }),
      getDocs: async q => {
        const r = await q.get();
        return { docs: r.docs.map(wrapSnap), size: r.size };
      },
      serverTimestamp: () => fb.firestore.FieldValue.serverTimestamp(),
      Timestamp: fb.firestore.Timestamp
    };
    return { app, auth, db, A, F, App: A };
  }

  async function loadSdk() {
    if (!isConfigured()) return null;
    try {
      if (isElectron()) {
        sdk = shimSdk();
        return sdk;
      }
      const imports = Promise.all([
        import(`${CDN}/firebase-app.js`),
        import(`${CDN}/firebase-auth.js`),
        import(`${CDN}/firebase-firestore.js`)
      ]);
      /* Bounded: a stalled CDN import must fall back to local mode,
       * never leave the page on an endless loading spinner. */
      const timeout = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('firebase sdk import timeout')), 10000));
      const [appMod, authMod, fsMod] = await Promise.race([imports, timeout]);
      const app = appMod.initializeApp(FIREBASE_CONFIG);
      sdk = {
        app,
        auth: authMod.getAuth(app),
        db: fsMod.getFirestore(app),
        A: authMod,
        F: fsMod,
        App: appMod
      };
      return sdk;
    } catch (e) {
      sdk = null;
      return null;
    }
  }

  function ready() {
    if (!sdkPromise) sdkPromise = loadSdk();
    return sdkPromise;
  }

  /* Resolve the signed-in user (or null) once auth state settles. */
  async function currentUser() {
    const s = await ready();
    if (!s) return null;
    return new Promise(resolve => {
      const unsub = s.A.onAuthStateChanged(s.auth, user => {
        unsub();
        resolve(user || null);
      });
    });
  }

  return {
    ready,
    currentUser,
    isConfigured,
    isElectron,
    /* Legacy sync getters — only meaningful after ready() resolves. */
    init: () => (sdk ? sdk.app : null),
    auth: () => (sdk ? sdk.auth : null),
    firestore: () => (sdk ? sdk.db : null),
    serverTimestamp: () => (sdk ? sdk.F.serverTimestamp() : null),
    timestampFromDate: d => (sdk ? sdk.F.Timestamp.fromDate(d) : d),
    SDK_VERSION
  };
})();
