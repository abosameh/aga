# Modular Firebase SDK migration plan

Status: Phase 1 + Phase 2 implemented (uncommitted, awaiting go-ahead). Phase 3 pending — Electron currently runs the Phase-2 modular code over a compat-shim adapter in `firebase-init.js`, so no native modular shim yet. Rules fix deployed separately (`firebase deploy --only firestore:rules`, 2026-12-15).

## Current state (compat SDK 10.12.0)

- 3 compat CDN scripts (`firebase-app/auth/firestore-compat.js`) on every HTML page (`index`, `auth`, `admin`, `setup`, `page1..7`) and in `pages/template{,-summary,-work}.html` (pages are generated — edit templates, regenerate).
- Facade: `js/firebase-init.js` (`initializeApp`, `auth()`, `firestore()`, `serverTimestamp()`, `currentUser()`), `js/cloud.js`, `js/auth.js` carry most usage.
- Direct global `firebase.*` leaks outside the facade:
  - `js/auth.js:83` `EmailAuthProvider.credential`, `user.reauthenticateWithCredential`, `user.updatePassword`
  - `js/cloud.js:188` `Timestamp.fromDate`
  - `firebase.auth().signOut()` in `js/sheet-engine.js:1043`, `js/summary-engine.js:125`, `js/work-engine.js:93`, `index.html:142`
  - `admin.html:702-721` secondary named app (`firebase.apps`, `initializeApp(cfg, name)`, `createUserWithEmailAndPassword`, `FieldValue.serverTimestamp`)
  - `auth.html` compat auth instance methods (`signInWithEmailAndPassword`, `onAuthStateChanged`, `signOut`)
- Firestore ops used: `collection().doc().get/set/update/delete`, `collection().add`, `orderBy().limit().get`, `set(data,{merge:true})`, `FieldValue.serverTimestamp()`, `Timestamp.fromDate()`.
- Electron: `electron/main.cjs` cancels all `gstatic.com/firebasejs/*` requests; `electron/preload.cjs` implements the whole compat surface over IPC/SQLite (`firebase.initializeApp/apps/auth/firestore/FieldValue`, auth methods). Renderer loads via `file://`.

## Phase 1 — absorb leaks into the facade (still compat, no behavior change)

- `Auth.signOut()`, `Auth.createUserAsAdmin(name,email,password)` (wraps admin.html secondary-app flow), `FirebaseInit.timestampFromDate(d)`.
- Replace every direct `firebase.*` outside `firebase-init.js`/`preload.cjs`.
- Done when: `grep -rn "firebase\." js/ *.html pages/` hits only `firebase-init.js` (+ config/docs).

## Phase 2 — web: modular SDK via CDN ES modules (no build step)

- New boot: classic `js/firebase-init.js` becomes an async loader:
  `const appMod = await import('https://www.gstatic.com/firebasejs/<pinned>/firebase-app.js')` (+ auth/firestore), then re-exposes the same facade. All pages already boot through async `AppBootstrap.init(...)`, so `await FirebaseInit.ready()` replaces sync `isConfigured()` checks (replace with `isConfigured()` = config present AND loader succeeded; guard bootstrap on `ready()`).
- `cloud.js` → modular: `doc/getDoc/setDoc/updateDoc/deleteDoc/addDoc/collection/query/orderBy/limit/getDocs`, `serverTimestamp()`, `Timestamp.fromDate()`.
- `auth.js`/`auth.html`/`admin.html` → modular function forms: `signInWithEmailAndPassword(auth,…)` (standalone fn), `onAuthStateChanged(auth,cb)`, `reauthenticateWithCredential(user, EmailAuthProvider.credential(…))`, `updatePassword(user,…)`, `createUserWithEmailAndPassword`, `updateProfile`, `signOut(auth)`. Named secondary app: modular `initializeApp(cfg,'secondary')` + `deleteApp()` after use.
- Remove the 3 compat `<script>` tags from templates + `index/auth/admin/setup.html`; `node scripts/generate-pages.js`; bump `sw.js` VERSION.
- CDN modules are cross-origin: SW does not precache them — first load still needs network, same as today (no offline regression on web; Electron unaffected, see Phase 3).
- Pin exact version at implementation time (12.x current); dynamic `import()` cannot use SRI — acceptable, same trust level as today's unpinned-effectively compat tags.

## Phase 3 — Electron: make modules loadable, port the shim

Blocker: Chromium blocks ES-module loading from `file://` (opaque origin). Recommended: custom `app://` protocol in `electron/main.cjs` (`protocol.handle('app', …)` serving the app dir, `win.loadURL('app://-/index.html')`) — modules then load same-origin, renderer code identical web/Electron. Fallback if protocol work slips: esbuild-bundle the renderer entry for the Electron build only.
- `preload.cjs`: implement the modular function surface over existing IPC (`db:*`, `auth:*` handlers in `main.cjs` unchanged): `initializeApp/getApp/deleteApp`, `getAuth/onAuthStateChanged/signInWithEmailAndPassword/createUserWithEmailAndPassword/signOut/updateProfile/reauthenticateWithCredential/updatePassword/EmailAuthProvider.credential`, `getFirestore/collection/doc/getDoc/setDoc/updateDoc/deleteDoc/addDoc/query/orderBy/limit/getDocs/serverTimestamp/Timestamp`.
- The Phase-2 loader detects the bridge (`window.__AGA_ELECTRON__` set by preload via `contextBridge`) and imports the local shim module instead of the CDN.

## Phase 4 (optional) — self-host SDK

Vendor the three modular ESM bundles under `js/vendor/` → SW-precacheable, fully offline web first-load, no CDN dependency. Cost: ~500 KB–1 MB in repo/`_site`. Decide after Phase 2.

## Verification

Done for Phase 1+2 (2026-12-15): `npm test` passes; headless Electron smoke (`/tmp/opencode/smoke-main.cjs`) — web mode: CDN modular SDK loads, `ready()` resolves, real `system/status` read OK; electron mode: shim adapter `saveGrid`+`getGrid` roundtrip and `listGrids` OK (caught+fixed a query-constraint translation bug in the adapter). Remaining: manual logged-in flows (login, save, admin create-user, password change) against web + Electron.

1. `npm test` (config/math).
2. Rules emulator suite (written for the rules fix; `/tmp/opencode/rules-test/test-rules.spec.js`, 29/29) — re-run via `firebase emulators:exec --only firestore,auth`.
3. Manual matrix: web local mode (empty config) all pages; web cloud mode: login, grid save/load per period, invoice save/list/delete, contact message → admin list, admin create-user, password change, backup export/import; offline reload after first load (SW); Electron: local login, grid+report save, admin user CRUD, restart persistence.

## Rollback / sequencing

- Phases 1–3 as separate commits (only on go-ahead). Compat→modular touches templates + 4 hand-written pages + 3 js files; revert is clean.
- Effort: Phase 1 ≈ 0.5 d, Phase 2 ≈ 1 d, Phase 3 ≈ 1–2 d (protocol + shim surface).

## Known pre-existing issue (not migration-caused)

`cloud.js listReports()` queries the whole `reports` collection; for non-admins the per-doc `search` rule cannot be proven for a bare collection query, so the list likely returns denied→`[]` for non-admin users today (admin branch works). Fix separately if non-admin invoice listing is required: add a `uid` field query (`where('uid','==',me)`) + a matching rule, or accept admin-only listing.
