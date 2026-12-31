/* ============================================================
 * storage.js — Storage abstraction layer
 * ============================================================
 * All persistence goes through this module. Today it stores
 * records in localStorage; the API mirrors what a Firestore
 * backend will need, so switching is a drop-in change:
 *
 *   - listRecords(sheetId)
 *   - getRecord(sheetId, periodKey)
 *   - saveRecord(sheetId, periodKey, data)
 *   - deleteRecord(sheetId, periodKey)
 *
 * When Firebase is wired (js/firebase.js), set STORAGE_MODE =
 * 'firebase' in config.js and implement these same functions.
 * ============================================================ */

const Storage = (() => {
  const KEY = 'aga_v2_meal_data';

  function readAll() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch (_) {
      return {};
    }
  }

  function writeAll(all) {
    try {
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch (_) {
      /* storage full / private mode — silently ignore */
    }
  }

  return {
    /* Record-level API (Firestore-shaped) */

    listRecords(sheetId) {
      const all = readAll();
      return Object.entries(all[sheetId] || {})
        .map(([key, record]) => ({ id: key, ...record }))
        .sort((a, b) => (a.periodKey || '').localeCompare(b.periodKey || ''));
    },

    getRecord(sheetId, periodKey) {
      const all = readAll();
      const record = all[sheetId]?.[periodKey];
      return record ? { id: periodKey, ...record } : null;
    },

    saveRecord(sheetId, periodKey, data) {
      const all = readAll();
      all[sheetId] = all[sheetId] || {};
      all[sheetId][periodKey] = {
        ...data,
        id: periodKey,
        sheetId,
        periodKey,
        savedAt: new Date().toISOString()
      };
      writeAll(all);
      return all[sheetId][periodKey];
    },

    deleteRecord(sheetId, periodKey) {
      const all = readAll();
      if (all[sheetId] && all[sheetId][periodKey]) {
        delete all[sheetId][periodKey];
        if (Object.keys(all[sheetId]).length === 0) delete all[sheetId];
        writeAll(all);
      }
      if (typeof addTombstone === 'function') addTombstone('grids', periodKey);
      return true;
    }
  };
})();
