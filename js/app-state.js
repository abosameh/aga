/* ══════════════════════════════════════════════════════════════
   app-state.js — Unified period/month/year state
   Load BEFORE sheet-engine.js so all pages share one source.
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const now = new Date();
  const state = {
    period: 1,                       // 1 = 1..15, 2 = 16..end
    month: now.getMonth() + 1,       // 1..12
    year: now.getFullYear(),
    _subs: []
  };

  function emit() {
    state._subs.forEach(cb => {
      try { cb(state); } catch (e) { console.error('AppState subscriber:', e); }
    });
  }

  window.AppState = {
    get period() { return state.period; },
    get month()  { return state.month; },
    get year()   { return state.year; },

    /** Set any subset of {period, month, year} and notify subscribers. */
    set(patch) {
      let changed = false;
      if (patch.period !== undefined && patch.period !== state.period) {
        state.period = Number(patch.period) === 2 ? 2 : 1;
        changed = true;
      }
      if (patch.month !== undefined) {
        const m = Math.min(12, Math.max(1, Number(patch.month) || 1));
        if (m !== state.month) { state.month = m; changed = true; }
      }
      if (patch.year !== undefined) {
        const y = Number(patch.year) || state.year;
        if (y !== state.year) { state.year = y; changed = true; }
      }
      if (changed) emit();
    },

    /** Subscribe to changes. Returns an unsubscribe function. */
    onChange(cb) {
      state._subs.push(cb);
      return () => {
        const i = state._subs.indexOf(cb);
        if (i >= 0) state._subs.splice(i, 1);
      };
    },

    /** Compute { start, end } day numbers for the current period. */
    periodRange() {
      const end = state.period === 1
        ? 15
        : new Date(state.year, state.month, 0).getDate();
      return { start: state.period === 1 ? 1 : 16, end };
    },

    /** Human label: "من ١ إلى ١٥" or "من ١٦ إلى نهاية الشهر". */
    periodLabel() {
      return state.period === 1 ? 'من ١ إلى ١٥' : 'من ١٦ إلى نهاية الشهر';
    }
  };
})();
