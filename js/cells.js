/* ============================================================
 * cells.js — unambiguous cell keys + legacy record upgrade
 * ------------------------------------------------------------
 * New format: C{col}_{row}  (1-based), plus _v: 2.
 * Old records used C{col}{row}, which collides (C118 = col 1
 * row 18 AND col 11 row 8). upgrade() decodes those records by
 * assigning each ambiguous key to its last writer.
 * ============================================================ */

const CellCodec = (() => {
  const VERSION = 2;
  const key = (col, row) => `C${col}_${row}`;

  function dims(sheet) {
    const totalCols = sheet.depts.reduce((s, d) => s + d.span, 0);
    const finalCol = sheet.depts.some(d => d.finalSum) ? totalCols : 0;
    return { totalCols, finalCol, dataRows: sheet.rows - 3, priceRow: sheet.rows - 1 };
  }

  function splits(k, totalCols) {
    if (typeof k !== 'string' || k[0] !== 'C') return [];
    const digits = k.slice(1);
    if (!/^\d+$/.test(digits)) return [];
    const out = [];
    for (let i = 1; i < digits.length; i++) {
      const a = digits.slice(0, i), b = digits.slice(i);
      if (a.length > 1 && a[0] === '0') continue;
      if (b.length > 1 && b[0] === '0') continue;
      const col = Number(a), row = Number(b);
      if (col >= 1 && col <= totalCols && row >= 1) out.push({ col, row });
    }
    return out;
  }

  function upgrade(cells, sheet) {
    if (!cells || cells._v === VERSION) return cells || {};
    const d = dims(sheet);
    const out = { _v: VERSION };
    for (let r = 1; r <= d.dataRows; r++) {
      if (cells[`date${r}`] !== undefined) out[`date${r}`] = cells[`date${r}`];
    }
    Object.keys(cells).forEach(k => {
      const parts = splits(k, d.totalCols);
      if (!parts.length) return;
      if (parts.some(p => p.row === d.priceRow)) return;
      const rows = parts.filter(p => p.row <= d.dataRows);
      if (!rows.length) return;
      const owner = rows.reduce((a, b) => (b.row > a.row ? b : a));
      if (owner.col === d.finalCol) return;
      out[key(owner.col, owner.row)] = cells[k];
    });
    if (Array.isArray(cells.price)) {
      out.price = cells.price.slice();
    } else {
      out.price = [];
      for (let c = 1; c <= d.totalCols; c++) {
        if (c === d.finalCol) { out.price.push(''); continue; }
        const v = cells[`C${c}${d.priceRow}`];
        out.price.push(v === undefined || v === null ? '' : v);
      }
    }
    return out;
  }

  function get(cells, col, row) {
    if (!cells) return '';
    const v = cells[key(col, row)];
    return v === undefined || v === null ? '' : v;
  }

  return { VERSION, key, upgrade, get };
})();
