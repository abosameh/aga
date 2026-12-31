/* ============================================================
 * work-engine.js — page7 (workers)
 * ------------------------------------------------------------
 * Modes:
 *  1) default: live count grids (two-row غداء/عشاء + عمال غاز +
 *     units) with auto «بيان فاتوره». A month/year/period picker is
 *     shown, and a «بيان العاملين» button carries your counts to the
 *     generator.
 *  2) ?generator=page1: a standalone, editable beyan mirroring page1's
 *     departments/shifts (عدد / ثمن الوجبة / الأجمالي + الإجمالي
 *     النهائي). Counts come from your page7 input, or pick a saved
 *     page1 grid from the dropdown — its per-column meal totals are
 *     summed into the beyan quantities. Printable.
 * ============================================================ */

const WorkApp = (() => {
  const SHEET_ID = 'page1';
  const SHIFT = { shift1: 0, shift2: 1, shift3: 2, breakfast: 0, lunch: 1, dinner: 2 };
  const GEN_COUNTS_KEY = 'aga_gen_page1';
  const GEN_PERIOD_KEY = 'aga_gen_period';
  const GEN_MONTH_KEY = 'aga_gen_month';
  const GEN_YEAR_KEY = 'aga_gen_year';

  let sheet = null;
  let profile = null;
  let generatorMode = false;

  /* tool-mode state */
  let deptOffset = [];
  let totalCols = 0;
  let finalSumCol = -1;
  let counts = [];
  let invoiceBody = null;
  let invoiceFoot = null;
  let invoiceData = null;
  let invoiceManual = {}; // row index -> { qty, price, total }
  let savedByValue = {}; // dropdown value -> saved invoice record
  let loadedId = null; // cloud doc id of loaded invoice (update-on-save)

  /* generator-mode state */
  let genQty = [];
  let genQtyCells = [];
  let genTotalCells = [];
  let genGrandCell = null;
  let genTable = null;

  const now = currentMonthYear();
  let workYear = now.year;
  let workMonth = now.month;
  let workPeriod = 1;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function rangeText() { return periodRangeLabel(workYear, workMonth, workPeriod); }

  function sepSpan() {
    const s = document.createElement('span');
    s.textContent = '/';
    s.style.cssText = 'color:#666;font-size:12px';
    return s;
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
    const sdk = await FirebaseInit.ready();
    const fbUser = sdk ? await FirebaseInit.currentUser() : null;
    profile = await Auth.currentProfile();
    if (sdk && !fbUser) {
      window.location.href = `auth.html?return=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    if (!Auth.can(profile, SHEET_ID, 'read')) {
      document.body.innerHTML = '<div style="text-align:center;padding:80px 20px;font-family:Cairo,sans-serif;direction:rtl"><h2 style="color:#c62828">غير مسموح لك بعرض هذه الصفحة</h2></div>';
      return;
    }

    const chip = document.getElementById('userChip');
    if (chip) chip.textContent = profile.name || profile.displayName || profile.email || (profile.isGuest ? 'وضع محلي' : '');
    const adminLink = document.getElementById('adminLink');
    if (adminLink) adminLink.style.display = (profile && profile.role === 'admin') ? '' : 'none';
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.style.display = FirebaseInit.isConfigured() && !profile.isGuest ? '' : 'none';
      logoutBtn.addEventListener('click', async () => {
        if (FirebaseInit.isConfigured() && !profile.isGuest) await Auth.signOut();
        window.location.href = 'auth.html';
      });
    }
    document.getElementById('currentYear').textContent = new Date().getFullYear();

    deptOffset = [];
    totalCols = 0;
    sheet.depts.forEach(d => { deptOffset.push(totalCols); totalCols += d.span; });
    finalSumCol = sheet.depts.some(d => d.finalSum) ? totalCols - 1 : -1;
    counts = new Array(totalCols).fill(0);

    if (new URLSearchParams(window.location.search).get('generator')) {
      generatorMode = true;
      try {
        const p = localStorage.getItem(GEN_PERIOD_KEY); if (p) workPeriod = Number(p) || 1;
        const m = localStorage.getItem(GEN_MONTH_KEY); if (m) workMonth = Number(m) || now.month;
        const y = localStorage.getItem(GEN_YEAR_KEY); if (y) workYear = Number(y) || now.year;
      } catch (_) { /* ignore */ }
      renderGenerator();
      return;
    }

    buildToolbar();
    buildGrid();
    buildInvoice();
    refresh();
  }

  /* ================= shared helpers ================= */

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

  function monthYearPicker(tb, onChange) {
    const mSel = document.createElement('select');
    mSel.setAttribute('aria-label', 'الشهر');
    populateSelect(mSel, Array.from({ length: 12 }, (_, i) => i + 1), workMonth);
    const ySel = document.createElement('select');
    ySel.setAttribute('aria-label', 'السنة');
    populateSelect(ySel, Array.from({ length: 11 }, (_, i) => now.year - 5 + i), workYear);
    mSel.addEventListener('change', () => { workMonth = Number(mSel.value); onChange(); });
    ySel.addEventListener('change', () => { workYear = Number(ySel.value); onChange(); });
    tb.appendChild(mSel);
    tb.appendChild(sepSpan());
    tb.appendChild(ySel);
  }

  function periodButtons(tb, onChange) {
    [1, 2].forEach(p => {
      const def = PERIODS.find(x => x.id === p);
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.period = String(p);
      b.className = 'btn' + (workPeriod === p ? ' primary' : '');
      b.textContent = def ? def.label : '';
      b.addEventListener('click', () => {
        workPeriod = p;
        Array.from(tb.querySelectorAll('[data-period]')).forEach(x => {
          x.className = 'btn' + (Number(x.dataset.period) === workPeriod ? ' primary' : '');
        });
        onChange();
      });
      tb.appendChild(b);
    });
  }

  function updateInvoicePeriod() {
    document.querySelectorAll('.inv-period').forEach(el => { el.textContent = 'الفترة: ' + rangeText(); });
  }

  /* ================= tool mode ================= */

  function buildToolbar() {
    const tb = document.getElementById('toolbar');
    if (!tb) return;
    tb.replaceChildren();
    monthYearPicker(tb, updateInvoicePeriod);
    periodButtons(tb, updateInvoicePeriod);

    const gb = document.createElement('button');
    gb.type = 'button';
    gb.className = 'btn primary';
    gb.textContent = '🧾 بيان العاملين';
    gb.addEventListener('click', () => {
      try {
        localStorage.setItem(GEN_COUNTS_KEY, JSON.stringify(counts));
        localStorage.setItem(GEN_PERIOD_KEY, String(workPeriod));
        localStorage.setItem(GEN_MONTH_KEY, String(workMonth));
        localStorage.setItem(GEN_YEAR_KEY, String(workYear));
      } catch (_) { /* ignore */ }
      window.open('page7.html?generator=page1', '_blank');
    });
    tb.appendChild(gb);

    const st = document.createElement('span');
    st.className = 'status';
    st.id = 'status';
    tb.appendChild(st);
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

  function refresh() { updateInvoice(); }

  function buildInvoice() {
    const section = document.createElement('section');
    section.className = 'report';
    const head = document.createElement('div');
    head.className = 'report-header';
    head.innerHTML = `<h3>بيان فاتوره — ${esc(sheet.title)}</h3>
      <div class="report-controls">
        <span class="inv-period">الفترة: ${rangeText()}</span>
        <select class="inv-period-sel">
          <option value="">اختر فاتورة محفوظة</option>
        </select>
        <button type="button" class="btn" data-save-invoice>💾 حفظ الفاتورة</button>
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

    const sel = head.querySelector('.inv-period-sel');
    populateInvoicePeriodSel(sel);
    sel.addEventListener('change', () => {
      if (sel.value) loadInvoicePeriod(sel.value);
    });
    head.querySelector('[data-save-invoice]').addEventListener('click', () => saveInvoice());

    invoiceBody = table.querySelector('tbody');
    invoiceFoot = table.querySelector('tfoot');
    invoiceBody.addEventListener('input', onInvoiceCellInput);
    document.getElementById('invoice').replaceChildren(section);
  }

  function computeInvoiceRows() {
    const rows = reportRows();
    const manual = invoiceManual || {};
    let grandQty = 0, grandTotal = 0;
    const out = [];
    rows.forEach((r, i) => {
      let qty, price, total;
      if (manual[i]) {
        qty = manual[i].qty; price = manual[i].price; total = manual[i].total;
      } else {
        qty = 0;
        r.pairs.forEach(p => {
          const di = sheet.depts.findIndex(d => d.name === p.dept);
          const mi = SHIFT[p.shift];
          if (di >= 0 && mi !== undefined) {
            const col = deptOffset[di] + mi;
            if (col < totalCols) qty += counts[col] || 0;
          }
        });
        price = r.price;
        total = qty * price;
      }
      grandQty += qty; grandTotal += total;
      out.push({ label: r.label, qty, price, total });
    });
    return { rows: out, grandQty, grandTotal };
  }

  function updateInvoiceFooter() {
    const foot = invoiceFoot;
    if (!foot) return;
    const { grandQty, grandTotal } = computeInvoiceRows();
    foot.querySelector('.inv-qty').textContent = grandQty;
    foot.querySelector('.inv-grand').textContent = grandTotal;
  }

  function updateInvoice() {
    if (!invoiceBody) return;
    const rows = reportRows();
    const manual = invoiceManual || {};
    let grandQty = 0, grandTotal = 0;
    const out = [];
    invoiceBody.replaceChildren();
    rows.forEach((r, i) => {
      let qty, price, total;
      if (manual[i]) {
        qty = manual[i].qty; price = manual[i].price; total = manual[i].total;
      } else {
        qty = 0;
        r.pairs.forEach(p => {
          const di = sheet.depts.findIndex(d => d.name === p.dept);
          const mi = SHIFT[p.shift];
          if (di >= 0 && mi !== undefined) {
            const col = deptOffset[di] + mi;
            if (col < totalCols) qty += counts[col] || 0;
          }
        });
        price = r.price;
        total = qty * price;
      }
      grandQty += qty; grandTotal += total;
      out.push({ label: r.label, qty, price: r.price, total });
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${i + 1}</td><td class="report-name">${esc(r.label)}</td>
        <td contenteditable="true" data-inv-cell="qty" data-inv-row="${i}">${qty}</td>
        <td contenteditable="true" data-inv-cell="price" data-inv-row="${i}">${price}</td>
        <td contenteditable="true" data-inv-cell="total" data-inv-row="${i}" class="report-total">${total}</td>`;
      invoiceBody.appendChild(tr);
    });
    invoiceFoot.querySelector('.inv-qty').textContent = grandQty;
    invoiceFoot.querySelector('.inv-grand').textContent = grandTotal;
    invoiceData = { rows: out, grandTotal };
  }

  function onInvoiceCellInput(e) {
    const cell = e.target.closest('[data-inv-cell]');
    if (!cell) return;
    const row = Number(cell.dataset.invRow);
    const field = cell.dataset.invCell;
    const tr = cell.closest('tr');
    const qtyCell = tr.querySelector('[data-inv-cell="qty"]');
    const priceCell = tr.querySelector('[data-inv-cell="price"]');
    const totalCell = tr.querySelector('[data-inv-cell="total"]');
    const qty = toNum(qtyCell ? qtyCell.textContent : '');
    const price = toNum(priceCell ? priceCell.textContent : '');
    let total = toNum(totalCell ? totalCell.textContent : '');
    if (field === 'qty' || field === 'price') {
      total = qty * price;
      if (totalCell) totalCell.textContent = total;
    }
    invoiceManual[row] = { qty, price, total };
    updateInvoiceFooter();
  }

  function periodOfRecord(rec, fallbackKey) {
    const p = parsePeriodKey(rec.periodKey || fallbackKey || rec.id || '');
    if (p) return p;
    if (rec.year && rec.month && rec.period) return { year: Number(rec.year), month: Number(rec.month), period: Number(rec.period) };
    return null;
  }

  async function populateInvoicePeriodSel(sel) {
    sel.replaceChildren();
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = 'اختر فاتورة محفوظة';
    sel.appendChild(ph);
    const entries = [];
    const seenPeriod = new Set();
    try {
      const reports = await Cloud.listReports(500, SHEET_ID);
      reports.filter(r => r.sheetId === SHEET_ID).forEach(r => {
        if (typeof isReportTombstoned === 'function' && isReportTombstoned(r)) return;
        const p = periodOfRecord(r);
        const pk = p ? `${p.year}-${p.month}-${p.period}` : (r.periodKey || r.id || '');
        if (pk && seenPeriod.has(pk)) return;
        if (pk) seenPeriod.add(pk);
        const value = r.id || r.periodKey;
        if (!value || savedByValue[value]) return;
        savedByValue[value] = { ...r, _source: 'cloud' };
        entries.push({ value, p, source: 'cloud', data: r });
      });
    } catch (_) { /* ignore */ }
    try {
      const local = JSON.parse(localStorage.getItem('aga_v2_reports') || '{}');
      Object.entries(local[SHEET_ID] || {}).forEach(([key, rec]) => {
        if (typeof isReportTombstoned === 'function' && isReportTombstoned({ ...rec, periodKey: rec.periodKey || key })) return;
        if (!key) return;
        const p = periodOfRecord(rec, key);
        const pk = p ? `${p.year}-${p.month}-${p.period}` : key;
        if (seenPeriod.has(pk)) return;
        seenPeriod.add(pk);
        const value = 'local:' + key;
        savedByValue[value] = { ...rec, _source: 'local', id: key };
        entries.push({ value, p, source: 'local', data: rec });
      });
    } catch (_) { /* ignore */ }
    entries.sort((a, b) => {
      const pa = a.p || { year: 0, month: 0, period: 0 };
      const pb = b.p || { year: 0, month: 0, period: 0 };
      return (pb.year - pa.year) || (pb.month - pa.month) || (pb.period - pa.period);
    });
    entries.forEach(e => {
      const opt = document.createElement('option');
      opt.value = e.value;
      opt.textContent = (e.data.periodLabel || (e.p ? periodRangeLabel(e.p.year, e.p.month, e.p.period) : e.value)) +
        (e.source === 'cloud' ? ' ☁️' : ' 📄');
      sel.appendChild(opt);
    });
  }

  async function loadInvoicePeriod(value) {
    let rec = savedByValue[value] || null;
    if (!rec) {
      try {
        const reports = await Cloud.listReports(500, SHEET_ID);
        rec = reports.find(r => r.id === value) ||
          reports.find(r => r.sheetId === SHEET_ID && r.periodKey === value);
      } catch (_) { /* fall through to local */ }
    }
    if (!rec) {
      try {
        const local = JSON.parse(localStorage.getItem('aga_v2_reports') || '{}');
        const key = String(value).startsWith('local:') ? String(value).slice(6) : value;
        rec = (local[SHEET_ID] || {})[key];
      } catch (_) { rec = null; }
    }
    if (!rec || !Array.isArray(rec.rows)) {
      setStatus('تعذر تحميل الفاتورة المحفوظة');
      return;
    }
    const p = periodOfRecord(rec, value);
    const rows = reportRows();
    const byLabel = {};
    rec.rows.forEach(r => { byLabel[String(r.label || '').trim()] = r; });
    const foundAny = rows.some(r => byLabel[String(r.label || '').trim()]);
    invoiceManual = {};
    rows.forEach((r, i) => {
      const src = byLabel[String(r.label || '').trim()] || (foundAny ? null : rec.rows[i]);
      if (src) {
        invoiceManual[i] = { qty: toNum(src.qty), price: toNum(src.price), total: toNum(src.total) };
      }
    });
    loadedId = (rec._source === 'local' || String(value).startsWith('local:')) ? null : (rec.id || null);
    if (p) { workYear = p.year; workMonth = p.month; workPeriod = p.period; }
    updateInvoicePeriod();
    updateInvoice();
    setStatus('تم تحميل الفاتورة المحفوظة — ' + rangeText());
  }

  async function updateCloudReport(id, payload) {
    if (!id) return false;
    try {
      const sdk = await FirebaseInit.ready();
      if (!sdk || !sdk.F || typeof sdk.F.setDoc !== 'function') return false;
      await sdk.F.setDoc(sdk.F.doc(sdk.db, 'reports', id), {
        ...payload,
        updatedAt: sdk.F.serverTimestamp()
      }, { merge: true });
      return true;
    } catch (_) { return false; }
  }

  async function saveInvoice() {
    const { rows: computed, grandTotal } = computeInvoiceRows();
    const periodKey = buildPeriodKey(SHEET_ID, workYear, workMonth, workPeriod);
    const payload = {
      sheetId: SHEET_ID,
      sheetTitle: sheet.title,
      periodKey,
      periodLabel: rangeText(),
      rows: computed.map(r => ({ label: r.label, price: r.price, qty: r.qty, total: r.total })),
      grandTotal,
      uid: profile ? profile.uid : '',
      userName: profile ? (profile.name || profile.email || '') : ''
    };
    let ok = false;
    let savedId = loadedId || null;
    if (savedId) ok = await updateCloudReport(savedId, payload);
    if (!ok) {
      try {
        const id = await Cloud.saveReport(payload);
        ok = !!id;
        if (id) savedId = id;
      } catch (_) { ok = false; }
    }
    try {
      const all = JSON.parse(localStorage.getItem('aga_v2_reports') || '{}');
      all[SHEET_ID] = all[SHEET_ID] || {};
      all[SHEET_ID][periodKey] = { ...payload, id: periodKey };
      localStorage.setItem('aga_v2_reports', JSON.stringify(all));
      ok = true;
    } catch (_) { /* ignore */ }
    if (ok) {
      loadedId = savedId;
      setStatus('✅ تم حفظ الفاتورة — ' + rangeText());
      const sel = document.querySelector('.inv-period-sel');
      if (sel) populateInvoicePeriodSel(sel);
    } else {
      setStatus('❌ فشل حفظ الفاتورة');
    }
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
  .period-line { text-align: center; font-size: 10pt; margin-bottom: 10px; }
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

    const pl = w.document.createElement('div');
    pl.className = 'period-line';
    pl.textContent = 'الفترة: ' + rangeText();
    w.document.body.appendChild(pl);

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

  /* ================= generator mode (standalone beyan) ================= */

  function generatorToolbar() {
    const tb = document.getElementById('toolbar');
    if (!tb) return;
    tb.replaceChildren();

    const lbl = document.createElement('label');
    lbl.setAttribute('for', 'savedGridSelect');
    lbl.textContent = 'جدول محفوظ من العاملين:';
    tb.appendChild(lbl);

    const sel = document.createElement('select');
    sel.id = 'savedGridSelect';
    sel.setAttribute('aria-label', 'اختر جدولاً محفوظاً من جدول تفريغ وجبات العاملين');
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'اختر الفترة…';
    sel.appendChild(placeholder);
    sel.addEventListener('change', () => loadSavedGrid(sel.value));
    tb.appendChild(sel);
    populateSavedGrids(sel);

    const st = document.createElement('span');
    st.className = 'status';
    st.id = 'genGridStatus';
    tb.appendChild(st);

    const pr = document.createElement('button');
    pr.type = 'button'; pr.className = 'btn primary'; pr.textContent = '🖨️ طباعة البيان';
    pr.onclick = printGenerator;
    tb.appendChild(pr);
    const back = document.createElement('a');
    back.className = 'btn'; back.href = 'page7.html'; back.textContent = '↩️ رجوع';
    tb.appendChild(back);
  }

  function genStatus(msg) {
    const el = document.getElementById('genGridStatus');
    if (el) el.textContent = msg;
  }

  function setStatus(msg) {
    const el = document.getElementById('status');
    if (el) el.textContent = msg;
  }

  function parsePeriodKey(key) {
    const m = String(key || '').match(/^page1_(\d{4})_(\d{1,2})_P([12])$/);
    return m ? { year: Number(m[1]), month: Number(m[2]), period: Number(m[3]) } : null;
  }

  /* Fill the dropdown with every saved page1 grid (cloud + local),
   * newest period first. Cloud wins when a period exists in both. */
  async function populateSavedGrids(sel) {
    const byKey = new Map();
    try {
      const grids = await Cloud.listGrids();
      grids
        .filter(g => g.sheetId === 'page1' || String(g.id || g.periodKey || '').startsWith('page1_'))
        .forEach(g => {
          const key = g.periodKey || g.id;
          if (key) byKey.set(key, 'cloud');
        });
    } catch (_) { /* local list below still applies */ }
    try {
      Storage.listRecords(SHEET_ID).forEach(r => {
        if (r.periodKey && !byKey.has(r.periodKey)) byKey.set(r.periodKey, 'local');
      });
    } catch (_) { /* ignore */ }

    Array.from(byKey.keys()).sort().reverse().forEach(key => {
      const p = parsePeriodKey(key);
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = (p ? periodRangeLabel(p.year, p.month, p.period) : key) +
        (byKey.get(key) === 'cloud' ? ' ☁️' : ' 📴');
      sel.appendChild(opt);
    });
    if (byKey.size === 0) genStatus('لا توجد جداول محفوظة بعد');
  }

  /* Load one saved page1 grid: sum each column over the period's
   * date rows and place the totals into the generator quantities
   * (same column order), then recompute. Period label follows the
   * chosen grid. Cloud copy preferred, local record as fallback. */
  async function loadSavedGrid(periodKey) {
    if (!periodKey) return;
    let cells = null;
    try {
      const g = await Cloud.getGrid(SHEET_ID, periodKey);
      if (g) cells = g.cells;
    } catch (_) { /* fall through to local */ }
    if (!cells) {
      const r = Storage.getRecord(SHEET_ID, periodKey);
      if (r) cells = r.cells || r;
    }
    if (!cells) {
      genStatus('تعذر تحميل الجدول المحدد');
      return;
    }

    const p = parsePeriodKey(periodKey);
    if (p) { workYear = p.year; workMonth = p.month; workPeriod = p.period; }

    const data = CellCodec.upgrade(cells, sheet);
    const dataRows = Math.max(0, sheet.rows - 3);
    for (let c = 0; c < totalCols; c++) {
      if (c === finalSumCol) { genQty[c] = 0; continue; }
      let sum = 0;
      for (let r = 1; r <= dataRows; r++) sum += toNum(CellCodec.get(data, c + 1, r));
      genQty[c] = sum;
      if (genQtyCells[c]) genQtyCells[c].textContent = sum ? String(sum) : '';
    }
    recomputeGenerator();
    updateGeneratorTitle();
    genStatus('تم تحميل الجدول — ' + rangeText());
  }

  function updateGeneratorTitle() {
    const t = document.getElementById('workTitle');
    if (t) t.textContent = beyanTitle() + ' — ' + rangeText();
    const sub = document.getElementById('headerSubtitle');
    if (sub) sub.textContent = 'الفترة: ' + rangeText();
    document.title = beyanTitle();
  }

  function beyanTitle() { return 'بيان بإجمالي عدد الوجبات للعاملين و أسعارها'; }

  function renderGenerator() {
    document.getElementById('grid').replaceChildren();
    document.getElementById('invoice').replaceChildren();
    const holder = document.getElementById('beyan');
    if (holder) holder.style.display = '';
    generatorToolbar();
    updateGeneratorTitle();

    buildGeneratorTable();

    let raw = null;
    try { raw = localStorage.getItem(GEN_COUNTS_KEY); } catch (_) { /* ignore */ }
    if (raw) {
      let arr = null;
      try { arr = JSON.parse(raw); } catch (_) { arr = null; }
      if (Array.isArray(arr)) {
        for (let c = 0; c < totalCols; c++) {
          const v = toNum(arr[c]);
          genQty[c] = v;
          if (genQtyCells[c]) genQtyCells[c].textContent = v ? String(v) : '';
        }
      }
    }
    recomputeGenerator();
  }

  function buildGeneratorTable() {
    genQty = new Array(totalCols).fill(0);
    genQtyCells = new Array(totalCols).fill(null);
    genTotalCells = new Array(totalCols).fill(null);
    genGrandCell = null;

    const section = sectionWithHeader(beyanTitle());
    const table = document.createElement('table');
    table.className = 'paper-summary-table counts-editable';

    const thead = document.createElement('thead');
    const deptRow = document.createElement('tr');
    const lblHead = document.createElement('th');
    lblHead.className = 'th-date';
    lblHead.rowSpan = 2;
    lblHead.textContent = 'الوجبة';
    deptRow.appendChild(lblHead);
    sheet.depts.forEach(d => {
      const th = document.createElement('th');
      th.colSpan = d.span;
      th.className = d.finalSum ? 'th-dept th-dept-final' : 'th-dept';
      th.textContent = d.name;
      deptRow.appendChild(th);
    });
    thead.appendChild(deptRow);
    if (sheet.shifts) {
      const shiftRow = document.createElement('tr');
      if (sheet.shifts.flat) {
        sheet.shifts.labels.forEach(label => {
          const th = document.createElement('th');
          th.className = 'th-shift';
          th.textContent = label;
          shiftRow.appendChild(th);
        });
      } else {
        sheet.depts.forEach(d => sheet.shifts.labels.forEach(label => {
          const th = document.createElement('th');
          th.className = 'th-shift';
          th.textContent = label;
          shiftRow.appendChild(th);
        }));
      }
      thead.appendChild(shiftRow);
    }
    table.appendChild(thead);

    const tbody = document.createElement('tbody');

    const qtyRow = document.createElement('tr');
    qtyRow.appendChild(labelCell('العدد'));
    for (let c = 0; c < totalCols; c++) {
      if (c === finalSumCol) { qtyRow.appendChild(document.createElement('td')); continue; }
      const td = document.createElement('td');
      td.className = 'count-cell';
      td.contentEditable = 'true';
      td.spellcheck = false;
      td.dataset.col = String(c);
      td.addEventListener('input', () => onGenQty(td));
      td.addEventListener('blur', () => cleanGenQty(td));
      genQtyCells[c] = td;
      qtyRow.appendChild(td);
    }
    tbody.appendChild(qtyRow);

    const priceRow = document.createElement('tr');
    priceRow.appendChild(labelCell('ثمن الوجبة'));
    for (let c = 0; c < totalCols; c++) {
      const td = document.createElement('td');
      if (c !== finalSumCol && sheet.prices && sheet.prices[c] !== undefined) td.textContent = String(sheet.prices[c]);
      priceRow.appendChild(td);
    }
    tbody.appendChild(priceRow);

    const totRow = document.createElement('tr');
    totRow.className = 'meal-total';
    totRow.appendChild(labelCell('الأجمالي'));
    for (let c = 0; c < totalCols; c++) {
      const td = document.createElement('td');
      genTotalCells[c] = td;
      totRow.appendChild(td);
    }
    if (finalSumCol >= 0) genGrandCell = genTotalCells[finalSumCol];
    tbody.appendChild(totRow);

    table.appendChild(tbody);
    genTable = table;
    section.body.appendChild(table);

    const holder = document.getElementById('beyan') || document.getElementById('grid');
    holder.replaceChildren(section.section);
  }

  function onGenQty(td) {
    genQty[Number(td.dataset.col)] = toNum(td.textContent);
    recomputeGenerator();
  }

  function cleanGenQty(td) {
    const cleaned = normalizeDigits(td.textContent).replace(/[^\d.\-]/g, '');
    if (cleaned !== td.textContent) td.textContent = cleaned;
    genQty[Number(td.dataset.col)] = toNum(td.textContent);
    recomputeGenerator();
  }

  function recomputeGenerator() {
    let grand = 0;
    for (let c = 0; c < totalCols; c++) {
      if (c === finalSumCol) continue;
      const price = sheet.prices && sheet.prices[c] !== undefined ? toNum(sheet.prices[c]) : 0;
      const total = (genQty[c] || 0) * price;
      grand += total;
      if (genTotalCells[c]) genTotalCells[c].textContent = total ? fmt(total) : '';
    }
    if (genGrandCell) genGrandCell.textContent = grand ? fmt(grand) : '';
  }

  function printGenerator() {
    if (!genTable) return;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(beyanTitle())}</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial; direction: rtl; margin: 0; padding: 0; color: #000; }
  .head { text-align: center; margin-bottom: 6px; }
  .head .org { font-size: 13pt; font-weight: 800; color: #0d47a1; }
  .head .sub { font-size: 10pt; color: #334155; font-weight: 600; }
  .title { text-align: center; font-size: 12pt; font-weight: 800; margin: 8px 0 4px; }
  .period { text-align: center; font-size: 10pt; margin-bottom: 10px; }
  table { border-collapse: collapse; width: 100%; font-size: 8pt; }
  th, td { border: 1px solid #333; padding: 3px 4px; text-align: center; }
  th { background: #e3ecf7; }
  th.th-dept { background: #1565c0; color: #fff; font-weight: 700; }
  th.th-shift { background: #e8f0fe; color: #1a73e8; }
  td.lbl { text-align: right; font-weight: 700; background: #eef3f8; white-space: nowrap; }
  tr.meal-total td { background: #d9e2f3; font-weight: 700; }
  .signatures { display: flex; justify-content: space-around; margin-top: 44px; font-size: 10pt; }
  .signatures div { text-align: center; }
  .signatures .line { margin-top: 22px; }
</style></head><body></body></html>`);

    const head = w.document.createElement('div');
    head.className = 'head';
    head.innerHTML = `<div class="org">${APP_CONFIG.ministryName}</div><div class="sub">${APP_CONFIG.hospitalName} — قسم التغذية</div>`;
    w.document.body.appendChild(head);
    const title = w.document.createElement('div');
    title.className = 'title';
    title.textContent = beyanTitle();
    w.document.body.appendChild(title);
    const period = w.document.createElement('div');
    period.className = 'period';
    period.textContent = 'الفترة: ' + rangeText();
    w.document.body.appendChild(period);
    w.document.body.appendChild(genTable.cloneNode(true));

    const sigs = w.document.createElement('div');
    sigs.className = 'signatures';
    ['المدير المالي و الإداري', 'مدير المستشفى'].forEach(role => {
      const d = w.document.createElement('div');
      d.innerHTML = `<strong>${role}</strong><div class="line">____________</div>`;
      sigs.appendChild(d);
    });
    w.document.body.appendChild(sigs);

    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  }

  return { init };
})();