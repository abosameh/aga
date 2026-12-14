/* ============================================================
 * work-engine.js — Live count grids + auto invoice for page1
 * ------------------------------------------------------------
 * Main grid: the 12 two-shift depts as columns, with two editable
 * rows (غداء / عشاء). A separate small table holds the exceptions
 * (عمال غاز: فطار/غداء/عشاء, and the فطار-only units). Below it all,
 * the «بيان فاتوره» (REPORTS.page1) recomputes live. No saving.
 * ============================================================ */

const WorkApp = (() => {
  const SHEET_ID = 'page1';
  const SHIFT = { shift1: 0, shift2: 1, shift3: 2, breakfast: 0, lunch: 1, dinner: 2 };

  let sheet = null;
  let profile = null;
  let deptOffset = [];
  let totalCols = 0;
  let finalSumCol = -1;
  let counts = [];
  let invoiceBody = null;
  let invoiceFoot = null;
  let invoiceData = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function reportRows() {
    let def = REPORTS[SHEET_ID];
    const seen = new Set();
    while (typeof def === 'string' && !seen.has(def)) { seen.add(def); def = REPORTS[def]; }
    return Array.isArray(def) ? def : [];
  }

  async function init() {
    sheet = SHEETS.find(s => s.id === SHEET_ID);
    if (!sheet) throw new Error('Unknown sheet: ' + SHEET_ID);

    if (await Auth.guardBootstrap()) return;
    const fbUser = FirebaseInit.isConfigured() ? await FirebaseInit.currentUser() : null;
    profile = await Auth.currentProfile();
    if (FirebaseInit.isConfigured() && !fbUser) {
      window.location.href = `auth.html?return=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    if (!Auth.can(profile, SHEET_ID, 'read')) {
      document.body.innerHTML = '<div style="text-align:center;padding:80px 20px;font-family:Cairo,sans-serif;direction:rtl"><h2 style="color:#c62828">غير مسموح لك بعرض هذه الصفحة</h2></div>';
      return;
    }

    const chip = document.getElementById('userChip');
    if (chip) chip.textContent = profile.name || (profile.isGuest ? 'وضع محلي' : '');
    const adminLink = document.getElementById('adminLink');
    if (adminLink) adminLink.style.display = (profile && profile.role === 'admin') ? '' : 'none';
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.style.display = FirebaseInit.isConfigured() && !profile.isGuest ? '' : 'none';
      logoutBtn.addEventListener('click', async () => {
        if (FirebaseInit.isConfigured() && !profile.isGuest) await firebase.auth().signOut();
        window.location.href = 'auth.html';
      });
    }
    document.getElementById('currentYear').textContent = new Date().getFullYear();

    deptOffset = [];
    totalCols = 0;
    sheet.depts.forEach(d => { deptOffset.push(totalCols); totalCols += d.span; });
    finalSumCol = sheet.depts.some(d => d.finalSum) ? totalCols - 1 : -1;
    counts = new Array(totalCols).fill(0);

    buildGrid();
    buildInvoice();
    refresh();
  }

  function sectionWithHeader(title) {
    const section = document.createElement('section');
    section.className = 'report';
    const head = document.createElement('div');
    head.className = 'report-header';
    head.innerHTML = `<h3>${esc(title)}</h3>`;
    section.appendChild(head);
    const body = document.createElement('div');
    body.className = 'report-body';
    section.appendChild(body);
    return { section, body };
  }

  function labelCell(text) {
    const td = document.createElement('td');
    td.className = 'lbl';
    td.textContent = text;
    return td;
  }

  function countCell(col) {
    const td = document.createElement('td');
    td.className = 'count-cell';
    td.contentEditable = 'true';
    td.spellcheck = false;
    td.dataset.col = String(col);
    td.addEventListener('input', () => onInput(td));
    td.addEventListener('blur', () => cleanCell(td));
    return td;
  }

  function buildGrid() {
    const wrap = document.getElementById('grid');
    wrap.replaceChildren();

    const twoShift = [];
    const gasDepts = [];
    const unitDepts = [];
    sheet.depts.forEach((d, di) => {
      if (d.finalSum) return;
      if (d.span === 2) twoShift.push({ name: d.name, offset: deptOffset[di] });
      else if (d.span >= 3) gasDepts.push({ name: d.name, offset: deptOffset[di] });
      else unitDepts.push({ name: d.name, offset: deptOffset[di] });
    });

    /* Main: two rows غداء / عشاء across the two-shift depts */
    const main = sectionWithHeader('أعداد الوجبات — ' + sheet.title);
    const mTable = document.createElement('table');
    mTable.className = 'paper-summary-table counts-editable';
    const mThead = document.createElement('thead');
    mThead.innerHTML = '<tr><th>الوجبة</th>' + twoShift.map(d => `<th>${esc(d.name)}</th>`).join('') + '</tr>';
    mTable.appendChild(mThead);
    const mBody = document.createElement('tbody');
    ['غداء', 'عشاء'].forEach((meal, mi) => {
      const tr = document.createElement('tr');
      tr.appendChild(labelCell(meal));
      twoShift.forEach(d => tr.appendChild(countCell(d.offset + mi)));
      mBody.appendChild(tr);
    });
    mTable.appendChild(mBody);
    main.body.appendChild(mTable);
    wrap.appendChild(main.section);

    /* عمال غاز — its own table (فطار / غداء / عشاء) */
    if (gasDepts.length) {
      const gas = sectionWithHeader('أعداد إضافية — عمال غاز');
      const gTable = document.createElement('table');
      gTable.className = 'paper-summary-table counts-editable';
      const gThead = document.createElement('thead');
      gThead.innerHTML = '<tr><th>البيان</th><th>فطار</th><th>غداء</th><th>عشاء</th></tr>';
      gTable.appendChild(gThead);
      const gBody = document.createElement('tbody');
      gasDepts.forEach(d => {
        const tr = document.createElement('tr');
        tr.appendChild(labelCell(d.name));
        for (let k = 0; k < 3; k++) tr.appendChild(countCell(d.offset + k));
        gBody.appendChild(tr);
      });
      gTable.appendChild(gBody);
      gas.body.appendChild(gTable);
      wrap.appendChild(gas.section);
    }

    /* Units — one row (فطار), one column per unit */
    if (unitDepts.length) {
      const units = sectionWithHeader('أعداد إضافية — وحدات (فطار)');
      const uTable = document.createElement('table');
      uTable.className = 'paper-summary-table counts-editable';
      const uThead = document.createElement('thead');
      uThead.innerHTML = '<tr><th>الوجبة</th>' + unitDepts.map(d => `<th>${esc(d.name)}</th>`).join('') + '</tr>';
      uTable.appendChild(uThead);
      const uBody = document.createElement('tbody');
      const tr = document.createElement('tr');
      tr.appendChild(labelCell('فطار'));
      unitDepts.forEach(d => tr.appendChild(countCell(d.offset)));
      uBody.appendChild(tr);
      uTable.appendChild(uBody);
      units.body.appendChild(uTable);
      wrap.appendChild(units.section);
    }
  }

  function onInput(td) {
    counts[Number(td.dataset.col)] = toNum(td.textContent);
    refresh();
  }

  function cleanCell(td) {
    const cleaned = normalizeDigits(td.textContent).replace(/[^\d.\-]/g, '');
    if (cleaned !== td.textContent) td.textContent = cleaned;
    counts[Number(td.dataset.col)] = toNum(td.textContent);
    refresh();
  }

  function refresh() {
    updateInvoice();
  }

  function buildInvoice() {
    const section = document.createElement('section');
    section.className = 'report';
    const head = document.createElement('div');
    head.className = 'report-header';
    head.innerHTML = `<h3>بيان فاتوره — ${esc(sheet.title)}</h3>
      <div class="report-controls">
        <button type="button" class="btn" data-print>🖨️ طباعة البيان</button>
      </div>`;
    section.appendChild(head);

    const body = document.createElement('div');
    body.className = 'report-body';
    const table = document.createElement('table');
    table.innerHTML = `<thead><tr>
        <th style="width:6%">م</th>
        <th class="col-name" style="width:52%">البيان</th>
        <th style="width:14%">الكمية</th>
        <th style="width:14%">السعر</th>
        <th style="width:14%">الإجمالي</th>
      </tr></thead>
      <tbody></tbody>
      <tfoot><tr>
        <td colspan="2" class="tf-label">إجمالي الفاتوره</td>
        <td class="inv-qty">0</td>
        <td>—</td>
        <td class="inv-grand tf-value">0</td>
      </tr></tfoot>`;
    body.appendChild(table);
    section.appendChild(body);
    head.querySelector('[data-print]').addEventListener('click', printInvoice);

    invoiceBody = table.querySelector('tbody');
    invoiceFoot = table.querySelector('tfoot');
    document.getElementById('invoice').replaceChildren(section);
  }

  function updateInvoice() {
    if (!invoiceBody) return;
    const rows = reportRows();
    let grandQty = 0, grandTotal = 0;
    const out = [];
    invoiceBody.replaceChildren();
    rows.forEach((r, i) => {
      let qty = 0;
      r.pairs.forEach(p => {
        const di = sheet.depts.findIndex(d => d.name === p.dept);
        const mi = SHIFT[p.shift];
        if (di >= 0 && mi !== undefined) {
          const col = deptOffset[di] + mi;
          if (col < totalCols) qty += counts[col] || 0;
        }
      });
      const total = qty * r.price;
      grandQty += qty; grandTotal += total;
      out.push({ label: r.label, qty, price: r.price, total });
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${i + 1}</td><td class="report-name">${esc(r.label)}</td><td>${qty}</td><td>${r.price}</td><td class="report-total">${total}</td>`;
      invoiceBody.appendChild(tr);
    });
    invoiceFoot.querySelector('.inv-qty').textContent = grandQty;
    invoiceFoot.querySelector('.inv-grand').textContent = grandTotal;
    invoiceData = { rows: out, grandTotal };
  }

  function printInvoice() {
    if (!invoiceData) return;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>فاتوره ${esc(sheet.title)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial; direction: rtl; margin: 0; padding: 0; color: #000; font-size: 10pt; }
  .head { text-align: center; margin-bottom: 10px; }
  .head .org-name { font-size: 15pt; font-weight: 800; color: #0d47a1; }
  h2 { text-align: center; font-size: 12pt; margin: 0 0 12px; color: #0d47a1; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #999; padding: 5px 8px; text-align: center; }
  th { background: #e3ecf7; color: #0d47a1; font-weight: bold; }
  td.name { text-align: right; font-weight: bold; }
  td.total { background: #e8f5e9; font-weight: bold; color: #1b5e20; }
  tfoot td { background: #d9e2f3; font-weight: bold; font-size: 11pt; }
  .signatures { display: flex; justify-content: space-between; margin-top: 40px; }
  .signatures div { font-size: 10pt; }
  .note { text-align: center; font-size: 8pt; color: #666; margin-top: 14px; }
</style></head><body></body></html>`);

    const head = w.document.createElement('div');
    head.className = 'head';
    head.innerHTML = `<div class="org-name">${APP_CONFIG.invoiceOrgName}</div>`;
    w.document.body.appendChild(head);

    const h2 = w.document.createElement('h2');
    h2.textContent = `فاتوره ${sheet.title.replace('جدول تفريغ وجبات', 'وجبات')}`;
    w.document.body.appendChild(h2);

    const table = w.document.createElement('table');
    table.innerHTML = '<thead><tr><th>م</th><th class="name">البيان</th><th>الكمية</th><th>السعر</th><th class="total">الإجمالي</th></tr></thead>';
    const tbody = w.document.createElement('tbody');
    invoiceData.rows.forEach((r, i) => {
      const tr = w.document.createElement('tr');
      tr.innerHTML = `<td>${i + 1}</td><td class="name">${esc(r.label)}</td><td>${r.qty}</td><td>${r.price}</td><td class="total">${r.total}</td>`;
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    const tfoot = w.document.createElement('tfoot');
    tfoot.innerHTML = `<tr><td colspan="4">إجمالي الفاتوره</td><td>${invoiceData.grandTotal}</td></tr>`;
    table.appendChild(tfoot);
    w.document.body.appendChild(table);

    const sigs = w.document.createElement('div');
    sigs.className = 'signatures';
    ['مسؤول التغذية', 'المدير المالي', 'مدير المستشفى'].forEach(role => {
      const d = w.document.createElement('div');
      d.innerHTML = `<strong>${role}</strong>: ____________`;
      sigs.appendChild(d);
    });
    w.document.body.appendChild(sigs);

    const note = w.document.createElement('div');
    note.className = 'note';
    note.textContent = 'هذا التقرير صادر آلياً من نظام إدارة الوجبات — للاستخدام الداخلي فقط';
    w.document.body.appendChild(note);

    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  return { init };
})();