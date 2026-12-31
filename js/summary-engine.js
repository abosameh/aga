/* ============================================================
 * summary-engine.js — page6
 * ------------------------------------------------------------
 * Two modes:
 *  1) default (no ?generator): live three-grid invoice tool
 *     (المجاني / التأمين / النفقة). Each grid's counts + the chosen
 *     month/year/period are carried to the generator via localStorage
 *     when its button is clicked.
 *  2) ?generator=page3|page4|page5: a standalone, editable
 *     "second section" table (categories × meals) pre-filled with the
 *     counts you entered on page6, or filled from a saved sheet grid
 *     picked from the dropdown (all three sheets, grouped; picking
 *     another sheet's grid switches the generator to that sheet).
 *     Printable.
 * ============================================================ */

const SummaryApp = (() => {
  const TYPES = [
    { key: 'page3', label: 'المجاني' },
    { key: 'page4', label: 'التأمين' },
    { key: 'page5', label: 'النفقة' }
  ];
  const MEALS = ['فطار', 'غداء', 'عشاء'];
  const SHIFT = { shift1: 0, shift2: 1, shift3: 2, breakfast: 0, lunch: 1, dinner: 2 };
  const GEN_KEY = id => 'aga_gen_' + id;
  const GEN_PERIOD_KEY = 'aga_gen_period';
  const GEN_MONTH_KEY = 'aga_gen_month';
  const GEN_YEAR_KEY = 'aga_gen_year';

  const sheetOf = {};
  const catsOf = {};
  const countsOf = {};
  const invoiceBodyOf = {};
  const invoiceFootOf = {};
  const invoiceData = {};
  const invoiceManual = {}; // type -> { [rowIdx]: { qty, price, total } }
  const savedByValue = {}; // dropdown value -> saved invoice record
  const loadedId = {}; // type -> cloud doc id of loaded invoice (update-on-save)

  let profile = null;
  let generatorSheet = null;

  const now = currentMonthYear();
  let toolYear = now.year;
  let toolMonth = now.month;
  let toolPeriod = 1;
  let genYear = now.year;
  let genMonth = now.month;
  let genPeriod = 1;

  /* generator-mode state */
  let genCats = [];
  let genPrices = [];
  let genQty = [];
  let genQtyCells = [];
  let genTotalCells = [];
  let genMealTotCells = [];
  let genGrandCell = null;
  let genTable = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function rangeText(y, m, p) { return periodRangeLabel(Number(y), Number(m), Number(p)); }

  function sepSpan() {
    const s = document.createElement('span');
    s.textContent = '/';
    s.style.cssText = 'color:#666;font-size:12px';
    return s;
  }

  function setStatus(m) {
    const el = document.getElementById('status');
    if (el) el.textContent = m;
  }

  function reportRows(sheetId) {
    let def = REPORTS[sheetId];
    const seen = new Set();
    while (typeof def === 'string' && !seen.has(def)) { seen.add(def); def = REPORTS[def]; }
    return Array.isArray(def) ? def : [];
  }

  function periodPicker(getP) {
    const wrap = document.createElement('span');
    wrap.className = 'period-picker';
    [1, 2].forEach(p => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.period = String(p);
      b.className = 'btn' + (getP() === p ? ' primary' : '');
      const def = PERIODS.find(x => x.id === p);
      b.textContent = def ? def.label : '';
      wrap.appendChild(b);
    });
    return wrap;
  }

  function refreshPeriodPicker(wrap, active) {
    Array.from(wrap.children).forEach(b => {
      b.className = 'btn' + (Number(b.dataset.period) === active ? ' primary' : '');
    });
  }

  async function init() {
    if (await Auth.guardBootstrap()) return;
    const sdk = await FirebaseInit.ready();
    const fbUser = sdk ? await FirebaseInit.currentUser() : null;
    profile = await Auth.currentProfile();
    if (sdk && !fbUser) {
      window.location.href = `auth.html?return=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    if (!Auth.can(profile, 'page3', 'read')) {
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

    const gen = new URLSearchParams(window.location.search).get('generator');
    if (gen && ['page3', 'page4', 'page5'].includes(gen)) {
      generatorSheet = gen;
      try {
        const p = localStorage.getItem(GEN_PERIOD_KEY); if (p) genPeriod = Number(p) || 1;
        const m = localStorage.getItem(GEN_MONTH_KEY); if (m) genMonth = Number(m) || now.month;
        const y = localStorage.getItem(GEN_YEAR_KEY); if (y) genYear = Number(y) || now.year;
      } catch (_) { /* ignore */ }
      renderGenerator();
    } else {
      buildTool();
    }
  }

  /* ================= tool mode (live grids + invoices) ================= */

  function buildToolToolbar() {
    const tb = document.getElementById('toolbar');
    tb.replaceChildren();

    const mSel = document.createElement('select');
    mSel.setAttribute('aria-label', 'الشهر');
    populateSelect(mSel, Array.from({ length: 12 }, (_, i) => i + 1), toolMonth);
    const ySel = document.createElement('select');
    ySel.setAttribute('aria-label', 'السنة');
    populateSelect(ySel, Array.from({ length: 11 }, (_, i) => now.year - 5 + i), toolYear);
    mSel.addEventListener('change', () => { toolMonth = Number(mSel.value); updateInvoicePeriods(); });
    ySel.addEventListener('change', () => { toolYear = Number(ySel.value); updateInvoicePeriods(); });
    tb.appendChild(mSel);
    tb.appendChild(sepSpan());
    tb.appendChild(ySel);

    const picker = periodPicker(() => toolPeriod);
    Array.from(picker.children).forEach(b => b.addEventListener('click', () => {
      toolPeriod = Number(b.dataset.period);
      refreshPeriodPicker(picker, toolPeriod);
      updateInvoicePeriods();
    }));
    tb.appendChild(picker);

    [['page3', '🧾 بيان المجاني'], ['page4', '🧾 بيان التأمين'], ['page5', '🧾 بيان النفقة']].forEach(([id, label]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      b.textContent = label;
      b.addEventListener('click', () => {
        try {
          localStorage.setItem(GEN_KEY(id), JSON.stringify(countsOf[id] || []));
          localStorage.setItem(GEN_PERIOD_KEY, String(toolPeriod));
          localStorage.setItem(GEN_MONTH_KEY, String(toolMonth));
          localStorage.setItem(GEN_YEAR_KEY, String(toolYear));
        } catch (_) { /* ignore */ }
        window.open(`page6.html?generator=${id}`, '_blank');
      });
      tb.appendChild(b);
    });
    const st = document.createElement('span');
    st.className = 'status';
    st.id = 'status';
    tb.appendChild(st);
  }

  function updateInvoicePeriods() {
    const txt = 'الفترة: ' + rangeText(toolYear, toolMonth, toolPeriod);
    document.querySelectorAll('.inv-period').forEach(el => { el.textContent = txt; });
  }

  function buildTool() {
    TYPES.forEach(t => {
      sheetOf[t.key] = SHEETS.find(s => s.id === t.key);
      catsOf[t.key] = sheetOf[t.key].depts.filter(d => !d.finalSum).map(d => d.name);
      countsOf[t.key] = MEALS.map(() => catsOf[t.key].map(() => 0));
    });

    const grids = document.getElementById('grids');
    grids.replaceChildren();
    TYPES.forEach(t => grids.appendChild(buildGridSection(t)));
    const invoices = document.getElementById('invoices');
    invoices.replaceChildren();
    TYPES.forEach(t => invoices.appendChild(buildInvoiceSection(t)));
    TYPES.forEach(t => { MEALS.forEach((m, mi) => updateRowTotal(t.key, mi)); updateGrand(t.key); updateInvoice(t.key); });

    buildToolToolbar();
  }

  function buildGridSection(t) {
    const section = document.createElement('section');
    section.className = 'report';
    const head = document.createElement('div');
    head.className = 'report-header';
    head.innerHTML = `<h3>أعداد الوجبات — ${t.label}</h3>`;
    section.appendChild(head);

    const body = document.createElement('div');
    body.className = 'report-body';
    const table = document.createElement('table');
    table.className = 'paper-summary-table counts-editable';
    const thead = document.createElement('thead');
    thead.innerHTML = '<tr><th>الوجبة</th>' + catsOf[t.key].map(c => `<th>${esc(c)}</th>`).join('') + '<th>الأجمالي</th></tr>';
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    MEALS.forEach((meal, m) => {
      const tr = document.createElement('tr');
      tr.appendChild(labelCell(meal));
      catsOf[t.key].forEach((c, ci) => {
        const td = document.createElement('td');
        td.contentEditable = 'true';
        td.spellcheck = false;
        td.className = 'count-cell';
        td.dataset.type = t.key;
        td.dataset.meal = String(m);
        td.dataset.cat = String(ci);
        td.addEventListener('input', () => onCountInput(td));
        td.addEventListener('blur', () => cleanCell(td));
        tr.appendChild(td);
      });
      const tot = document.createElement('td');
      tot.className = 'row-total';
      tot.dataset.type = t.key;
      tot.dataset.meal = String(m);
      tr.appendChild(tot);
      tbody.appendChild(tr);
    });
    const gr = document.createElement('tr');
    gr.className = 'grand';
    gr.innerHTML = `<td class="lbl" colspan="${catsOf[t.key].length + 1}">الأجــمـــالــى</td><td class="grand-total" data-type="${t.key}"></td>`;
    tbody.appendChild(gr);
    table.appendChild(tbody);
    body.appendChild(table);
    section.appendChild(body);
    return section;
  }

  function labelCell(text) {
    const td = document.createElement('td');
    td.className = 'lbl';
    td.textContent = text;
    return td;
  }

  function syncCell(td) {
    countsOf[td.dataset.type][Number(td.dataset.meal)][Number(td.dataset.cat)] = toNum(td.textContent);
  }

  function onCountInput(td) { syncCell(td); refreshTool(td.dataset.type); }

  function cleanCell(td) {
    const cleaned = normalizeDigits(td.textContent).replace(/[^\d.\-]/g, '');
    if (cleaned !== td.textContent) td.textContent = cleaned;
    syncCell(td);
    refreshTool(td.dataset.type);
  }

  function refreshTool(type) {
    MEALS.forEach((m, mi) => updateRowTotal(type, mi));
    updateGrand(type);
    updateInvoice(type);
  }

  function updateRowTotal(type, m) {
    const sum = countsOf[type][m].reduce((a, b) => a + b, 0);
    const el = document.querySelector(`.row-total[data-type="${type}"][data-meal="${m}"]`);
    if (el) el.textContent = sum || '';
  }

  function updateGrand(type) {
    const sum = countsOf[type].reduce((acc, row) => acc + row.reduce((a, b) => a + b, 0), 0);
    const el = document.querySelector(`.grand-total[data-type="${type}"]`);
    if (el) el.textContent = sum || '';
  }

  function buildInvoiceSection(t) {
    const section = document.createElement('section');
    section.className = 'report';
    const head = document.createElement('div');
    head.className = 'report-header';
    head.innerHTML = `<h3>بيان فاتوره — ${t.label}</h3>
      <div class="report-controls">
        <span class="inv-period" data-type="${t.key}">الفترة: ${rangeText(toolYear, toolMonth, toolPeriod)}</span>
        <select class="inv-period-sel" data-type="${t.key}">
          <option value="">اختر فاتورة محفوظة</option>
        </select>
        <button type="button" class="btn" data-save-invoice="${t.key}">💾 حفظ الفاتورة</button>
        <button type="button" class="btn" data-print="${t.key}">🖨️ طباعة البيان</button>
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
    head.querySelector('[data-print]').addEventListener('click', () => printInvoice(t));

    const sel = head.querySelector('.inv-period-sel');
    populateInvoicePeriodSel(sel, t.key);
    sel.addEventListener('change', () => {
      if (sel.value) loadInvoicePeriod(t.key, sel.value);
    });
    head.querySelector('[data-save-invoice]').addEventListener('click', () => saveInvoice(t.key));

    invoiceBodyOf[t.key] = table.querySelector('tbody');
    invoiceFootOf[t.key] = table.querySelector('tfoot');
    invoiceBodyOf[t.key].addEventListener('input', onInvoiceCellInput);
    return section;
  }

  function periodOfRecord(rec, fallbackKey) {
    const p = parsePeriodKey(rec.periodKey || fallbackKey || rec.id || '');
    if (p) return p;
    if (rec.year && rec.month && rec.period) return { sheetId: rec.sheetId, year: Number(rec.year), month: Number(rec.month), period: Number(rec.period) };
    return null;
  }

  async function populateInvoicePeriodSel(sel, type) {
    sel.replaceChildren();
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = 'اختر فاتورة محفوظة';
    sel.appendChild(ph);
    const entries = [];
    const seenPeriod = new Set(); // normalized y-m-p; newest record per period wins
    try {
      const reports = await Cloud.listReports(500, type);
      reports.filter(r => r.sheetId === type).forEach(r => {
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
      Object.entries(local[type] || {}).forEach(([key, rec]) => {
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

  async function loadInvoicePeriod(type, value) {
    let rec = savedByValue[value] || null;
    if (!rec) {
      try {
        const reports = await Cloud.listReports(500, type);
        rec = reports.find(r => r.id === value) ||
          reports.find(r => r.sheetId === type && r.periodKey === value);
      } catch (_) { /* fall through to local */ }
    }
    if (!rec) {
      try {
        const local = JSON.parse(localStorage.getItem('aga_v2_reports') || '{}');
        const key = String(value).startsWith('local:') ? String(value).slice(6) : value;
        rec = (local[type] || {})[key];
      } catch (_) { rec = null; }
    }
    if (!rec || !Array.isArray(rec.rows)) {
      setStatus('تعذر تحميل الفاتورة المحفوظة');
      return;
    }
    const p = periodOfRecord(rec, value);
    const rows = reportRows(type);
    const byLabel = {};
    rec.rows.forEach(r => { byLabel[String(r.label || '').trim()] = r; });
    const foundAny = rows.some(r => byLabel[String(r.label || '').trim()]);
    invoiceManual[type] = {};
    rows.forEach((r, i) => {
      const src = byLabel[String(r.label || '').trim()] || (foundAny ? null : rec.rows[i]);
      if (src) {
        invoiceManual[type][i] = {
          qty: toNum(src.qty),
          price: toNum(src.price),
          total: toNum(src.total)
        };
      }
    });
    loadedId[type] = (rec._source === 'local' || String(value).startsWith('local:')) ? null : (rec.id || null);
    if (p) { toolYear = p.year; toolMonth = p.month; toolPeriod = p.period; }
    updateInvoicePeriods();
    refreshTool(type);
    setStatus('تم تحميل الفاتورة المحفوظة — ' + rangeText(toolYear, toolMonth, toolPeriod));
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

  async function saveInvoice(type) {
    const { rows: computed, grandTotal } = computeInvoiceRows(type);
    const sheet = sheetOf[type];
    const periodKey = buildPeriodKey(type, toolYear, toolMonth, toolPeriod);
    const payload = {
      sheetId: type,
      sheetTitle: sheet ? sheet.title : type,
      periodKey,
      periodLabel: rangeText(toolYear, toolMonth, toolPeriod),
      rows: computed.map(r => ({ label: r.label, price: r.price, qty: r.qty, total: r.total })),
      grandTotal,
      uid: profile ? profile.uid : '',
      userName: profile ? (profile.name || profile.email || '') : ''
    };
    let ok = false;
    let savedId = loadedId[type] || null;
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
      all[type] = all[type] || {};
      all[type][periodKey] = { ...payload, id: periodKey };
      localStorage.setItem('aga_v2_reports', JSON.stringify(all));
      ok = true;
    } catch (_) { /* ignore */ }
    if (ok) {
      loadedId[type] = savedId;
      setStatus('✅ تم حفظ الفاتورة — ' + rangeText(toolYear, toolMonth, toolPeriod));
      const sel = document.querySelector('.inv-period-sel[data-type="' + type + '"]');
      if (sel) populateInvoicePeriodSel(sel, type);
    } else {
      setStatus('❌ فشل حفظ الفاتورة');
    }
  }

  function onInvoiceCellInput(e) {
    const cell = e.target.closest('[data-inv-cell]');
    if (!cell) return;
    const type = cell.dataset.invType;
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
    if (!invoiceManual[type]) invoiceManual[type] = {};
    invoiceManual[type][row] = { qty, price, total };
    updateInvoiceFooter(type);
  }

  function computeInvoiceRows(type) {
    const rows = reportRows(type);
    const cats = catsOf[type] || [];
    const manual = invoiceManual[type] || {};
    let grandQty = 0, grandTotal = 0;
    const out = [];
    rows.forEach((r, i) => {
      let qty, price, total;
      if (manual[i]) {
        qty = manual[i].qty; price = manual[i].price; total = manual[i].total;
      } else {
        qty = 0;
        r.pairs.forEach(p => {
          const ci = cats.indexOf(p.dept);
          const mi = SHIFT[p.shift];
          if (ci >= 0 && mi !== undefined) qty += countsOf[type][mi][ci];
        });
        price = r.price;
        total = qty * price;
      }
      grandQty += qty; grandTotal += total;
      out.push({ label: r.label, qty, price, total });
    });
    return { rows: out, grandQty, grandTotal };
  }

  function updateInvoiceFooter(type) {
    const foot = invoiceFootOf[type];
    if (!foot) return;
    const { grandQty, grandTotal } = computeInvoiceRows(type);
    foot.querySelector('.inv-qty').textContent = grandQty;
    foot.querySelector('.inv-grand').textContent = grandTotal;
  }

  function updateInvoice(type) {
    const tbody = invoiceBodyOf[type];
    if (!tbody) return;
    const rows = reportRows(type);
    const cats = catsOf[type];
    const manual = invoiceManual[type] || {};
    let grandQty = 0, grandTotal = 0;
    const out = [];
    tbody.replaceChildren();
    rows.forEach((r, i) => {
      let qty, price, total;
      if (manual[i]) {
        qty = manual[i].qty; price = manual[i].price; total = manual[i].total;
      } else {
        qty = 0;
        r.pairs.forEach(p => {
          const ci = cats.indexOf(p.dept);
          const mi = SHIFT[p.shift];
          if (ci >= 0 && mi !== undefined) qty += countsOf[type][mi][ci];
        });
        price = r.price;
        total = qty * price;
      }
      grandQty += qty; grandTotal += total;
      out.push({ label: r.label, qty, price, total });
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${i + 1}</td><td class="report-name">${esc(r.label)}</td>
        <td contenteditable="true" data-inv-cell="qty" data-inv-type="${type}" data-inv-row="${i}">${qty}</td>
        <td contenteditable="true" data-inv-cell="price" data-inv-type="${type}" data-inv-row="${i}">${price}</td>
        <td contenteditable="true" data-inv-cell="total" data-inv-type="${type}" data-inv-row="${i}" class="report-total">${total}</td>`;
      tbody.appendChild(tr);
    });
    const foot = invoiceFootOf[type];
    if (foot) {
      foot.querySelector('.inv-qty').textContent = grandQty;
      foot.querySelector('.inv-grand').textContent = grandTotal;
    }
    invoiceData[type] = { rows: out, grandTotal };
  }

  function printInvoice(t) {
    const data = invoiceData[t.key];
    if (!data) return;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(invoiceDocStyles(`فاتوره ${t.label}`));
    const head = w.document.createElement('div');
    head.className = 'head';
    head.innerHTML = `<div class="org-name">${APP_CONFIG.invoiceOrgName}</div><div class="sub">${t.label}</div>`;
    w.document.body.appendChild(head);
    const h2 = w.document.createElement('h2');
    h2.textContent = `فاتوره ${t.label}`;
    w.document.body.appendChild(h2);
    const pl = w.document.createElement('div');
    pl.className = 'period-line';
    pl.textContent = 'الفترة: ' + rangeText(toolYear, toolMonth, toolPeriod);
    w.document.body.appendChild(pl);
    const table = w.document.createElement('table');
    table.innerHTML = '<thead><tr><th>م</th><th class="name">البيان</th><th>الكمية</th><th>السعر</th><th class="total">الإجمالي</th></tr></thead>';
    const tbody = w.document.createElement('tbody');
    data.rows.forEach((r, i) => {
      const tr = w.document.createElement('tr');
      tr.innerHTML = `<td>${i + 1}</td><td class="name">${esc(r.label)}</td><td>${r.qty}</td><td>${r.price}</td><td class="total">${r.total}</td>`;
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    const tfoot = w.document.createElement('tfoot');
    tfoot.innerHTML = `<tr><td colspan="4">إجمالي الفاتوره</td><td>${data.grandTotal}</td></tr>`;
    table.appendChild(tfoot);
    w.document.body.appendChild(table);
    appendSignatures(w, ['مسؤول التغذية', 'المدير المالي', 'مدير المستشفى']);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  }

  function invoiceDocStyles(title) {
    return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial; direction: rtl; margin: 0; padding: 0; color: #000; font-size: 10pt; }
  .head { text-align: center; margin-bottom: 10px; }
  .head .org-name { font-size: 15pt; font-weight: 800; color: #0d47a1; }
  .head .sub { font-size: 10pt; color: #334155; margin-top: 4px; }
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
</style></head><body></body></html>`;
  }

  function appendSignatures(w, roles) {
    const sigs = w.document.createElement('div');
    sigs.className = 'signatures';
    roles.forEach(role => {
      const d = w.document.createElement('div');
      d.innerHTML = `<strong>${role}</strong>: ____________`;
      sigs.appendChild(d);
    });
    w.document.body.appendChild(sigs);
    const note = w.document.createElement('div');
    note.className = 'note';
    note.textContent = 'هذا التقرير صادر آلياً من نظام إدارة الوجبات — للاستخدام الداخلي فقط';
    w.document.body.appendChild(note);
  }

  /* ================= generator mode (hydrated from page6 input) ================= */

  function beyanTitle(sheet) {
    const noun = String(sheet.title).replace(/^جدول تفريغ وجبات مرضى\s*/, '');
    return `بيان بإجمالي عدد الوجبات لمرضى ${noun} و أسعارها`;
  }

  /* selection to restore after a cross-sheet generator rebuild */
  let pendingGridKey = null;

  function parsePeriodKey(key) {
    const m = String(key || '').match(/^(page[345])_(\d{4})_(\d{1,2})_P([12])$/);
    return m ? { sheetId: m[1], year: Number(m[2]), month: Number(m[3]), period: Number(m[4]) } : null;
  }

  function generatorToolbar() {
    const tb = document.getElementById('toolbar');
    tb.replaceChildren();

    const lbl = document.createElement('label');
    lbl.setAttribute('for', 'savedGridSelect');
    lbl.textContent = 'جدول محفوظ:';
    tb.appendChild(lbl);

    const sel = document.createElement('select');
    sel.id = 'savedGridSelect';
    sel.setAttribute('aria-label', 'اختر جدولاً محفوظاً من جداول المرضى');
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'اختر الفترة…';
    sel.appendChild(placeholder);
    sel.addEventListener('change', () => loadSavedGrid(sel.value));
    tb.appendChild(sel);
    populateSavedGrids(sel);

    const st = document.createElement('span');
    st.className = 'status'; st.id = 'status';
    tb.appendChild(st);

    const pr = document.createElement('button');
    pr.type = 'button'; pr.className = 'btn primary'; pr.textContent = '🖨️ طباعة البيان';
    pr.onclick = printGenerator;
    tb.appendChild(pr);
    const back = document.createElement('a');
    back.className = 'btn'; back.href = 'page6.html'; back.textContent = '↩️ رجوع';
    tb.appendChild(back);
  }

  /* Fill the dropdown with every saved grid of the three sheets
   * (cloud + local, grouped by sheet, newest period first).
   * Cloud wins when a period exists in both. */
  async function populateSavedGrids(sel) {
    const byKey = new Map();
    try {
      const grids = await Cloud.listGrids();
      grids
        .filter(g => TYPES.some(t => t.key === g.sheetId) ||
          TYPES.some(t => String(g.id || g.periodKey || '').startsWith(t.key + '_')))
        .forEach(g => {
          const key = g.periodKey || g.id;
          if (key) byKey.set(key, 'cloud');
        });
    } catch (_) { /* local list below still applies */ }
    TYPES.forEach(t => {
      try {
        Storage.listRecords(t.key).forEach(r => {
          if (r.periodKey && !byKey.has(r.periodKey)) byKey.set(r.periodKey, 'local');
        });
      } catch (_) { /* ignore */ }
    });

    TYPES.forEach(t => {
      const keys = Array.from(byKey.keys())
        .filter(k => k.startsWith(t.key + '_'))
        .sort().reverse();
      if (!keys.length) return;
      const group = document.createElement('optgroup');
      group.label = t.label;
      keys.forEach(key => {
        const p = parsePeriodKey(key);
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = (p ? periodRangeLabel(p.year, p.month, p.period) : key) +
          (byKey.get(key) === 'cloud' ? ' ☁️' : ' 📴');
        group.appendChild(opt);
      });
      sel.appendChild(group);
    });

    if (pendingGridKey &&
        Array.from(sel.querySelectorAll('option')).some(o => o.value === pendingGridKey)) {
      sel.value = pendingGridKey;
    }
    pendingGridKey = null;
    if (byKey.size === 0) setStatus('لا توجد جداول محفوظة بعد');
  }

  /* Load one saved grid: sum each column over the period's date
   * rows and place the totals into the generator quantities
   * (meal × category), then recompute. A grid from another sheet
   * switches the generator to that sheet first. Cloud copy
   * preferred, local record as fallback. */
  async function loadSavedGrid(periodKey) {
    if (!periodKey) return;
    const p = parsePeriodKey(periodKey);
    if (!p) return;

    let cells = null;
    try {
      const g = await Cloud.getGrid(p.sheetId, periodKey);
      if (g) cells = g.cells;
    } catch (_) { /* fall through to local */ }
    if (!cells) {
      const r = Storage.getRecord(p.sheetId, periodKey);
      if (r) cells = r.cells || r;
    }
    if (!cells) {
      setStatus('تعذر تحميل الجدول المحدد');
      return;
    }

    if (p.sheetId !== generatorSheet) {
      generatorSheet = p.sheetId;
      pendingGridKey = periodKey;
      renderGenerator();
    }
    const sheet = SHEETS.find(s => s.id === generatorSheet);
    const data = CellCodec.upgrade(cells, sheet);
    const dataRows = Math.max(0, sheet.rows - 3);
    MEALS.forEach((_, m) => genCats.forEach((c, ci) => {
      let sum = 0;
      for (let r = 1; r <= dataRows; r++) sum += toNum(CellCodec.get(data, c.offset + m + 1, r));
      genQty[m][ci] = sum;
      const cell = genQtyCells[m] && genQtyCells[m][ci];
      if (cell) cell.textContent = sum ? String(sum) : '';
    }));

    genYear = p.year; genMonth = p.month; genPeriod = p.period;
    recomputeGenerator();
    updateBeyanPeriod();
    setStatus('تم تحميل الجدول — ' + rangeText(genYear, genMonth, genPeriod));
  }

  function updateBeyanPeriod() {
    const sub = document.getElementById('headerSubtitle');
    if (sub) sub.textContent = 'الفترة: ' + rangeText(genYear, genMonth, genPeriod);
  }

  function renderGenerator() {
    const sheet = SHEETS.find(s => s.id === generatorSheet);
    document.getElementById('grids').replaceChildren();
    document.getElementById('invoices').replaceChildren();
    document.getElementById('beyan').style.display = '';
    generatorToolbar();

    const title = beyanTitle(sheet);
    const t = document.getElementById('summaryTitle');
    if (t) t.textContent = title;
    document.title = title;
    updateBeyanPeriod();

    buildGeneratorTable(sheet);
    fillFromStorage();
    recomputeGenerator();
    setStatus('جاهز');
  }

  function buildGeneratorTable(sheet) {
    genCats = [];
    let off = 0;
    sheet.depts.forEach(d => { if (!d.finalSum) genCats.push({ name: d.name, offset: off }); off += d.span; });
    genPrices = MEALS.map((m, mi) => genCats.map(c => toNum(sheet.prices ? sheet.prices[c.offset + mi] : 0)));
    genQty = MEALS.map(() => genCats.map(() => 0));
    genQtyCells = MEALS.map(() => []);
    genTotalCells = MEALS.map(() => []);
    genMealTotCells = [];

    const table = document.createElement('table');
    table.className = 'paper-summary-table counts-editable';
    const thead = document.createElement('thead');
    thead.innerHTML = '<tr><th>الوجبة</th>' + genCats.map(c => `<th>${esc(c.name)}</th>`).join('') + '<th>الأجمالي</th></tr>';
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    MEALS.forEach((meal, m) => {
      const qr = document.createElement('tr');
      qr.appendChild(labelCell(meal));
      genCats.forEach((c, ci) => {
        const td = document.createElement('td');
        td.className = 'count-cell';
        td.contentEditable = 'true';
        td.spellcheck = false;
        td.dataset.meal = String(m);
        td.dataset.cat = String(ci);
        td.addEventListener('input', () => onGenQty(td));
        td.addEventListener('blur', () => cleanGenQty(td));
        genQtyCells[m][ci] = td;
        qr.appendChild(td);
      });
      qr.appendChild(document.createElement('td'));
      tbody.appendChild(qr);

      const pr = document.createElement('tr');
      pr.appendChild(labelCell('ثمن الوجبة'));
      genCats.forEach((c, ci) => {
        const td = document.createElement('td');
        td.textContent = genPrices[m][ci] || '';
        pr.appendChild(td);
      });
      pr.appendChild(document.createElement('td'));
      tbody.appendChild(pr);

      const tr = document.createElement('tr');
      tr.className = 'meal-total';
      tr.appendChild(labelCell('الأجمالي'));
      genCats.forEach((c, ci) => {
        const td = document.createElement('td');
        genTotalCells[m][ci] = td;
        tr.appendChild(td);
      });
      const mt = document.createElement('td');
      genMealTotCells[m] = mt;
      tr.appendChild(mt);
      tbody.appendChild(tr);
    });

    const gr = document.createElement('tr');
    gr.className = 'grand';
    const lbl = labelCell('الأجــمـــالــى');
    lbl.colSpan = genCats.length + 1;
    gr.appendChild(lbl);
    genGrandCell = document.createElement('td');
    gr.appendChild(genGrandCell);
    tbody.appendChild(gr);

    table.appendChild(tbody);
    genTable = table;
    document.getElementById('beyan').replaceChildren(table);
  }

  function fillFromStorage() {
    let raw = null;
    try { raw = localStorage.getItem(GEN_KEY(generatorSheet)); } catch (_) { /* ignore */ }
    if (!raw) return;
    let m;
    try { m = JSON.parse(raw); } catch (_) { return; }
    if (!Array.isArray(m)) return;
    MEALS.forEach((_, mi) => genCats.forEach((_, ci) => {
      const v = toNum(m[mi] && m[mi][ci]);
      genQty[mi][ci] = v;
      const cell = genQtyCells[mi] && genQtyCells[mi][ci];
      if (cell) cell.textContent = v ? String(v) : '';
    }));
  }

  function onGenQty(td) {
    genQty[Number(td.dataset.meal)][Number(td.dataset.cat)] = toNum(td.textContent);
    recomputeGenerator();
  }

  function cleanGenQty(td) {
    const cleaned = normalizeDigits(td.textContent).replace(/[^\d.\-]/g, '');
    if (cleaned !== td.textContent) td.textContent = cleaned;
    genQty[Number(td.dataset.meal)][Number(td.dataset.cat)] = toNum(td.textContent);
    recomputeGenerator();
  }

  function recomputeGenerator() {
    let grand = 0;
    MEALS.forEach((meal, m) => {
      let mealTotal = 0;
      genCats.forEach((c, ci) => {
        const t = genQty[m][ci] * genPrices[m][ci];
        mealTotal += t;
        if (genTotalCells[m][ci]) genTotalCells[m][ci].textContent = t ? fmt(t) : '';
      });
      if (genMealTotCells[m]) genMealTotCells[m].textContent = mealTotal ? fmt(mealTotal) : '';
      grand += mealTotal;
    });
    if (genGrandCell) genGrandCell.textContent = grand ? fmt(grand) : '';
  }

  function printGenerator() {
    if (!genTable) return;
    const sheet = SHEETS.find(s => s.id === generatorSheet);
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>بيان الإجمالي</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial; direction: rtl; margin: 0; padding: 0; color: #000; }
  .head { text-align: center; margin-bottom: 6px; }
  .head .org { font-size: 13pt; font-weight: 800; color: #0d47a1; }
  .head .sub { font-size: 10pt; color: #334155; font-weight: 600; }
  .title { text-align: center; font-size: 12pt; font-weight: 800; margin: 8px 0 4px; }
  .period { text-align: center; font-size: 10pt; margin-bottom: 10px; }
  table { border-collapse: collapse; width: 100%; font-size: 9pt; }
  th, td { border: 1px solid #333; padding: 4px 6px; text-align: center; }
  th { background: #e3ecf7; }
  td.lbl { text-align: right; font-weight: 700; background: #eef3f8; white-space: nowrap; }
  tr.meal-total td { background: #d9e2f3; font-weight: 700; }
  tr.grand td { background: #0d47a1; color: #fff; font-weight: 800; }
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
    title.textContent = beyanTitle(sheet);
    w.document.body.appendChild(title);
    const period = w.document.createElement('div');
    period.className = 'period';
    period.textContent = 'الفترة: ' + rangeText(genYear, genMonth, genPeriod);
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