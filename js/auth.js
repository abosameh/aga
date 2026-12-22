/* ============================================================
 * auth.js — Authentication helper for the whole app
 * ------------------------------------------------------------
 *   - watches the session
 *   - loads the current user's profile (role + permissions)
 *   - gate(currentUser, sheetId): checks permission for a page
 *   - returns local "guest" mode when Firebase is off
 * ============================================================ */

const Auth = (() => {
  const PERMISSIONS = ['create', 'read', 'update', 'delete', 'save', 'search'];

  function guestUser() {
    return { uid: 'local', name: 'مستخدم محلي', role: 'admin', isGuest: true };
  }

  /* full permission set for a sheet (used for admins and guests) */
  function fullPerms() {
    const perms = {};
    SHEETS.forEach(s => {
      perms[s.id] = {};
      PERMISSIONS.forEach(p => { perms[s.id][p] = true; });
    });
    perms.page9 = {};
    PERMISSIONS.forEach(p => { perms.page9[p] = true; });
    return perms;
  }

  function emptyPerms() {
    const perms = {};
    SHEETS.forEach(s => {
      perms[s.id] = {};
      PERMISSIONS.forEach(p => { perms[s.id][p] = false; });
    });
    perms.page9 = {};
    PERMISSIONS.forEach(p => { perms.page9[p] = false; });
    return perms;
  }

  async function currentProfile() {
    if (!(await FirebaseInit.ready())) {
      return { ...guestUser(), permissions: fullPerms() };
    }
    const fbUser = await Cloud.getCurrentUser();
    if (!fbUser) return null;
    const doc = await Cloud.getUserDoc(fbUser.uid);
    if (!doc) return null;
    return { ...fbUser, ...doc, isGuest: false };
  }

  /* Check one permission for one sheet */
  function can(profile, sheetId, perm) {
    if (!profile) return false;
    if (profile.isGuest) return true;
    if (profile.role === 'admin' && profile.status === 'active') return true;
    if (profile.status !== 'active') return false;
    return !!(profile.permissions && profile.permissions[sheetId] && profile.permissions[sheetId][perm]);
  }

  /* Check all five sheets; returns a map like { page1: true, ... } */
  function sheetAccess(profile) {
    const map = {};
    SHEETS.forEach(s => {
      map[s.id] = profile && (profile.role === 'admin' && profile.status === 'active' || profile.isGuest)
        ? { all: true }
        : (profile && profile.permissions ? profile.permissions[s.id] || {} : {});
    });
    return map;
  }

  /* Redirect to the first-admin setup screen when no admin exists.
   * Returns true when the caller should stop (a redirect happened). */
  async function guardBootstrap() {
    if (!FirebaseInit.isConfigured()) return false;
    if (await Cloud.needsBootstrap()) {
      window.location.href = 'setup.html';
      return true;
    }
    return false;
  }

  /* Change the signed-in user's password (re-authenticate first). */
  async function changePassword(currentPwd, newPwd) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) return { ok: false, error: 'الوضع المحلي — لا كلمات مرور' };
    const user = sdk.auth.currentUser;
    if (!user) return { ok: false, error: 'غير مسجل الدخول' };
    try {
      const cred = sdk.A.EmailAuthProvider.credential(user.email, currentPwd);
      await sdk.A.reauthenticateWithCredential(user, cred);
      await sdk.A.updatePassword(user, newPwd);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.code === 'auth/wrong-password' ? 'كلمة المرور الحالية غير صحيحة' : (e.message || 'فشل التغيير') };
    }
  }

  async function signOut() {
    const sdk = await FirebaseInit.ready();
    if (sdk) await sdk.A.signOut(sdk.auth);
  }

  /* Create an auth user without signing the admin out (secondary app).
   * Returns the new user's uid/email; throws on failure. The caller
   * writes the users/{uid} profile doc. */
  async function createUserAsAdmin(email, password, name) {
    const sdk = await FirebaseInit.ready();
    if (!sdk) throw new Error('الوضع المحلي — لا يمكن إنشاء حساب');
    const secondaryName = 'userCreator_' + Date.now();
    let secondaryApp = null;
    try {
      secondaryApp = sdk.App.initializeApp(FIREBASE_CONFIG, secondaryName);
      const secondaryAuth = sdk.A.getAuth(secondaryApp);
      const cred = await sdk.A.createUserWithEmailAndPassword(secondaryAuth, email, password);
      await sdk.A.updateProfile(cred.user, { displayName: name });
      return { uid: cred.user.uid, email: cred.user.email };
    } finally {
      if (secondaryApp) {
        try { await sdk.A.signOut(sdk.A.getAuth(secondaryApp)); } catch (_) {}
        try { await sdk.App.deleteApp(secondaryApp); } catch (_) {}
      }
    }
  }

  return { PERMISSIONS, guestUser, fullPerms, emptyPerms, currentProfile, can, sheetAccess, guardBootstrap, changePassword, signOut, createUserAsAdmin };
})();
