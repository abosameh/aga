/* ============================================================
 * utils.js — Shared helpers (formatting, math, DOM, storage keys)
 * ============================================================ */

/** Parse a cell value into a number; garbage → 0. Arabic-Indic digits are normalized. */
function toNum(value) {
  const n = parseFloat(normalizeDigits(String(value)).replace(/[^0-9.\-]/g, ''));
  return Number.isNaN(n) ? 0 : n;
}

/** Format a number, dropping trailing zeros. */
function fmt(n) {
  return Number.isFinite(n) ? (Math.round(n * 100) / 100).toString() : '0';
}

/** Escape a value for safe interpolation into HTML text/attribute context. */
function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/** Normalize Arabic-Indic digits (٠١٢…) to Latin digits. */
function normalizeDigits(text) {
  return String(text)
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

/** Build a storage key like: page1_2026_12_P1 */
function buildPeriodKey(sheetId, year, month, period) {
  return `${sheetId}_${year}_${String(month).padStart(2, '0')}_P${period}`;
}

/** Current local date as { year, month }. */
function currentMonthYear() {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1
  };
}

/** Fill a <select> with months or years. Returns nothing. */
function populateSelect(select, options, selected) {
  select.innerHTML = '';
  options.forEach(value => {
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = String(value).padStart(2, '0');
    if (String(value) === String(selected)) option.selected = true;
    select.appendChild(option);
  });
}

/** Set text on an element if it exists. */
function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

/** Show a transient status message. */
function showStatus(message, kind) {
  const el = document.getElementById('status');
  if (!el) return;
  el.textContent = message;
  el.className = 'status' + (kind ? ' status-' + kind : '');
}

/** Day count of a given month/year. */
function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

/** Date range label for a period. */
function periodRangeLabel(year, month, period) {
  const start = period === 1 ? 1 : 16;
  const end = period === 1 ? 15 : daysInMonth(year, month);
  return `من ${start}/${month}/${year} إلى ${end}/${month}/${year}`;
}

/** Parse a periodKey like page1_2026_12_P1 → { year, month, period } or null. */
function parsePeriodKey(key) {
  const m = normalizeDigits(String(key || '')).match(/_(\d{4})_(\d{1,2})_P([12])$/);
  return m ? { year: Number(m[1]), month: Number(m[2]), period: Number(m[3]) } : null;
}

function periodOfReport(r) {
  const p = parsePeriodKey(r && r.periodKey) || parsePeriodKey(r && r.id);
  if (p) return p;
  const m = normalizeDigits(String((r && r.periodLabel) || '')).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? { year: Number(m[3]), month: Number(m[2]), period: Number(m[1]) >= 16 ? 2 : 1 }
    : { year: 0, month: 0, period: 0 };
}

/* ---------- delete tombstones (localStorage: aga_v2_tombstones) ----------
 * A tombstone records when a grid/report was deleted on this device so the
 * surviving copy in the other store (cloud vs local mirror) does not
 * resurrect it on load. A record re-saved after the tombstone wins by ts. */
function readTombstones() {
  try { return JSON.parse(localStorage.getItem('aga_v2_tombstones') || '{}'); } catch (_) { return {}; }
}
function addTombstone(kind, key) {
  if (!key) return;
  try {
    const all = readTombstones();
    all[kind] = all[kind] || {};
    all[kind][key] = new Date().toISOString();
    localStorage.setItem('aga_v2_tombstones', JSON.stringify(all));
  } catch (_) { /* storage unavailable */ }
}
function tombstoneTs(kind, key) {
  if (!key) return 0;
  const all = readTombstones();
  return timestampOf(all[kind] && all[kind][key]);
}
function isTombstoned(kind, key, recTs) {
  const t = tombstoneTs(kind, key);
  return t > 0 && t >= (recTs || 0);
}
function reportTombstoneKeyOf(rec) {
  if (!rec || !rec.periodKey) return null;
  return rec._invType ? `${rec.periodKey}_${rec._invType}` : String(rec.periodKey);
}
function isReportTombstoned(rec) {
  if (!rec) return false;
  const ts = timestampOf(rec.createdAt || rec.updatedAt || rec.savedAt);
  if (isTombstoned('reports', reportTombstoneKeyOf(rec), ts)) return true;
  return rec.id ? isTombstoned('reports', 'id:' + rec.id, ts) : false;
}

function timestampOf(v) {
  if (!v) return 0;
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (v.seconds) return v.seconds * 1000 + (v.nanoseconds ? v.nanoseconds / 1e6 : 0);
  const t = Date.parse(v);
  return Number.isNaN(t) ? 0 : t;
}

/** Newest period first; saving date only breaks ties within the same period. */
function compareReportsByPeriod(a, b) {
  const pa = periodOfReport(a), pb = periodOfReport(b);
  return (pb.year - pa.year) || (pb.month - pa.month) || (pb.period - pa.period) ||
    (timestampOf(b && b.createdAt) - timestampOf(a && a.createdAt));
}
