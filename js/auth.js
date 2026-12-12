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
    return perms;
  }

  function emptyPerms() {
    const perms = {};
    SHEETS.forEach(s => {
      perms[s.id] = {};
      PERMISSIONS.forEach(p => { perms[s.id][p] = false; });
    });
    return perms;
  }

  async function currentProfile() {
    if (!FirebaseInit.isConfigured()) {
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
    if (profile.role === 'admin' || profile.isGuest) return true;
    return !!(profile.permissions && profile.permissions[sheetId] && profile.permissions[sheetId][perm]);
  }

  /* Check all five sheets; returns a map like { page1: true, ... } */
  function sheetAccess(profile) {
    const map = {};
    SHEETS.forEach(s => {
      map[s.id] = profile && (profile.role === 'admin' || profile.isGuest)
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

  return { PERMISSIONS, guestUser, fullPerms, emptyPerms, currentProfile, can, sheetAccess, guardBootstrap };
})();
