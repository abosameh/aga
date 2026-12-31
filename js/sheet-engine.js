/* ============================================================
 * sheet-engine.js — Config-driven meal sheet renderer
 * ------------------------------------------------------------
 * Builds a spreadsheet-like grid from SHEETS config, wires up
 * editing/totals/report aggregation, and delegates persistence
 * to Storage (local) + Cloud (Firestore, when configured).
 *
 * Auth: each action is gated by the logged-in user's permissions
 * (create / read / update / delete / save / search). In local
 * mode (Firebase off) everyone is a guest with full access.
 * ============================================================ */

const SheetApp = (() => {
  let sheet = null;
  let profile = null;
  let grid, statusEl, titleEl, subtitleEl, userChipEl;
  let monthPicker, yearPicker;
  let currentPeriod = 1;
  let dirty = false;
  let savedReports = [];

  const colKeys = [];
  const deptOffset = [];
  let totalCols = 0;
  let reportRows = [];

  /* ---------- initialization ---------- */

  function init(sheetId) {
    sheet = SHEETS.find(s => s.id === sheetId);
    if (!sheet) throw new Error('Unknown sheet: ' + sheetId);

    grid = document.getElementById('grid');
    statusEl = document.getElementById('status');
    titleEl = document.getElementById('sheetTitle');
    subtitleEl = document.getElementById('headerSubtitle');
    userChipEl = document.getElementById('userChip');

    totalCols = sheet.depts.reduce((sum, d) => sum + d.span, 0);
    colKeys.length = 0;
    deptOffset.length = 0;
    let offset = 0;
    sheet.depts.forEach(d => {
      deptOffset.push(offset);
      for (let i = 0; i < d.span; i++) colKeys.push(`C${offset + i + 1}`);
      offset += d.span;
    });

    reportRows = resolveReports(sheetId);

    const now = currentMonthYear();
    monthPicker = document.getElementById('monthPicker');
    yearPicker = document.getElementById('yearPicker');
    const initial = {
      month: APP_CONFIG.defaultMonth || now.month,
      year: APP_CONFIG.defaultYear || now.year
    };
    populateSelect(monthPicker, Array.from({ length: 12 }, (_, i) => i + 1), initial.month);
    populateSelect(yearPicker, Array.from({ length: 11 }, (_, i) => now.year - 5 + i), initial.year);

    document.getElementById('currentYear').textContent = new Date().getFullYear();

    return bootstrap();
  }

  async function bootstrap() {
    /* Render the grid shell first so the table appears immediately;
     * auth, permissions and cloud/local data hydrate afterwards.
     * Saved data is still only applied after the permission gate below. */
    buildGrid();
    buildReportRows();
    updateHeader();

    if (await Auth.guardBootstrap()) return;

    /* Wait for auth state to settle before reading the profile —
     * avoids the onAuthStateChanged initial-callback race. */
    const sdk = await FirebaseInit.ready();
    const fbUser = sdk ? await FirebaseInit.currentUser() : null;
    profile = await Auth.currentProfile();

    /* Firebase on but not signed in → login page */
    if (sdk && !fbUser) {
      window.location.href = `auth.html?return=${encodeURIComponent(window.location.pathname)}`;
      return;
    }

    /* Permission gate: read/view required */
    if (!Auth.can(profile, sheet.id, 'read')) {
      document.body.innerHTML = forbiddenHtml();
      return;
    }

    if (userChipEl) {
      userChipEl.textContent = profile.name || profile.displayName || profile.email || (profile.isGuest ? 'وضع محلي' : '');
    }

    setStatusEl('جاهز');
    bindToolbar();
    wirePeriodSync();
    applyPermissions();
    await Promise.all([refreshSavedReports(), loadOnlineSilent()]);
    return;
  }

  function forbiddenHtml() {
    return `
      <div style="text-align:center;padding:80px 20px;font-family:'Cairo',sans-serif;direction:rtl">
        <h2 style="color:#c62828">غير مسموح لك بعرض هذه الصفحة</h2>
        <p style="color:#64748b;margin:12px 0 24px">يرجى التواصل مع المسؤول لمنحك صلاحية الوصول.</p>
        <a href="index.html" style="padding:10px 22px;background:#1565c0;color:#fff;border-radius:8px;text-decoration:none;font-weight:700">العودة للرئيسية</a>
      </div>`;
  }

  function resolveReports(sheetId) {
    const def = REPORTS[sheetId];
    if (typeof def === 'string') return resolveReports(def);
    return def || [];
  }

  /* Build the static report rows once; updateReport() then only
   * refreshes cell values. */
  function reportBodies() {
    return Array.from(document.querySelectorAll('tbody[id^="reportBody"]'));
  }

  function reportRowEl(index) {
    let remaining = index;
    for (const body of reportBodies()) {
      if (remaining < body.children.length) return body.children[remaining];
      remaining -= body.children.length;
    }
    return null;
  }

  function buildReportRows() {
    const bodies = reportBodies();
    if (!bodies.length || !reportRows.length) return;
    bodies.forEach(body => { body.innerHTML = ''; });
    const perBody = bodies.length > 1 ? Math.ceil(reportRows.length / bodies.length) : reportRows.length;
    reportRows.forEach((row, i) => {
      const bodyIdx = Math.min(Math.floor(i / perBody), bodies.length - 1);
      const tr = document.createElement('tr');
      if (i < 3 && /عمال غاز/.test(row.label)) tr.className = 'report-gas';
      tr.innerHTML = `
        <td class="report-num">${i - bodyIdx * perBody + 1}</td>
        <td class="report-name">${esc(row.label)}</td>
        <td class="report-qty">0</td>
        <td class="report-price">${esc(row.price)}</td>
        <td class="report-total">0</td>`;
      bodies[bodyIdx].appendChild(tr);
    });
  }

  /* ---------- grid building ---------- */

  function buildGrid() {
    const table = document.createElement('table');
    table.className = 'waffle';
    table.setAttribute('aria-labelledby', 'sheetTitle');

    const caption = document.createElement('caption');
    caption.textContent = sheet.title;
    caption.hidden = true;
    table.appendChild(caption);

    const colgroup = document.createElement('colgroup');
    const dateCol = document.createElement('col');
    dateCol.style.width = '60px';
    colgroup.appendChild(dateCol);
    sheet.depts.forEach(d => {
      for (let i = 0; i < d.span; i++) {
        const col = document.createElement('col');
        col.style.width = d.finalSum ? '88px' : '36px';
        colgroup.appendChild(col);
      }
    });
    table.appendChild(colgroup);

    /* Header: dept row (with colspan) + shift row */
    const thead = document.createElement('thead');
    const deptRow = document.createElement('tr');
    const dateHead = document.createElement('th');
    dateHead.className = 'th-date';
    dateHead.textContent = 'التاريخ';
    dateHead.rowSpan = 2;
    deptRow.appendChild(dateHead);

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
        sheet.depts.forEach(d => {
          sheet.shifts.labels.forEach(label => {
            const th = document.createElement('th');
            th.className = 'th-shift';
            th.textContent = label;
            shiftRow.appendChild(th);
          });
        });
      }
      thead.appendChild(shiftRow);
    }
    table.appendChild(thead);

    /* Body: data rows, then totals / price / grand-total rows */
    const tbody = document.createElement('tbody');
    const ROWS = sheet.rows;
    for (let r = 1; r <= ROWS; r++) {
      const isTotal = r === ROWS - 2;
      const isPrice = r === ROWS - 1;
      const isFinal = r === ROWS;
      const tr = document.createElement('tr');
      if (isTotal || isFinal) tr.className = 'total-row';
      if (isPrice) tr.className = 'price-row';

      const dateCell = document.createElement('td');
      dateCell.contentEditable = !isTotal && !isFinal;
      dateCell.spellcheck = false;
      dateCell.textContent = isTotal ? 'الإجمالي' : isPrice ? 'السعر' : isFinal ? 'المجموع' : '';
      if (isTotal || isFinal) { dateCell.style.fontWeight = 'bold'; dateCell.style.background = '#b4c6e7'; }
      if (!isTotal && !isPrice && !isFinal) {
        dateCell.addEventListener('blur', () => cleanCell(dateCell, /[^\d/]/g));
      }
      tr.appendChild(dateCell);

      for (let c = 0; c < totalCols; c++) {
        const td = document.createElement('td');
        td.contentEditable = !isTotal && !isFinal;
        td.spellcheck = false;
        td.setAttribute('aria-label', `الصف ${r}، عمود ${colKeys[c]}`);

        const isFinalCol = sheet.depts.some(d => d.finalSum) && c === totalCols - 1;
        if (isFinalCol) {
          td.contentEditable = false;
          td.style.background = '#e3f2fd';
          td.style.fontWeight = 'bold';
        }
        if (isPrice && !isFinalCol) {
          td.textContent = sheet.prices && sheet.prices[c] !== undefined ? String(sheet.prices[c]) : '';
        }
        if (!isTotal && !isFinal && !isFinalCol) {
          td.addEventListener('blur', () => cleanCell(td, /[^\d.\-]/g));
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    grid.replaceChildren(table);

    table.querySelectorAll('td[contenteditable="true"]').forEach(td => {
      td.addEventListener('dblclick', () => {
        td.focus();
        const sel = window.getSelection();
        if (sel) sel.selectAllChildren(td);
      });
      td.addEventListener('input', () => {
        dirty = true;
        setStatusEl('تم التعديل — لم يتم الحفظ بعد');
        calculateTotals();
      });
      td.addEventListener('keydown', e => {
        if (e.key === 'Tab' || e.key === '+') {
          e.preventDefault();
          const cells = Array.from(grid.querySelectorAll('td[contenteditable="true"]'));
          focusCell(cells[cells.indexOf(td) + 1]);
        } else if (['Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          moveFocus(td, e.key);
        }
      });
    });
    calculateTotals();
  }

  /* ---------- totals & reports ---------- */

  function calculateTotals() {
    const rows = grid.querySelectorAll('tbody tr');
    const ROWS = sheet.rows;
    const totalRow = rows[ROWS - 3];
    const priceRow = rows[ROWS - 2];
    const finalRow = rows[ROWS - 1];
    if (!totalRow) return;
    const finalSumCol = sheet.depts.some(d => d.finalSum) ? totalCols - 1 : -1;

    for (let c = 0; c < totalCols; c++) {
      const tdTotal = totalRow.children[c + 1];
      const tdPrice = priceRow.children[c + 1];
      const tdFinal = finalRow.children[c + 1];
      if (!tdTotal || !tdPrice || !tdFinal) continue;
      let sum = 0;
      for (let r = 0; r < ROWS - 3; r++) sum += toNum(rows[r].children[c + 1]?.textContent);
      tdTotal.textContent = sum ? fmt(sum) : '';
      tdFinal.textContent = tdTotal.textContent ? fmt(toNum(tdTotal.textContent) * toNum(tdPrice.textContent)) : '';
    }

    const finalCell = finalRow.children[finalSumCol + 1];
    if (finalCell && sheet.depts.some(d => d.finalSum)) {
      let grand = 0;
      for (let c = 0; c < totalCols - 1; c++) grand += toNum(finalRow.children[c + 1]?.textContent);
      finalCell.textContent = grand ? fmt(grand) : '';
    }

    updateReport();
    buildPaperSummary();
  }

  function cleanCell(el, stripRe) {
    const cleaned = normalizeDigits(el.textContent).replace(stripRe, '');
    if (cleaned !== el.textContent) {
      el.textContent = cleaned;
      dirty = true;
      calculateTotals();
    }
  }

  function focusCell(el) {
    if (!el) return;
    el.focus();
    const s = window.getSelection();
    if (s) s.selectAllChildren(el);
  }

  function moveFocus(td, key) {
    const cells = Array.from(grid.querySelectorAll('td[contenteditable="true"]'));
    const i = cells.indexOf(td);
    if (i < 0) return;
    const firstRow = grid.querySelector('tbody tr');
    const perRow = firstRow ? firstRow.querySelectorAll('td[contenteditable="true"]').length : 1;
    let delta = 0;
    if (key === 'ArrowUp') delta = -perRow;
    else if (key === 'ArrowDown' || key === 'Enter') delta = perRow;
    else if (key === 'ArrowLeft') delta = 1;    /* RTL: left = next column */
    else if (key === 'ArrowRight') delta = -1;  /* RTL: right = previous column */
    focusCell(cells[i + delta]);
  }

  function sumPairs(pairs) {
    const rows = grid.querySelectorAll('tbody tr');
    const totalRow = rows[sheet.rows - 3];
    if (!totalRow) return 0;
    const shiftIndex = { shift1: 0, shift2: 1, shift3: 2, breakfast: 0, lunch: 1, dinner: 2 };
    let total = 0;
    pairs.forEach(({ dept, shift }) => {
      const di = sheet.depts.findIndex(d => d.name === dept);
      if (di < 0) return;
      const col = deptOffset[di] + (shiftIndex[shift] ?? 0);
      total += toNum(totalRow.children[col + 1]?.textContent);
    });
    return total;
  }

  function updateReport() {
    if (!reportBodies().length || !reportRows.length) return;
    let grandQty = 0, grandTotal = 0;
    reportRows.forEach((row, i) => {
      const qty = sumPairs(row.pairs);
      const total = qty * row.price;
      grandQty += qty;
      grandTotal += total;
      const tr = reportRowEl(i);
      if (!tr) return;
      setCell(tr, 1, row.label);
      setCell(tr, 2, qty);
      setCell(tr, 3, row.price);
      setCell(tr, 4, total);
    });
    setText('reportGrandQty', grandQty);
    setText('reportGrandVal', grandTotal);
  }

  /* Paper-style summary: meals as bands (qty / unit-price / total) with
   * categories as columns, plus a grand total. Config-gated (sheet.paperSummary). */
  function buildPaperSummary() {
    const section = document.getElementById('paperSummarySection');
    const wrap = document.getElementById('paperSummary');
    if (!section || !wrap || !sheet.paperSummary) return;

    const rows = grid.querySelectorAll('tbody tr');
    const totalRow = rows[sheet.rows - 3];
    const priceRow = rows[sheet.rows - 2];
    if (!totalRow || !priceRow) return;

    const cats = [];
    sheet.depts.forEach((d, di) => { if (!d.finalSum) cats.push({ name: d.name, offset: deptOffset[di], span: d.span }); });

    const meals = ['فطار', 'غداء', 'عشاء'];
    const flatLabels = sheet.shifts && sheet.shifts.flat ? sheet.shifts.labels : null;
    /* Column of meal m within a category: by shift label when the
     * sheet has flat shift labels (page1 spans are 1–3, not always
     * breakfast/lunch/dinner), else the m-th column of the span. */
    function colOf(c, m) {
      if (flatLabels) {
        const idx = flatLabels.slice(c.offset, c.offset + c.span).indexOf(meals[m]);
        if (idx >= 0) return c.offset + idx;
        /* single-column department with a blank shift label: its only
         * column belongs to the breakfast band (e.g. لبن تعقيم) */
        return c.span === 1 && m === 0 ? c.offset : -1;
      }
      return m < c.span ? c.offset + m : -1;
    }
    const qty = []; const price = [];
    for (let m = 0; m < 3; m++) { qty[m] = []; price[m] = []; }
    cats.forEach((c, ci) => {
      for (let m = 0; m < 3; m++) {
        const col = colOf(c, m);
        qty[m][ci] = col >= 0 ? toNum(totalRow.children[col + 1] ? totalRow.children[col + 1].textContent : 0) : 0;
        price[m][ci] = col >= 0 ? toNum(priceRow.children[col + 1] ? priceRow.children[col + 1].textContent : 0) : 0;
      }
    });

    const table = document.createElement('table');
    table.className = 'paper-summary-table';
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    hr.innerHTML = '<th>الوجبة</th>' + cats.map(c => `<th>${esc(c.name)}</th>`).join('') + '<th>الأجمالي</th>';
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    let grand = 0;
    meals.forEach((meal, m) => {
      const qr = document.createElement('tr');
      qr.innerHTML = `<td class="lbl">${meal}</td>` + cats.map((c, ci) => `<td>${qty[m][ci] || ''}</td>`).join('') + '<td></td>';
      tbody.appendChild(qr);

      const pr = document.createElement('tr');
      pr.innerHTML = '<td class="lbl">ثمن الوجبة</td>' + cats.map((c, ci) => `<td>${price[m][ci] || ''}</td>`).join('') + '<td></td>';
      tbody.appendChild(pr);

      let mealTotal = 0;
      const tr = document.createElement('tr');
      tr.className = 'meal-total';
      let cells = '<td class="lbl">الأجمالي</td>';
      cats.forEach((c, ci) => {
        const t = qty[m][ci] * price[m][ci];
        mealTotal += t;
        cells += `<td>${t ? fmt(t) : ''}</td>`;
      });
      cells += `<td>${mealTotal ? fmt(mealTotal) : ''}</td>`;
      tr.innerHTML = cells;
      grand += mealTotal;
      tbody.appendChild(tr);
    });

    const gr = document.createElement('tr');
    gr.className = 'grand';
    gr.innerHTML = `<td class="lbl" colspan="${cats.length + 1}">الأجــمـــالــى</td><td>${grand ? fmt(grand) : ''}</td>`;
    tbody.appendChild(gr);

    table.appendChild(tbody);
    wrap.replaceChildren(table);
    section.style.display = '';
  }

  /* Print the paper-style summary with the form's header + signatures. */
  function printPaperSummary() {
    const table = document.querySelector('#paperSummary .paper-summary-table');
    if (!table) { setStatusEl('لا يوجد بيان للطباعة'); return; }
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
  .title { text-align: center; font-size: 12pt; font-weight: 800; margin: 8px 0 2px; }
  .period { text-align: center; font-size: 10pt; margin-bottom: 10px; }
  table { border-collapse: collapse; width: 100%; font-size: 9pt; }
  th, td { border: 1px solid #333; padding: 4px 6px; text-align: center; }
  th { background: #e3ecf7; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  td.lbl { text-align: right; font-weight: 700; background: #eef3f8; white-space: nowrap; }
  tr.meal-total td { background: #d9e2f3; font-weight: 700; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  tr.grand td { background: #d9e2f3; color: #000; font-weight: 800; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .signatures { display: flex; justify-content: space-around; margin-top: 44px; font-size: 10pt; }
  .signatures div { text-align: center; }
  .signatures .line { margin-top: 22px; }
</style></head><body></body></html>`);

    const head = w.document.createElement('div');
    head.className = 'head';
    head.innerHTML = `<div class="org">${APP_CONFIG.ministryName}</div>
      <div class="sub">${APP_CONFIG.hospitalName} — قسم التغذية</div>`;
    w.document.body.appendChild(head);

    const title = w.document.createElement('div');
    title.className = 'title';
    const h3 = document.querySelector('#paperSummarySection h3');
    title.textContent = h3 ? h3.textContent : 'بيان الإجمالي';
    w.document.body.appendChild(title);

    const period = w.document.createElement('div');
    period.className = 'period';
    period.textContent = `عن الفترة: ${periodRangeLabel(getYear(), getMonth(), currentPeriod)}`;
    w.document.body.appendChild(period);

    w.document.body.appendChild(table.cloneNode(true));

    const sigs = w.document.createElement('div');
    sigs.className = 'signatures';
    ['المدير المالي و الإداري', 'مدير المستشفى'].forEach(role => {
      const d = w.document.createElement('div');
      d.innerHTML = `<strong>${role}</strong><div class="line">____________</div>`;
      sigs.appendChild(d);
    });
    w.document.body.appendChild(sigs);

    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  function setCell(row, index, value) {
    const cell = row.children[index];
    if (cell) cell.textContent = value;
  }

  /* ---------- header / period ---------- */

  function updateHeader() {
    if (!titleEl) return;
    titleEl.textContent = `${sheet.title} — ${periodRangeLabel(getYear(), getMonth(), currentPeriod)}`;
    document.title = titleEl.textContent;
    if (subtitleEl) {
      subtitleEl.textContent = `بيان فاتورة ${APP_CONFIG.hospitalName} عن الفترة: ${currentPeriod === 1 ? 'من ١ إلى ١٥' : 'من ١٦ إلى نهاية الشهر'}`;
    }
  }

  function getMonth() { return Number(monthPicker.value); }
  function getYear() { return Number(yearPicker.value); }
  function periodKey() { return buildPeriodKey(sheet.id, getYear(), getMonth(), currentPeriod); }

  function wirePeriodSync() {
    [monthPicker, yearPicker].forEach(select => {
      select.addEventListener('change', () => {
        currentPeriod = detectPeriodFromDates();
        updateHeader();
        setStatusEl(`الفترة الحالية: ${currentPeriod} — ${periodKey()}`);
      });
    });
  }

  function detectPeriodFromDates() {
    const firstDateCell = grid.querySelector('tbody tr td:first-child');
    const text = firstDateCell ? normalizeDigits(firstDateCell.textContent.trim()) : '';
    const m = text.match(/^(\d{1,2})\//);
    return m ? (Number(m[1]) <= 15 ? 1 : 2) : currentPeriod;
  }

  /* ---------- serialization ---------- */

  function serialize() {
    const data = { _v: CellCodec.VERSION };
    const ROWS = sheet.rows;
    const dataRows = ROWS - 3;
    const finalSumCol = sheet.depts.some(d => d.finalSum) ? totalCols - 1 : -1;
    const rows = grid.querySelectorAll('tbody tr');
    for (let ri = 0; ri < dataRows; ri++) {
      const row = rows[ri];
      data[`date${ri + 1}`] = row.children[0].textContent.trim();
      for (let c = 0; c < totalCols; c++) {
        if (c === finalSumCol) continue;
        const value = row.children[c + 1].textContent.trim();
        if (value) data[CellCodec.key(c + 1, ri + 1)] = value;
      }
    }
    const priceRow = rows[ROWS - 2];
    if (priceRow) {
      data.price = [];
      for (let c = 0; c < totalCols; c++) {
        if (c === finalSumCol) { data.price.push(''); continue; }
        data.price.push(priceRow.children[c + 1]?.textContent.trim() || '');
      }
    }
    return data;
  }

  /* Positional shape fingerprint (dept spans + final-sum columns + rows)
   * and dept-name fingerprint, stored in _meta at save time. Shape mismatch
   * blocks loading (columns would scramble); name-only mismatch (rename or
   * equal-span reorder) warns but still applies positionally. */
  function configSignature() {
    const s = sheet.depts.map(d => `${d.span}${d.finalSum ? 'F' : ''}`).join('-') + '|' + sheet.rows;
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return 'v' + h.toString(36);
  }

  function configNameSig() {
    const s = sheet.depts.map(d => d.name).join('-');
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return 'n' + h.toString(36);
  }

  function sigOk(rec) {
    return !rec || !rec._meta || !rec._meta.configSig || rec._meta.configSig === configSignature();
  }

  function applyData(raw, meta) {
    if (meta && meta.configSig && meta.configSig !== configSignature()) {
      setStatusEl(`⚠️ توجد بيانات محفوظة بتقسيم جدول مختلف (${meta.configSig}) — لم يتم تحميلها؛ احفظ البيانات الحالية أولاً للتحديث`);
      return false;
    }
    if (meta && meta.configName && meta.configName !== configNameSig()) {
      setStatusEl('⚠️ تحميل بيانات بأسماء/ترتيب أقسام مختلفة — تحقق من الأعمدة قبل الحفظ');
      var __nameWarn = true;
    }
    const ROWS = sheet.rows;
    const dataRows = ROWS - 3;
    const finalSumCol = sheet.depts.some(d => d.finalSum) ? totalCols - 1 : -1;
    const data = CellCodec.upgrade(raw, sheet);
    const rows = grid.querySelectorAll('tbody tr');
    for (let ri = 0; ri < dataRows; ri++) {
      const row = rows[ri];
      row.children[0].textContent = data[`date${ri + 1}`] || '';
      for (let c = 0; c < totalCols; c++) {
        if (c === finalSumCol) continue;
        row.children[c + 1].textContent = CellCodec.get(data, c + 1, ri + 1);
      }
    }
    const priceRow = rows[ROWS - 2];
    if (priceRow) {
      for (let c = 0; c < totalCols; c++) {
        if (c === finalSumCol) continue;
        priceRow.children[c + 1].textContent = (Array.isArray(data.price) && data.price[c]) || '';
      }
      for (let c = 0; c < totalCols; c++) {
        if (c === finalSumCol) continue;
        if ((priceRow.children[c + 1]?.textContent || '').trim() === '' && sheet.prices && sheet.prices[c] !== undefined) {
          priceRow.children[c + 1].textContent = String(sheet.prices[c]);
        }
      }
    }
    calculateTotals();
    currentPeriod = detectPeriodFromDates();
    updateHeader();
    return __nameWarn ? 'warn' : undefined;
  }

  /* ---------- permissions ---------- */

  function can(perm) { return Auth.can(profile, sheet.id, perm); }

  function applyPermissions() {
    if (!can('update')) {
      grid.querySelectorAll('td[contenteditable]').forEach(td => td.removeAttribute('contenteditable'));
    }
    const gated = {
      save: ['saveLocalBtn', 'saveOnlineBtn', 'saveReportCloudBtn'],
      read: ['loadLocalBtn', 'loadOnlineBtn'],
      delete: ['clearBtn'],
      search: ['reportSearch']
    };
    Object.entries(gated).forEach(([perm, ids]) => {
      const allowed = can(perm);
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = !allowed;
      });
    });
    Object.entries({ read: ['printSheet', 'exportCsv', 'printReport', 'printPaperSummary'] }).forEach(([perm, actions]) => {
      const allowed = can(perm);
      actions.forEach(action => {
        const el = document.querySelector(`[data-action="${action}"]`);
        if (el) el.disabled = !allowed;
      });
    });
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.style.display = FirebaseInit.isConfigured() && !profile.isGuest ? '' : 'none';
    }
    const adminLink = document.getElementById('adminLink');
    if (adminLink) adminLink.style.display = (profile && profile.role === 'admin') ? '' : 'none';
    const pwdBtn = document.getElementById('changePwdBtn');
    if (pwdBtn) pwdBtn.style.display = FirebaseInit.isConfigured() && !profile.isGuest ? '' : 'none';
  }

  /* ---------- local persistence (grid management) ---------- */

  function save() {
    if (!can('save')) { setStatusEl('غير مسموح لك بحفظ هذه الصفحة'); return; }
    const data = serialize();
    const key = periodKey();
    Storage.saveRecord(sheet.id, key, { cells: data, _meta: { period: currentPeriod, month: getMonth(), year: getYear(), configSig: configSignature(), configName: configNameSig() } });
    dirty = false;
    setStatusEl(`✅ تم الحفظ محلياً للفترة ${key}`);
  }

  function load() {
    const key = periodKey();
    const record = dropTombstonedGrid(Storage.getRecord(sheet.id, key), key);
    if (!record) { setStatusEl(`⚠️ لا توجد بيانات محفوظة لهذه الفترة: ${key}`); return; }
    if (applyData(record.cells || record, record._meta) !== undefined) return;
    setStatusEl(`✅ تم التحميل محلياً للفترة ${key}`);
  }

  function clear() {
    if (!can('delete')) { setStatusEl('غير مسموح لك بمسح هذه الصفحة'); return; }
    if (!confirm('هل تريد مسح جميع البيانات؟')) return;
    const ROWS = sheet.rows;
    const finalSumCol = sheet.depts.some(d => d.finalSum) ? totalCols - 1 : -1;
    grid.querySelectorAll('tbody tr').forEach((row, ri) => {
      if (ri === ROWS - 3 || ri === ROWS - 1) return;
      row.children[0].textContent = '';
      for (let c = 1; c <= totalCols; c++) {
        if (c - 1 === finalSumCol) continue;
        row.children[c].textContent = '';
      }
    });
    const priceRow = grid.querySelectorAll('tbody tr')[ROWS - 2];
    if (priceRow) {
      priceRow.children[0].textContent = 'السعر';
      for (let c = 0; c < totalCols; c++) {
        if (c === finalSumCol) continue;
        priceRow.children[c + 1].textContent = sheet.prices && sheet.prices[c] !== undefined ? String(sheet.prices[c]) : '';
      }
    }
    calculateTotals();
    Storage.deleteRecord(sheet.id, periodKey());
    setStatusEl('تم المسح');
  }

  function applyPeriod(period) {
    const year = getYear(), month = getMonth();
    if (!month || !year) { setStatusEl('يرجى اختيار الشهر والسنة أولاً'); return; }
    const start = period === 1 ? 1 : 16;
    const end = period === 1 ? 15 : daysInMonth(year, month);
    const rows = grid.querySelectorAll('tbody tr');
    let count = 0;
    rows.forEach((tr, ri) => {
      if (ri >= sheet.rows - 3) return;
      const day = start + ri;
      if (day <= end) { tr.children[0].textContent = `${day}/${month}/${year}`; count++; }
      else tr.children[0].textContent = '';
    });
    currentPeriod = period;
    updateHeader();
    setStatusEl(`تم تطبيق التاريخ على ${count} صف — ${periodKey()}`);
  }

  /* ---------- cloud persistence (Firestore) ---------- */

  async function saveOnline() {
    if (!can('save')) { setStatusEl('غير مسموح لك بحفظ هذه الصفحة'); return; }
    const data = serialize();
    const key = periodKey();
    const meta = { period: currentPeriod, month: getMonth(), year: getYear(), configSig: configSignature(), configName: configNameSig() };

    /* always keep the local mirror (offline fallback) */
    Storage.saveRecord(sheet.id, key, { cells: data, _meta: meta });
    dirty = false;

    if (!FirebaseInit.isConfigured()) {
      setStatusEl(`✅ تم الحفظ محلياً للفترة ${key} (الوضع المحلي)`);
      return;
    }
    setStatusEl('جاري الحفظ أونلاين...');
    const ok = await Cloud.saveGrid(sheet.id, key, { cells: data, _meta: meta });
    setStatusEl(ok ? `✅ تم الحفظ أونلاين للفترة ${key}` : '❌ فشل الحفظ أونلاين: تحقق من الاتصال والصلاحيات');
  }

  function recordTs(r) {
    if (!r) return 0;
    return Math.max(timestampOf(r.updatedAt), timestampOf(r.savedAt));
  }

  function pickRecord(cloudRec, localRec) {
    if (!cloudRec) return localRec;
    if (!localRec) return cloudRec;
    return recordTs(localRec) > recordTs(cloudRec) + 30000 ? localRec : cloudRec;
  }

  /* Prefer the newest record whose config shape matches the current sheet;
   * fall back to the other source before giving up to the mismatch warning. */
  function pickUsableRecord(cloudRec, localRec) {
    const rec = pickRecord(cloudRec, localRec);
    if (sigOk(rec)) return rec;
    const other = rec === cloudRec ? localRec : cloudRec;
    return sigOk(other) ? other : rec;
  }

  function dropTombstonedGrid(rec, key) {
    return rec && typeof isTombstoned === 'function' && isTombstoned('grids', key, recordTs(rec)) ? null : rec;
  }

  async function loadOnline() {
    const key = periodKey();
    let cloudRec = null;
    if (FirebaseInit.isConfigured()) {
      setStatusEl('جاري التحميل أونلاين...');
      cloudRec = await Cloud.getGrid(sheet.id, key);
    }
    const localRec = dropTombstonedGrid(Storage.getRecord(sheet.id, key), key);
    cloudRec = dropTombstonedGrid(cloudRec, key);
    const rec = pickUsableRecord(cloudRec, localRec);
    if (rec) {
      if (applyData(rec.cells || rec, rec._meta) !== undefined) return;
      setStatusEl(rec === cloudRec ? `✅ تم التحميل أونلاين للفترة ${key}` : `✅ تم التحميل محلياً للفترة ${key}`);
    } else {
      setStatusEl(`⚠️ لا توجد بيانات محفوظة للفترة ${key}`);
    }
  }

  async function loadOnlineSilent() {
    const key = periodKey();
    /* Apply the local copy immediately so data paints without waiting
     * for the network; the cloud copy replaces it only if it wins. */
    const localRec = dropTombstonedGrid(Storage.getRecord(sheet.id, key), key);
    if (localRec && sigOk(localRec)) applyData(localRec.cells || localRec, localRec._meta);
    let cloudRec = null;
    if (FirebaseInit.isConfigured()) cloudRec = await Cloud.getGrid(sheet.id, key);
    cloudRec = dropTombstonedGrid(cloudRec, key);
    const rec = pickUsableRecord(cloudRec, localRec);
    if (rec && rec !== localRec) applyData(rec.cells || rec, rec._meta);
  }

  /* ---------- cloud reports (saved invoices) ---------- */

  async function refreshSavedReports() {
    const wrap = document.getElementById('savedReports');
    if (!wrap) return;
    if (!FirebaseInit.isConfigured()) {
      wrap.innerHTML = '<div class="empty">الوضع المحلي — الفاتورات السحابية غير متاحة</div>';
      return;
    }
    savedReports = await Cloud.listReports(200, sheet.id);
    renderSavedReports();
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  const byReportPeriod = typeof compareReportsByPeriod === 'function' ? compareReportsByPeriod : (a, b) => {
    const per = r => {
      const m = String(r && (r.periodKey || r.id) || '').match(/(\d{4})_(\d{1,2})_P([12])/);
      if (m) return [+m[1], +m[2], +m[3]];
      const d = String(r && r.periodLabel || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
      return d ? [+d[3], +d[2], +d[1] >= 16 ? 2 : 1] : [0, 0, 0];
    };
    const ts = r => { const v = r && r.createdAt; return !v ? 0 : typeof v.toDate === 'function' ? v.toDate().getTime() : v.seconds ? v.seconds * 1000 : (Date.parse(v) || 0); };
    const pa = per(a), pb = per(b);
    return (pb[0] - pa[0]) || (pb[1] - pa[1]) || (pb[2] - pa[2]) || (ts(b) - ts(a));
  };

  function renderSavedReports() {
    const wrap = document.getElementById('savedReports');
    if (!wrap) return;
    if (!savedReports.length) {
      wrap.innerHTML = '<div class="empty">لا توجد فاتورات محفوظة بعد.</div>';
      return;
    }
    const list = document.createElement('ul');
    list.className = 'saved-reports-list';
    [...savedReports].sort(byReportPeriod).forEach(rep => {
      const li = document.createElement('li');
      const title = esc(`${rep.sheetTitle || rep.sheetId} — ${rep.periodLabel || rep.periodKey || ''}`);
      const meta = esc(rep.userName || '');
      const when = rep.createdAt ? new Date(rep.createdAt.seconds ? rep.createdAt.seconds * 1000 : rep.createdAt).toLocaleString('ar-EG') : '';
      li.innerHTML = `
        <div>
          <div class="sr-title">${title}</div>
          <div class="sr-meta">${meta} • ${esc(when)}</div>
        </div>
        <div class="sr-actions">
          <span class="sr-total">الإجمالي: ${esc(rep.grandTotal ?? 0)}</span>
          <button class="btn btn-sm" data-dl="${esc(rep.id)}">⬇️ تنزيل</button>
          <button class="btn btn-sm btn-danger" data-del="${esc(rep.id)}">🗑️</button>
        </div>`;
      li.querySelector('[data-dl]').onclick = () => downloadSavedReport(rep);
      li.querySelector('[data-del]').onclick = () => deleteSavedReport(rep.id, rep);
      list.appendChild(li);
    });
    wrap.replaceChildren(list);
  }

  function filterSavedReports(query) {
    query = String(query || '').trim();
    const wrap = document.getElementById('savedReports');
    if (!wrap) return;
    wrap.querySelectorAll('li').forEach(li => {
      li.style.display = (!query || li.textContent.includes(query)) ? '' : 'none';
    });
  }

  async function saveReportCloud(btn) {
    if (!can('save')) { setStatusEl('غير مسموح لك بحفظ الفاتوره'); return; }
    if (!FirebaseInit.isConfigured()) { setStatusEl('الوضع المحلي — لا يمكن حفظ الفاتوره أونلاين'); return; }
    const bodies = reportBodies();
    const section = btn && btn.closest ? btn.closest('section.report') : null;
    let rowIdx = reportRows.map((r, i) => i);
    let sectionTitle = sheet.title;
    if (section && bodies.length > 1) {
      const secBody = section.querySelector('tbody[id^="reportBody"]');
      const bodyIdx = bodies.indexOf(secBody);
      if (bodyIdx >= 0) {
        const perBody = Math.ceil(reportRows.length / bodies.length);
        rowIdx = rowIdx.filter(i => Math.min(Math.floor(i / perBody), bodies.length - 1) === bodyIdx);
        const h3 = (section.querySelector('.report-header h3')?.textContent || '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/^بيان فاتوره\s*—\s*/, '').trim();
        if (h3) sectionTitle = 'جدول تفريغ وجبات ' + h3;
      }
    }
    const rows = rowIdx.map(i => {
      const r = reportRows[i];
      const qty = sumPairs(r.pairs);
      return { label: r.label, price: r.price, qty, total: qty * r.price };
    });
    const grand = rows.reduce((s, r) => s + r.total, 0);
    setStatusEl('جاري حفظ الفاتوره...');
    const id = await Cloud.saveReport({
      sheetId: sheet.id,
      sheetTitle: sectionTitle,
      periodKey: periodKey(),
      periodLabel: periodRangeLabel(getYear(), getMonth(), currentPeriod),
      rows,
      grandTotal: grand,
      uid: profile.uid,
      userName: profile.name || (profile.email || '')
    });
    setStatusEl(id ? '✅ تم حفظ الفاتوره في السحابة' : '❌ فشل حفظ الفاتوره');
    await refreshSavedReports();
  }

  function downloadSavedReport(rep) {
    const rows = [['#', 'البيان', 'الكمية', 'السعر', 'الإجمالي']];
    (rep.rows || []).forEach((r, i) => rows.push([i + 1, r.label, r.qty, r.price, r.total]));
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${rep.sheetId || 'report'}_${(rep.periodKey || '').replace(/[^a-z0-9_]/gi, '')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function deleteSavedReport(id, meta) {
    if (!can('delete')) { setStatusEl('غير مسموح لك بحذف الفاتورات'); return; }
    if (!confirm('حذف هذه الفاتوره؟')) return;
    const ok = await Cloud.deleteReport(id, meta);
    setStatusEl(ok ? '✅ تم حذف الفاتوره' : '❌ فشل حذف الفاتوره');
    await refreshSavedReports();
  }

  /* ---------- report search + export ---------- */

  function searchReport(query) {
    query = String(query || '').trim();
    const rows = document.querySelectorAll('tbody[id^="reportBody"] tr');
    let matched = 0;
    rows.forEach(tr => {
      const label = tr.children[1]?.textContent || '';
      const show = !query || label.includes(query);
      tr.style.display = show ? '' : 'none';
      if (show) matched++;
    });
    setStatusEl(query ? `نتائج البحث: ${matched}` : 'جاهز');
    return matched;
  }

  function exportCsv() {
    const rows = [['#', 'البيان', 'الكمية', 'السعر', 'الإجمالي']];
    reportRows.forEach((r, i) => {
      const qty = sumPairs(r.pairs);
      rows.push([i + 1, r.label, qty, r.price, qty * r.price]);
    });
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${sheet.id}_${periodKey()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    setStatusEl('✅ تم تصدير CSV');
  }

  /* ---------- printing ---------- */

  function printSheet() {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>طباعة الجدول</title>
<style>
  @page { size: A4 landscape; margin: 6mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial; direction: rtl; margin: 0; padding: 0; color: #000; font-size: 6pt; }
  .header-top { text-align: center; margin-bottom: 6px; padding-bottom: 4px; border-bottom: 2px solid #1565c0; }
  .header-top .org-name { font-size: 12pt; font-weight: 800; color: #0d47a1; }
  .header-top .sheet-subtitle { font-size: 9pt; color: #334155; font-weight: 600; margin-top: 2px; }
  h2 { text-align: center; font-size: 9pt; margin: 2px 0 4px; }
  table { border-collapse: collapse; width: 100%; table-layout: fixed; page-break-inside: avoid; }
  th, td { border: 1px solid #444; padding: 0 1px; text-align: center; font-size: 6pt; height: 14px; line-height: 1.1; overflow: hidden; }
  th { background: #eef3f8; font-weight: bold; }
  .dept { background: #1565c0 !important; color: #fff !important; font-size: 7pt !important; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; padding: 2px 1px; }
  .dept-final { background: #0d47a1 !important; }
  .report { margin-top: 6px; border: 1px solid #1565c0; border-radius: 4px; overflow: hidden; page-break-inside: avoid; }
  .report h3 { margin: 0; padding: 3px 8px; background: #1565c0; color: #fff; font-size: 8pt; text-align: center; }
  .report table { width: 100%; border-collapse: collapse; font-size: 7pt; }
  .report th, .report td { border: 1px solid #999; padding: 2px 4px; text-align: center; }
  .report th { background: #e3ecf7; color: #0d47a1; font-weight: bold; }
  .report td.report-name { text-align: right; font-weight: bold; }
  .report td.report-total { background: #e8f5e9; font-weight: bold; color: #1b5e20; }
  .report .report-note { padding: 3px 8px; font-size: 7pt; text-align: center; background: #f7f9fc; }
  .footer { margin-top: 5px; padding: 4px 0; font-size: 7pt; border-top: 1px solid #1565c0; text-align: center; color: #000; line-height: 1.3; }
  .footer .footer-brand { font-weight: bold; color: #0d47a1; font-size: 7.5pt; }
  .footer .footer-copy { font-size: 6.5pt; color: #333; margin-top: 1px; }
</style></head><body></body></html>`);

    const header = w.document.createElement('div');
    header.className = 'header-top';
    header.innerHTML = `<div class="org-name">${APP_CONFIG.hospitalName}</div><div class="sheet-subtitle">${subtitleEl ? subtitleEl.textContent : ''}</div>`;
    w.document.body.appendChild(header);

    const title = w.document.createElement('h2');
    title.textContent = titleEl ? titleEl.textContent : sheet.title;
    w.document.body.appendChild(title);

    const copy = grid.querySelector('table').cloneNode(true);
    copy.querySelectorAll('[contenteditable]').forEach(cell => cell.removeAttribute('contenteditable'));
    w.document.body.appendChild(copy);

    const report = document.getElementById('report');
    if (report) w.document.body.appendChild(report.cloneNode(true));

    const footer = document.createElement('div');
    footer.className = 'footer';
    footer.innerHTML = `<div class="footer-brand">${APP_CONFIG.hospitalName} — ${APP_CONFIG.ministryName}</div>
      <div>جميع الحقوق محفوظة © ${new Date().getFullYear()} | تم التطوير بواسطة ${APP_CONFIG.developer}</div>
      <div class="footer-copy">هذا النظام مخصص للاستخدام الداخلي فقط</div>`;
    w.document.body.appendChild(footer);

    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  function printReport() {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>طباعة التقرير</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial; direction: rtl; margin: 0; padding: 0; color: #000; font-size: 10pt; }
  .head { text-align: center; margin-bottom: 10px; }
  .head .org-name { font-size: 15pt; font-weight: 800; color: #0d47a1; }
  .head .sub { font-size: 10pt; color: #334155; margin-top: 4px; }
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
    const printTitle = sheet.title.replace('جدول تفريغ وجبات', 'وجبات');
    h2.textContent = `فاتوره ${printTitle} — ${periodRangeLabel(getYear(), getMonth(), currentPeriod)}`;
    w.document.body.appendChild(h2);

    const table = w.document.createElement('table');
    const thead = w.document.createElement('thead');
    thead.innerHTML = '<tr><th>م</th><th class="name">البيان</th><th>الكمية</th><th>السعر</th><th class="total">الإجمالي</th></tr>';
    table.appendChild(thead);
    const tbody = w.document.createElement('tbody');
    let printGrand = 0;
    reportRows.forEach((r, i) => {
      const qty = sumPairs(r.pairs);
      printGrand += qty * r.price;
      const tr = w.document.createElement('tr');
      tr.innerHTML = `<td>${i + 1}</td><td class="name">${esc(r.label)}</td><td>${qty}</td><td>${r.price}</td><td class="total">${qty * r.price}</td>`;
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    const tfoot = w.document.createElement('tfoot');
    tfoot.innerHTML = `<tr><td colspan="4">إجمالي الفاتوره</td><td id="grand">${printGrand}</td></tr>`;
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

  /* ---------- toolbar ---------- */

  function bindToolbar() {
    document.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        const handlers = {
          save, load, clear, printSheet, printReport, printPaperSummary, exportCsv,
          saveOnline, loadOnline, saveReportCloud,
          applyPeriod1: () => applyPeriod(1),
          applyPeriod2: () => applyPeriod(2)
        };
        if (handlers[action]) handlers[action](btn);
      });
    });
    const searchInput = document.getElementById('reportSearch');
    if (searchInput) {
      searchInput.addEventListener('input', e => searchReport(e.target.value));
    }
    const savedSearch = document.getElementById('savedReportsSearch');
    if (savedSearch) {
      savedSearch.addEventListener('input', e => filterSavedReports(e.target.value));
    }
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        if (FirebaseInit.isConfigured() && !profile.isGuest) {
          await Auth.signOut();
        }
        window.location.href = 'auth.html';
      });
    }
    const pwdBtn = document.getElementById('changePwdBtn');
    if (pwdBtn) {
      pwdBtn.addEventListener('click', async () => {
        if (!FirebaseInit.isConfigured() || profile.isGuest) return;
        const cur = prompt('كلمة المرور الحالية:');
        if (!cur) return;
        const nw = prompt('كلمة المرور الجديدة (٦ أحرف على الأقل):');
        if (!nw) return;
        if (nw.length < 6) { setStatusEl('كلمة المرور قصيرة (٦ أحرف على الأقل)'); return; }
        const res = await Auth.changePassword(cur, nw);
        setStatusEl(res.ok ? '✅ تم تغيير كلمة المرور' : '❌ ' + res.error);
      });
    }
    window.addEventListener('beforeunload', e => {
      if (dirty) { e.preventDefault(); e.returnValue = ''; }
    });
  }

  function setStatusEl(message) {
    if (statusEl) statusEl.textContent = message;
  }

  /* ---------- public API ---------- */

  return {
    init,
    save, load, clear,
    saveOnline, loadOnline,
    searchReport, exportCsv,
    printSheet, printReport, printPaperSummary,
    refreshSavedReports,
    get periodKey() { return periodKey(); },
    get sheet() { return sheet; }
  };
})();
