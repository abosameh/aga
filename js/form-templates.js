/* ══════════════════════════════════════════════════════════════
   form-templates.js — Shared HTML generators for paper forms
   Eliminates ~70% duplication across page1..page7.
   Exports: window.FormTemplates = { buildDisbursement, buildTasmeeh, buildReport }
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ── Disbursement form (٥٠ ع.ح) field map ───────────────────
     Each entry: [left%, top%, width%, height%, kind?] */
  const DISB_FIELDS = [
    [84.5, 16.2, 9,    2.4],
    [84,   26.7, 9,    2.4],
    [85.5, 30.4, 6.5,  2.4],
    [18,   20.1, 30,   2.4],
    [28,   24.6, 23,   2.2],
    [28,   26.1, 21,   2.2],
    [18,   30.4, 27,   2.2],
    [57,   17,   5.5,  13.8, 'cell'],
    [62.5, 17,   5.5,  13.8, 'cell'],
    [68,   17,   6,    13.8, 'cell'],
    [74,   17,   5,    13.8, 'cell'],
    [63,   33.9, 21,   2.3],
    [36,   33.9, 20,   2.3],
    [13,   39,   6,    7.5,  'cell'],
    [19,   41,   27,   5.5,  'cell desc'],
    [58,   41,   8,    5.5,  'cell'],
    [52,   41,   6,    5.5,  'cell'],
    [48.5, 41,   3.5,  5.5,  'cell'],
    [45,   41,   3.5,  5.5,  'cell'],
    [42,   41,   3,    5.5,  'cell'],
    [39,   41,   3,    5.5,  'cell'],
    [58,   46.5, 8,    2.2,  'cell'],
    [52,   46.5, 6,    2.2,  'cell'],
    [75,   46.8, 10,   2.3],
    [36,   51.8, 8,    2.2],
    [28,   51.8, 7,    2.2],
    [19.5, 51.8, 6,    2.2],
    [10,   57.8, 23,   2.3],
    [53,   56.6, 7,    2.2],
    [62,   56.6, 7,    2.2],
    [10,   59.7, 13,   2.2],
    [44,   60.8, 9,    2.2],
    [62,   61.9, 16,   2.2],
    [38,   61.9, 13,   2.2],
    [27,   61.9, 9,    2.2],
    [13,   61.9, 11,   2.2],
    [52,   65.6, 10,   2.3],
    [18,   65.6, 21,   2.3],
    [69,   68.2, 7,    2.2],
    [42,   70.2, 11,   2],
    [42,   71.6, 11,   2],
    [82,   75.3, 15,   2.2],
    [54,   75.3, 17,   2.2],
    [57,   75.9, 6,    2.2],
    [30,   75.9, 14,   2.2],
    [13,   77.7, 20,   2.3],
    [38,   79.1, 22,   2.3],
    [52,   81.3, 6,    2.2],
    [22,   81.3, 18,   2.2],
    [52,   83.8, 6,    2.2],
    [22,   83.8, 18,   2.2],
    [52,   86.3, 6,    2.2],
    [22,   86.3, 18,   2.2],
    [29,   89.1, 19,   2.3],
    [61,   89.1, 9,    2.3],
    [23,   89.1, 9,    2.3]
  ];

  /* ── Pre-filled text fields ── */
  const DISB_PREFILLED = [
    [16, 14.7, 33, 2.4, 'مستشفى أجا النموذجي', '1.55cqw', null],
    [16, 16.8, 33, 2.4, 'التموين الطبي',       '1.55cqw', null],
    [16, 18.4, 33, 2.4, 'جهاز مستقبل مصر',     '1.55cqw', null],
    [18, 28.9, 20, 2.2, 'جهاز مستقبل مصر',     '1.4cqw',  'translateY(-12%)']
  ];

  const DESC_TEXT = 'توريد وجبات مطهية للمستشفى عن<br>الفترة من&nbsp;&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;إلى&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;/';

  function fieldHtml(left, top, width, height, kind) {
    const style = `left:${left}%;width:${width}%;top:${top}%;height:${height}%;`;
    const cls = kind && kind.indexOf('cell') >= 0 ? 'disb-field cell' : 'disb-field';
    if (kind && kind.indexOf('desc') >= 0) {
      return `<span class="${cls}" contenteditable="true" style="${style}font-size:1.65cqw;line-height:1.5;color:#0a3a8a;font-weight:700;">${DESC_TEXT}</span>`;
    }
    return `<span class="${cls}" contenteditable="true" style="${style}"></span>`;
  }

  function prefilledHtml(left, top, width, height, text, size, transform) {
    const t = transform ? `transform:${transform};` : '';
    return `<span class="disb-field prefilled" contenteditable="true" style="left:${left}%;width:${width}%;top:${top}%;height:${height}%;font-size:${size};${t}">${text}</span>`;
  }

  /**
   * Build the 50 ع.ح disbursement form.
   * @param {object} opts
   * @param {string} opts.prefix   Unique prefix for total IDs (e.g. "disbNaqfa")
   * @param {boolean} [opts.showPrefilled=true]
   */
  function buildDisbursement(opts) {
    opts = opts || {};
    const prefix = opts.prefix || 'disb';
    const showPrefilled = opts.showPrefilled !== false;

    const prefilled = showPrefilled
      ? DISB_PREFILLED.map(function (p) { return prefilledHtml.apply(null, p); }).join('')
      : '';
    const fields = DISB_FIELDS.map(function (f) { return fieldHtml.apply(null, f); }).join('');

    return ''
      + '<div class="disb-sheet">'
      +   '<div class="disb-pic">'
      +     '<img src="50.jpg" alt="استمارة لإعتماد الصرف رقم ٥٠ ع.ح">'
      +     prefilled
      +     fields
      +     '<span class="disb-field disb-total" id="' + prefix + 'TotalGenih" '
      +       'style="left:68.3%;width:5.4%;top:30.2%;height:2%;font-size:1.5cqw;" '
      +       'aria-label="إجمالي الفاتوره بالجنيه"></span>'
      +     '<span class="disb-field disb-total" id="' + prefix + 'TotalQirsh" '
      +       'style="left:74.3%;width:4.4%;top:30.2%;height:2%;font-size:1.5cqw;" '
      +       'aria-label="إجمالي الفاتوره بالقرش"></span>'
      +     '<div class="disb-sign-row" style="display:flex;justify-content:space-between;align-items:flex-end;gap:20px;margin-top:20px;">'
      +       '<div class="sig" style="text-align:center;width:45%;">'
      +         '<strong>وكيل الحسابات</strong><br>'
      +         '<span class="blank wide" contenteditable="true" style="min-width:150px;"></span>'
      +       '</div>'
      +       '<div class="sig" style="text-align:center;width:45%;">'
      +         '<strong>مدير أو رئيس الحسابات</strong><br>'
      +         '<span class="blank wide" contenteditable="true" style="min-width:150px;"></span>'
      +       '</div>'
      +     '</div>'
      +   '</div>'
      + '</div>';
  }

  /**
   * Build the Tasmeeh (تسميح) form.
   * @param {object} opts
   * @param {string} opts.prefix   Unique prefix for IDs
   */
  function buildTasmeeh(opts) {
    opts = opts || {};
    const prefix = opts.prefix || 'tasmeeh';
    return ''
      + '<div class="disb-sheet">'
      +   '<div class="tasmeeh-form">'
      +     '<div class="tasmeeh-head">'
      +       '<div class="org-line">وزارة الصحة والسكان</div>'
      +       '<div class="org-line">مستشفى أجا النموذجي — قسم التغذية</div>'
      +     '</div>'
      +     '<div class="tasmeeh-to">'
      +       'السيد الدكتور / مدير المستشفى<br>'
      +       '<div class="tasmeeh-greeting">تحية طيبة وبعد،،</div>'
      +     '</div>'
      +     '<div class="tasmeeh-body">'
      +       'نرجو من سيادتكم التكرم بالموافقة على صرف مبلغ<br>'
      +       '<span class="blank tasmeeh-amount" id="' + prefix + 'TotalGenih" contenteditable="true" style="min-width:180px;"></span> جنيه مصري،<br>'
      +       'وذلك مقابل توريد وجبات جاهزة للمستشفى عن الفترة<br>'
      +       '<div class="tasmeeh-dates">'
      +         'من <span class="blank tasmeeh-from" id="' + prefix + 'From" contenteditable="true" style="min-width:120px;"></span>'
      +         '<span class="tasmeeh-until">حتى</span>'
      +         '<span class="blank tasmeeh-to" id="' + prefix + 'To" contenteditable="true" style="min-width:120px;"></span>'
      +       '</div>'
      +     '</div>'
      +     '<div class="tasmeeh-closing">وتفضلوا بقبول فائق الاحترام،،</div>'
      +     '<div class="tasmeeh-sigs" style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;margin-top:30px;">'
      +       '<div class="sig-col" style="text-align:center;flex:1;min-width:180px;">'
      +         '<strong>كاتب الأغذية</strong><br>'
      +         '<strong style="color:#0a3a8a;display:block;margin-bottom:0;line-height:1.2;font-size:1.2em;text-decoration:underline;">محمد الثلث</strong>'
      +         '<span class="blank" contenteditable="true" style="min-width:120px;display:inline-block;border-bottom:1px solid #000;"></span>'
      +       '</div>'
      +       '<div class="sig-col" style="text-align:center;flex:1;min-width:180px;">'
      +         '<strong>المدير المالي</strong><br>'
      +         '<span class="blank" contenteditable="true" style="min-width:120px;display:inline-block;border-bottom:1px solid #000;"></span>'
      +       '</div>'
      +       '<div class="sig-col" style="text-align:center;flex:1;min-width:180px;">'
      +         '<strong>مدير المستشفى</strong><br>'
      +         '<span class="blank" contenteditable="true" style="min-width:120px;display:inline-block;border-bottom:1px solid #000;"></span>'
      +       '</div>'
      +     '</div>'
      +   '</div>'
      + '</div>';
  }

  /**
   * Build a report section (invoice table).
   * @param {object} opts
   * @param {string} opts.id         Section id
   * @param {string} opts.title      Heading
   * @param {string} opts.bodyId     tbody id (must match sheet-engine expectations)
   * @param {string} opts.qtyId      tfoot qty id
   * @param {string} opts.valId      tfoot total id
   * @param {string} [opts.searchId] Optional id for the search input (only first report gets one)
   */
  function buildReport(opts) {
    opts = opts || {};
    const id = opts.id || 'report';
    const title = opts.title || 'بيان فاتوره';
    const bodyId = opts.bodyId || 'reportBody';
    const qtyId = opts.qtyId || 'reportGrandQty';
    const valId = opts.valId || 'reportGrandVal';
    const searchId = opts.searchId;

    const searchInput = searchId
      ? '<input type="search" id="' + searchId + '" class="report-search" placeholder="🔍 ابحث في التقرير...">'
      : '<input type="search" class="report-search" placeholder="🔍 ابحث في التقرير...">';

    const saveCloudId = searchId ? ' id="saveReportCloudBtn"' : '';

    return ''
      + '<section class="report" id="' + id + '">'
      +   '<div class="report-header">'
      +     '<h3>📊 ' + title + '</h3>'
      +     '<div class="report-controls" data-report="' + id + '">'
      +       searchInput
      +       '<button type="button" class="btn primary" data-action="exportCsv">⬇️ تصدير CSV</button>'
      +       '<button type="button" class="btn cloud"' + saveCloudId + ' data-action="saveReportCloud">☁️ حفظ الفاتوره</button>'
      +     '</div>'
      +   '</div>'
      +   '<div class="report-body">'
      +     '<table>'
      +       '<thead>'
      +         '<tr>'
      +           '<th class="col-num" style="width:6%">م</th>'
      +           '<th class="col-name" style="width:46%">البيان</th>'
      +           '<th style="width:14%">الكمية</th>'
      +           '<th style="width:14%">السعر</th>'
      +           '<th style="width:18%">الإجمالي</th>'
      +         '</tr>'
      +       '</thead>'
      +       '<tbody id="' + bodyId + '"></tbody>'
      +       '<tfoot>'
      +         '<tr>'
      +           '<td colspan="2" class="tf-label">إجمالي الفاتوره</td>'
      +           '<td id="' + qtyId + '">0</td>'
      +           '<td>—</td>'
      +           '<td id="' + valId + '" class="tf-value">0</td>'
      +         '</tr>'
      +       '</tfoot>'
      +     '</table>'
      +   '</div>'
      + '</section>';
  }

  /* ── Export to window ── */
  window.FormTemplates = {
    buildDisbursement: buildDisbursement,
    buildTasmeeh: buildTasmeeh,
    buildReport: buildReport,
    DISB_FIELDS: DISB_FIELDS,
    DISB_PREFILLED: DISB_PREFILLED
  };
})();
