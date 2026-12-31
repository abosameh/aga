/* ============================================================
 * page10-engine.js — page10 (كلى والوحدات invoice tool)
 * ------------------------------------------------------------
 * Tool mode:
 *  - counts grid: rows = shifts (شفط أول/ثاني/ثالث), cols = depts (كلى نفقة / كلى تأمين)
 *  - two invoice sections (كلى نفقة / كلى تأمين) recomputed live from counts
 *  - each invoice section: saved-invoice dropdown, 💾 حفظ الفاتورة, 🖨️ طباعة البيان
 *  - invoice cells editable: qty/price auto total; manual overrides stored in invoiceManual
 *  - loading a saved invoice applies a manual overlay; counts grid stays linked
 * ============================================================ */

const Page10App = (() => {
  const SHEET_ID = 'page2';
  const SHIFT = { shift1: 0, shift2: 1, shift3: 2, breakfast: 0, lunch: 1, dinner: 2 };
  const SHIFT_LABELS = ['شفط أول', 'شفط ثاني', 'شفط ثالث'];
  const INV_TYPES = [
    { key: 'naqfa', label: 'كلى نفقة', dept: 'كلى نفقة' },
    { key: 'tamin', label: 'كلى تأمين', dept: 'كلى تأمين' }
  ];

  let sheet = null;
  let profile = null;

  let deptOffset = [];
  let totalCols = 0;
  let counts = [];

  let invoiceBodies = {};
  let invoiceFoots = {};
  let invoiceManual = {}; // type -> { row: { qty, price, total } }
  let savedByValue = {}; // dropdown value -> saved invoice record
  let loadedId = {}; // type -> cloud doc id of loaded invoice (for update-on-save)

  let workYear = 0;
  let workMonth = 0;
  let workPeriod = 1;

  const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) {
    var s2 = s == null ? '' : String(s);
    var out = '';
    for (var i = 0; i < s2.length; i++) {
      var c = s2[i];
      out += ESC_MAP[c] !== undefined ? ESC_MAP[c] : c;
    }
    return out;
  }

  function rangeText() { return periodRangeLabel(workYear, workMonth, workPeriod); }

  function setStatus(m) {
    const el = document.getElementById('status');
    if (el) el.textContent = m;
  }

  function showError(msg) {
    const wrap = document.getElementById('grid');
    if (wrap) {
      wrap.innerHTML = '<div style="color:#c62828;padding:20px;font-family:Cairo,sans-serif;direction:rtl">❌ ' + esc(msg) + '</div>';
    }
    console.error(msg);
  }

  function reportRows(dept) {
    let def = REPORTS[SHEET_ID];
    const seen = new Set();
    while (typeof def === 'string' && !seen.has(def)) { seen.add(def); def = REPORTS[def]; }
    const all = Array.isArray(def) ? def : [];
    return all.filter(r => r.pairs && r.pairs.some(p => p.dept === dept));
  }

  async function init() {
    try {
      const now = currentMonthYear();
      workYear = now.year;
      workMonth = now.month;
      workPeriod = 1;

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
      counts = new Array(totalCols).fill(0);
      INV_TYPES.forEach(t => { invoiceManual[t.key] = {}; loadedId[t.key] = null; });

      buildToolbar();
      buildGrid();
      INV_TYPES.forEach(t => buildInvoiceSection(t));
      await loadGridForPeriod();
      refresh();
    } catch (e) {
      showError('خطأ في تحميل الصفحة: ' + String(e.message || e));
    }
  }

  /* ================= toolbar ================= */

  function buildToolbar() {
    const tb = document.getElementById('toolbar');
    if (!tb) return;
    tb.replaceChildren();

    const mSel = document.createElement('select');
    mSel.setAttribute('aria-label', 'الشهر');
    populateSelect(mSel, Array.from({ length: 12 }, (_, i) => i + 1), workMonth);
    const ySel = document.createElement('select');
    ySel.setAttribute('aria-label', 'السنة');
    populateSelect(ySel, Array.from({ length: 11 }, (_, i) => new Date().getFullYear() - 5 + i), workYear);
    mSel.addEventListener('change', () => { workMonth = Number(mSel.value); applyPeriod(); });
    ySel.addEventListener('change', () => { workYear = Number(ySel.value); applyPeriod(); });
    tb.appendChild(mSel);
    tb.appendChild(document.createTextNode('/'));
    tb.appendChild(ySel);

    [1, 2].forEach(p => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn' + (workPeriod === p ? ' primary' : '');
      b.dataset.period = String(p);
      const def = PERIODS.find(x => x.id === p);
      b.textContent = def ? def.label : '';
      b.addEventListener('click', () => {
        workPeriod = p;
        Array.from(tb.querySelectorAll('[data-period]')).forEach(x => {
          x.className = 'btn' + (Number(x.dataset.period) === workPeriod ? ' primary' : '');
        });
        applyPeriod();
      });
      tb.appendChild(b);
    });

    const st = document.createElement('span');
    st.className = 'status';
    st.id = 'status';
    tb.appendChild(st);
  }

  /* ================= counts grid ================= */

  function buildGrid() {
    const wrap = document.getElementById('grid');
    if (!wrap) return;
    wrap.replaceChildren();

    const section = document.createElement('section');
    section.className = 'report';
    const head = document.createElement('div');
    head.className = 'report-header';
    head.innerHTML = `<h3>أعداد الوجبات — ${esc(sheet.title)}</h3>`;
    section.appendChild(head);

    const body = document.createElement('div');
    body.className = 'report-body';
    const table = document.createElement('table');
    table.className = 'paper-summary-table counts-editable';
    const thead = document.createElement('thead');
    thead.innerHTML = '<tr><th>الشفت</th>' + sheet.depts.filter(d => !d.finalSum).map(d => `<th>${esc(d.name)}</th>`).join('') + '</tr>';
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    SHIFT_LABELS.forEach((shiftLabel, si) => {
      const tr = document.createElement('tr');
      tr.appendChild(labelCell(shiftLabel));
      sheet.depts.filter(d => !d.finalSum).forEach((d, di) => {
        const col = deptOffset[di] + si;
        const td = document.createElement('td');
        td.className = 'count-cell';
        td.contentEditable = 'true';
        td.spellcheck = false;
        td.dataset.col = String(col);
        td.addEventListener('input', () => onCountInput(td));
        td.addEventListener('blur', () => cleanCountCell(td));
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    body.appendChild(table);
    section.appendChild(body);
    wrap.appendChild(section);
  }

  function labelCell(text) {
    const td = document.createElement('td');
    td.className = 'lbl';
    td.textContent = text;
    return td;
  }

  function onCountInput(td) {
    counts[Number(td.dataset.col)] = toNum(td.textContent);
    refresh();
  }

  function cleanCountCell(td) {
    const cleaned = normalizeDigits(td.textContent).replace(/[^\d.\-]/g, '');
    if (cleaned !== td.textContent) td.textContent = cleaned;
    counts[Number(td.dataset.col)] = toNum(td.textContent);
    refresh();
  }

  async function applyPeriod() {
    await loadGridForPeriod();
    refresh();
  }

  async function loadGridForPeriod() {
    const key = buildPeriodKey(SHEET_ID, workYear, workMonth, workPeriod);
    let cells = null;
    try {
      const g = await Cloud.getGrid(SHEET_ID, key);
      if (g) cells = g.cells;
    } catch (_) { /* fall through to local */ }
    if (!cells) {
      try {
        const r = Storage.getRecord(SHEET_ID, key);
        if (r) cells = r.cells || r;
      } catch (_) { cells = null; }
    }
    const sums = new Array(totalCols).fill(0);
    if (cells) {
      const data = CellCodec.upgrade(cells, sheet);
      const dataRows = Math.max(0, sheet.rows - 3);
      sheet.depts.forEach((d, di) => {
        if (d.finalSum) return;
        for (let s = 0; s < d.span; s++) {
          let sum = 0;
          for (let r = 1; r <= dataRows; r++) sum += toNum(CellCodec.get(data, deptOffset[di] + s + 1, r));
          sums[deptOffset[di] + s] = sum;
        }
      });
    }
    counts = sums;
    INV_TYPES.forEach(t => { invoiceManual[t.key] = {}; loadedId[t.key] = null; });
    return !!cells;
  }

  function refresh() {
    syncPeriodUI();
    renderCountCells();
    INV_TYPES.forEach(t => updateInvoice(t.key));
  }

  function syncPeriodUI() {
    document.querySelectorAll('.inv-period').forEach(el => {
      el.textContent = 'الفترة: ' + rangeText();
    });
    const mSel = document.querySelector('#toolbar select[aria-label="الشهر"]');
    const ySel = document.querySelector('#toolbar select[aria-label="السنة"]');
    if (mSel && Number(mSel.value) !== workMonth) mSel.value = String(workMonth);
    if (ySel && Number(ySel.value) !== workYear) ySel.value = String(workYear);
    document.querySelectorAll('#toolbar [data-period]').forEach(b => {
      b.className = 'btn' + (Number(b.dataset.period) === workPeriod ? ' primary' : '');
    });
  }

  function renderCountCells() {
    document.querySelectorAll('.count-cell').forEach(td => {
      const col = Number(td.dataset.col);
      td.textContent = counts[col] ? String(counts[col]) : '';
    });
  }

  /* ================= invoice sections ================= */

  function buildInvoiceSection(t) {
    const section = document.createElement('section');
    section.className = 'report';
    const head = document.createElement('div');
    head.className = 'report-header';
    head.innerHTML = `<h3>بيان فاتوره — ${esc(t.label)}</h3>
      <div class="report-controls">
        <span class="inv-period">الفترة: ${rangeText()}</span>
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
    sel.addEventListener('change', () => { if (sel.value) loadInvoicePeriod(t.key, sel.value); });
    head.querySelector('[data-save-invoice]').addEventListener('click', () => saveInvoice(t.key));

    invoiceBodies[t.key] = table.querySelector('tbody');
    invoiceFoots[t.key] = table.querySelector('tfoot');
    invoiceBodies[t.key].addEventListener('input', onInvoiceCellInput);
    document.getElementById('invoice').appendChild(section);
  }

  /* Saved page2 invoices (from page2.html) have no _invType: they are told
   * apart by sheetTitle ('جدول تفريغ وجبات كلى نفقة/تأمين') and row labels
   * ('كلى نفقة - …' / 'كلى تامين - …'). Records saved by page10 carry _invType. */
  function recordTypes(r) {
    if (!r) return [];
    if (r._invType === 'naqfa' || r._invType === 'tamin') return [r._invType];
    const types = new Set();
    const title = String(r.sheetTitle || '');
    if (title.includes('نفقة')) types.add('naqfa');
    if (title.includes('تأمين') || title.includes('تامين')) types.add('tamin');
    (r.rows || []).forEach(row => {
      const l = String(row.label || '');
      if (l.includes('نفقة')) types.add('naqfa');
      if (l.includes('تامين') || l.includes('تأمين')) types.add('tamin');
    });
    return Array.from(types);
  }

  function matchesType(r, type) {
    const ts = recordTypes(r);
    return ts.length ? ts.includes(type) : false;
  }

  function periodOfRecord(r) {
    const p = parsePeriodKey(r.periodKey || r.id || '');
    if (p) return p;
    if (r.year && r.month && r.period) return { year: Number(r.year), month: Number(r.month), period: Number(r.period) };
    const m = String(r.periodLabel || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return { year: Number(m[3]), month: Number(m[2]), period: Number(m[1]) >= 16 ? 2 : 1 };
    return null;
  }

  async function populateInvoicePeriodSel(sel, type) {
    sel.replaceChildren();
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = 'اختر فاتورة محفوظة';
    sel.appendChild(ph);
    const entries = [];
    const seenPeriod = new Set(); // one entry per period; cloud list is newest-first
    try {
      const reports = await Cloud.listReports(500, SHEET_ID);
      reports.filter(r => r.sheetId === SHEET_ID && matchesType(r, type)).forEach(r => {
        if (typeof isReportTombstoned === 'function' && isReportTombstoned(r)) return;
        const p = periodOfRecord(r);
        const pk = p ? `${p.year}_${p.month}_P${p.period}` : (r.periodKey || r.id || '');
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
        if (!key || !matchesType(rec, type)) return;
        const p = periodOfRecord({ ...rec, periodKey: rec.periodKey || key });
        const pk = p ? `${p.year}_${p.month}_P${p.period}` : key;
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
        const reports = await Cloud.listReports(500, SHEET_ID);
        rec = reports.find(r => r.id === value) ||
          reports.find(r => r.periodKey === value && matchesType(r, type));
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
    const p = periodOfRecord(rec);
    const dept = INV_TYPES.find(t => t.key === type).dept;
    const rows = reportRows(dept);
    const byLabel = {};
    rec.rows.forEach(r => { byLabel[String(r.label || '').trim()] = r; });
    const foundAny = rows.some(r => byLabel[String(r.label || '').trim()]);
    invoiceManual[type] = {};
    rows.forEach((r, i) => {
      const src = byLabel[String(r.label || '').trim()] || (foundAny ? null : rec.rows[i]);
      if (src) {
        invoiceManual[type][i] = { qty: toNum(src.qty), price: toNum(src.price), total: toNum(src.total) };
      }
    });
    loadedId[type] = (rec._source === 'local' || String(value).startsWith('local:')) ? null : (rec.id || null);
    if (p) { workYear = p.year; workMonth = p.month; workPeriod = p.period; }
    refresh();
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

  async function saveInvoice(type) {
    const invType = INV_TYPES.find(t => t.key === type);
    const { rows: out, grandQty, grandTotal } = computeInvoiceRows(type);
    // Canonical page2 format (same as page2.html saves) so the record matches
    // existing invoices in admin/database; _invType kept as extra discriminator.
    const periodKey = buildPeriodKey(SHEET_ID, workYear, workMonth, workPeriod);
    const payload = {
      sheetId: SHEET_ID,
      sheetTitle: 'جدول تفريغ وجبات ' + invType.label,
      periodKey,
      periodLabel: rangeText(),
      _invType: type,
      year: workYear,
      month: workMonth,
      period: workPeriod,
      rows: out,
      grandTotal,
      uid: profile ? profile.uid : '',
      userName: profile ? (profile.name || profile.email || '') : '',
      savedAt: new Date().toISOString()
    };
    let ok = false;
    let savedId = loadedId[type] || null;
    if (savedId) ok = await updateCloudReport(savedId, payload); // update loaded invoice in place
    if (!ok) {
      try {
        const id = await Cloud.saveReport(payload);
        ok = !!id;
        if (id) savedId = id;
      } catch (_) { ok = false; }
    }
    try {
      const localKey = periodKey + '_' + type;
      const all = JSON.parse(localStorage.getItem('aga_v2_reports') || '{}');
      all[SHEET_ID] = all[SHEET_ID] || {};
      all[SHEET_ID][localKey] = { ...payload, id: localKey };
      localStorage.setItem('aga_v2_reports', JSON.stringify(all));
      ok = true;
    } catch (_) { /* ignore */ }
    if (ok) {
      loadedId[type] = savedId;
      setStatus('✅ تم حفظ الفاتورة — ' + rangeText());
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
    const dept = INV_TYPES.find(t => t.key === type).dept;
    const rows = reportRows(dept);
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
          const di = sheet ? sheet.depts.findIndex(d => d.name === p.dept) : -1;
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

  function updateInvoiceFooter(type) {
    const foot = invoiceFoots[type];
    if (!foot) return;
    const { grandQty, grandTotal } = computeInvoiceRows(type);
    foot.querySelector('.inv-qty').textContent = grandQty;
    foot.querySelector('.inv-grand').textContent = grandTotal;
  }

  function updateInvoice(type) {
    const tbody = invoiceBodies[type];
    if (!tbody) return;
    const dept = INV_TYPES.find(t => t.key === type).dept;
    const rows = reportRows(dept);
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
        <td contenteditable="true" data-inv-cell="qty" data-inv-type="${type}" data-inv-row="${i}">${qty}</td>
        <td contenteditable="true" data-inv-cell="price" data-inv-type="${type}" data-inv-row="${i}">${price}</td>
        <td contenteditable="true" data-inv-cell="total" data-inv-type="${type}" data-inv-row="${i}" class="report-total">${total}</td>`;
      tbody.appendChild(tr);
    });
    const foot = invoiceFoots[type];
    if (foot) {
      foot.querySelector('.inv-qty').textContent = grandQty;
      foot.querySelector('.inv-grand').textContent = grandTotal;
    }
  }

  function printInvoice(t) {
    const { rows: out, grandTotal } = computeInvoiceRows(t.key);
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>فاتوره ${esc(t.label)}</title>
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
    head.innerHTML = `<div class="org-name">${APP_CONFIG.invoiceOrgName}</div><div class="sub">${t.label}</div>`;
    w.document.body.appendChild(head);
    const h2 = w.document.createElement('h2');
    h2.textContent = `فاتوره ${t.label}`;
    w.document.body.appendChild(h2);
    const pl = w.document.createElement('div');
    pl.className = 'period-line';
    pl.textContent = 'الفترة: ' + rangeText();
    w.document.body.appendChild(pl);
    const table = w.document.createElement('table');
    table.innerHTML = '<thead><tr><th>م</th><th class="name">البيان</th><th>الكمية</th><th>السعر</th><th class="total">الإجمالي</th></tr></thead>';
    const tbody = w.document.createElement('tbody');
    out.forEach((r, i) => {
      const tr = w.document.createElement('tr');
      tr.innerHTML = `<td>${i + 1}</td><td class="name">${esc(r.label)}</td><td>${r.qty}</td><td>${r.price}</td><td class="total">${r.total}</td>`;
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    const tfoot = w.document.createElement('tfoot');
    tfoot.innerHTML = `<tr><td colspan="4">إجمالي الفاتوره</td><td>${grandTotal}</td></tr>`;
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

  function parsePeriodKey(key) {
    const m = String(key || '').match(/^page2_(\d{4})_(\d{1,2})_P([12])(?:_(naqfa|tamin))?$/);
    return m ? { year: Number(m[1]), month: Number(m[2]), period: Number(m[3]), invType: m[4] || null } : null;
  }

  return { init };
})();
