/* ============================================================
 * config.js — Central application configuration
 * ============================================================
 * Single source of truth for:
 *   - App metadata (name, ministry, developer, logo)
 *   - The five meal-table definitions (departments, shifts, prices)
 *   - Report definitions (grouped summary rows)
 *   - Storage layer selection (localStorage now; Firebase later)
 *
 * To enable Firebase later: set STORAGE_MODE to 'firebase', fill
 * FIREBASE_CONFIG, and implement firebase.js (see js/storage.js).
 * ============================================================ */

const APP_CONFIG = {
  name: 'نظام إدارة الوجبات',
  hospitalName: 'مستشفى أجا النموذجي',
  ministryName: 'وزارة الصحة والسكان',
  invoiceOrgName: 'جهاز مستقبل مصر للتنمية المستدامة',
  developer: 'محمد الثلث',
  developerEmail: 'abosameheltholth@gmail.com',
  logo: 'logo.png',
  defaultMonth: null,   // null → current month
  defaultYear: null     // null → current year
};

/* Storage mode: 'local' | 'firebase' (planned) */
const STORAGE_MODE = 'local';

/* Firebase config — agahospital-ba7d1 project */
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAeYOjolxGDEp2JTwBndkmHks2MN8stQeU',
  authDomain: 'agahospital-ba7d1.firebaseapp.com',
  projectId: 'agahospital-ba7d1',
  storageBucket: 'agahospital-ba7d1.firebasestorage.app',
  messagingSenderId: '173841586038',
  appId: '1:173841586038:web:5dad2983d89781fa87cc57',
  measurementId: 'G-TE0Y8DZENP'
};

/* ------------------------------------------------------------
 * Periods: the month splits into two halves.
 * Period 1 = days 1..15, Period 2 = days 16..end-of-month.
 * ------------------------------------------------------------ */
const PERIODS = [
  { id: 1, label: 'من ١ إلى ١٥' },
  { id: 2, label: 'من ١٦ إلى نهاية الشهر' }
];

/* ------------------------------------------------------------
 * Sheet definitions — one entry per page.
 *   id       : page id (used for storage keys and doc ids)
 *   file     : the html file
 *   title    : sheet title
 *   icon     : emoji used on the hub page
 *   desc     : short description on the hub page
 *   rows     : number of data rows (date + quantities) in the grid
 *   depts    : departments; span = number of qty columns
 *   shifts   : optional shift labels. Two shapes:
 *              { flat: true, labels: [...] }  → one row spanning all columns (page2)
 *              { labels: [...] }              → labels repeated under each dept (page3-5)
 *   prices   : default price per qty column (flattened, optional)
 * ------------------------------------------------------------ */
const SHEETS = [
  {
    id: 'page1',
    file: 'page1.html',
    title: 'جدول تفريغ وجبات العاملين',
    icon: '👥',
    desc: 'جدول تفريغ وجبات العاملين بالأقسام المختلفة.',
    rows: 19,
    paperSummary: true,
    summaryTitle: 'بيان بإجمالي عدد الوجبات للعاملين و أسعارها',
    depts: [
      { name: 'أطباء', span: 2 },
      { name: 'تمريض', span: 2 },
      { name: 'عمال', span: 2 },
      { name: 'معمل', span: 2 },
      { name: 'بنك دم', span: 2 },
      { name: 'كاتب استقبال', span: 2 },
      { name: 'تخدير', span: 2 },
      { name: 'ماكينة', span: 2 },
      { name: 'طوارئ', span: 2 },
      { name: 'صيدلي طوارئ', span: 2 },
      { name: 'صيانة', span: 2 },
      { name: 'فني اشعة', span: 2 },
      { name: 'عمال غاز', span: 3 },
      { name: 'بلهارسيا', span: 1 },
      { name: 'ناقلات', span: 1 },
      { name: 'ملاريا', span: 1 },
      { name: 'وحدات', span: 1 },
      { name: 'أشعة', span: 1 },
      { name: 'لبن تعقيم', span: 1 },
      { name: 'الإجمالي النهائي', span: 1, finalSum: true }
    ],
    shifts: { flat: true, labels: [
      'غداء', 'عشاء', 'غداء', 'عشاء', 'غداء', 'عشاء', 'غداء', 'عشاء',
      'غداء', 'عشاء', 'غداء', 'عشاء', 'غداء', 'عشاء', 'غداء', 'عشاء',
      'غداء', 'عشاء', 'غداء', 'عشاء', 'غداء', 'عشاء', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء',
      'فطار', 'فطار', 'فطار', 'فطار', 'فطار', 'فطار', ''
    ] },
    prices: [
      140, 105, 140, 105, 140, 105, 140, 105, 140, 105, 140, 105,
      140, 105, 140, 105, 140, 105, 140, 105, 140, 105, 140, 105,
      55, 115, 55, 100, 100, 100, 100, 100, 10, 0
    ]
  },
  {
    id: 'page2',
    file: 'page2.html',
    title: 'جدول تفريغ وجبات الكلى والوحدات',
    icon: '🩺',
    desc: 'جدول تفريغ وجبات مرضى الكلى والوحدات الصحية.',
    rows: 19,
    depts: [
      { name: 'كلى نفقة', span: 3 },
      { name: 'كلى تأمين', span: 3 }
    ],
    shifts: { flat: true, labels: ['شفت أول', 'شفت ثاني', 'شفت ثالث', 'شفت أول', 'شفت ثاني', 'شفت ثالث'] },
    prices: [90, 90, 90, 90, 90, 90]
  },
  {
    id: 'page3',
    file: 'page3.html',
    title: 'جدول تفريغ وجبات مرضى المجاني',
    icon: '🏥',
    desc: 'جدول تفريغ وجبات المرضى المجاني.',
    rows: 19,
    paperSummary: true,
    depts: [
      { name: 'اعتيادي', span: 3 }, { name: 'سوائل', span: 3 },
      { name: 'درن و عالى البروتين', span: 3 }, { name: 'مراهق', span: 3 },
      { name: 'صدر', span: 3 }, { name: 'ضغط', span: 3 },
      { name: 'سكرى', span: 3 }, { name: 'سهل البلع', span: 3 },
      { name: 'اطفال', span: 3 }, { name: 'كبدى', span: 3 },
      { name: 'ت سكرى', span: 3 }, { name: 'رايل', span: 3 },
      { name: 'كلوي', span: 3 }, { name: 'متنوع', span: 3 },
      { name: 'رايل ت', span: 3 }, { name: 'كلوي سكرى', span: 3 }, { name: 'حمي', span: 3 },
      { name: 'الإجمالي النهائي', span: 1, finalSum: true }
    ],
    shifts: { flat: true, labels: [
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', ''
    ] },
    prices: [
      50, 150, 50, 30, 35, 30, 30, 35, 30, 30, 35, 30, 40, 145, 40,
      40, 145, 40, 40, 145, 40, 40, 145, 40, 30, 30, 30, 30, 40, 30,
      30, 40, 30, 30, 40, 30, 30, 40, 30, 0, 0, 0, 30, 40, 30, 30, 40, 30, 30, 40, 30, 0
    ]
  },
  {
    id: 'page4',
    file: 'page4.html',
    title: 'جدول تفريغ وجبات مرضى التأمين',
    icon: '💳',
    desc: 'جدول تفريغ وجبات مرضى التأمين الصحي.',
    rows: 19,
    paperSummary: true,
    depts: [
      { name: 'اعتيادي', span: 3 }, { name: 'سوائل', span: 3 },
      { name: 'درن و عالى البروتين', span: 3 }, { name: 'مراهق', span: 3 },
      { name: 'صدر', span: 3 }, { name: 'ضغط', span: 3 },
      { name: 'سكرى', span: 3 }, { name: 'سهل البلع', span: 3 },
      { name: 'اطفال', span: 3 }, { name: 'كبدى', span: 3 },
      { name: 'ت سكرى', span: 3 }, { name: 'رايل', span: 3 },
      { name: 'كلوي', span: 3 }, { name: 'متنوع', span: 3 },
      { name: 'رايل ت', span: 3 }, { name: 'كلوي سكرى', span: 3 }, { name: 'حمي', span: 3 },
      { name: 'الإجمالي النهائي', span: 1, finalSum: true }
    ],
    shifts: { flat: true, labels: [
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', ''
    ] },
    prices: [
      50, 150, 50, 30, 35, 30, 30, 35, 30, 30, 35, 30, 40, 145, 40,
      40, 145, 40, 40, 145, 40, 40, 145, 40, 30, 30, 30, 30, 40, 30,
      30, 40, 30, 30, 40, 30, 30, 40, 30, 0, 0, 0, 30, 40, 30, 30, 40, 30, 30, 40, 30, 0
    ]
  },
  {
    id: 'page5',
    file: 'page5.html',
    title: 'جدول تفريغ وجبات مرضى النفقة',
    icon: '📋',
    desc: 'جدول تفريغ وجبات مرضى النفقة.',
    rows: 19,
    paperSummary: true,
    depts: [
      { name: 'اعتيادي', span: 3 }, { name: 'سوائل', span: 3 },
      { name: 'درن و عالى البروتين', span: 3 }, { name: 'مراهق', span: 3 },
      { name: 'صدر', span: 3 }, { name: 'ضغط', span: 3 },
      { name: 'سكرى', span: 3 }, { name: 'سهل البلع', span: 3 },
      { name: 'اطفال', span: 3 }, { name: 'كبدى', span: 3 },
      { name: 'ت سكرى', span: 3 }, { name: 'رايل', span: 3 },
      { name: 'كلوي', span: 3 }, { name: 'متنوع', span: 3 },
      { name: 'رايل ت', span: 3 }, { name: 'كلوي سكرى', span: 3 }, { name: 'حمي', span: 3 },
      { name: 'الإجمالي النهائي', span: 1, finalSum: true }
    ],
    shifts: { flat: true, labels: [
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء',
      'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', 'فطار', 'غداء', 'عشاء', ''
    ] },
    prices: [
      50, 150, 50, 30, 35, 30, 30, 35, 30, 30, 35, 30, 40, 145, 40,
      40, 145, 40, 40, 145, 40, 40, 145, 40, 30, 30, 30, 30, 40, 30,
      30, 40, 30, 30, 40, 30, 30, 40, 30, 0, 0, 0, 30, 40, 30, 30, 40, 30, 30, 40, 30, 0
    ]
  }
];

/* ------------------------------------------------------------
 * Report definitions — aggregated summary rows shown under each
 * grid. Each report row maps to one or more (dept, shift) pairs.
 *   dept  : must match a department name in the sheet
 *   shift : 'breakfast' | 'lunch' | 'dinner' (index 0/1/2) or
 *           'shift1' | 'shift2' | 'shift3' for page2-style sheets
 * ------------------------------------------------------------ */
const REPORTS = {
  page1: [
    { label: 'فطار 24 ساعة — عمال غاز', price: 55, pairs: [{ dept: 'عمال غاز', shift: 'shift1' }] },
    { label: 'غداء 24 ساعة — عمال غاز', price: 115, pairs: [{ dept: 'عمال غاز', shift: 'shift2' }] },
    { label: 'عشاء 24 ساعة — عمال غاز', price: 55, pairs: [{ dept: 'عمال غاز', shift: 'shift3' }] },
    { label: 'فطار أطباء + تمريض + عمال', price: 140, pairs: [{ dept: 'أطباء', shift: 'shift1' }, { dept: 'تمريض', shift: 'shift1' }, { dept: 'عمال', shift: 'shift1' }] },
    { label: 'عشاء أطباء + تمريض + عمال', price: 105, pairs: [{ dept: 'أطباء', shift: 'shift2' }, { dept: 'تمريض', shift: 'shift2' }, { dept: 'عمال', shift: 'shift2' }] },
    { label: 'فطار معمل + بنك دم + كاتب استقبال + تخدير', price: 140, pairs: [{ dept: 'معمل', shift: 'shift1' }, { dept: 'بنك دم', shift: 'shift1' }, { dept: 'كاتب استقبال', shift: 'shift1' }, { dept: 'تخدير', shift: 'shift1' }] },
    { label: 'عشاء معمل + بنك دم + كاتب استقبال + تخدير', price: 105, pairs: [{ dept: 'معمل', shift: 'shift2' }, { dept: 'بنك دم', shift: 'shift2' }, { dept: 'كاتب استقبال', shift: 'shift2' }, { dept: 'تخدير', shift: 'shift2' }] },
    { label: 'فطار ماكينة + طوارئ + صيدلي طوارئ + صيانة + فني اشعة', price: 140, pairs: [{ dept: 'ماكينة', shift: 'shift1' }, { dept: 'طوارئ', shift: 'shift1' }, { dept: 'صيدلي طوارئ', shift: 'shift1' }, { dept: 'صيانة', shift: 'shift1' }, { dept: 'فني اشعة', shift: 'shift1' }] },
    { label: 'عشاء ماكينة + طوارئ + صيدلي طوارئ + صيانة + فني اشعة', price: 105, pairs: [{ dept: 'ماكينة', shift: 'shift2' }, { dept: 'طوارئ', shift: 'shift2' }, { dept: 'صيدلي طوارئ', shift: 'shift2' }, { dept: 'صيانة', shift: 'shift2' }, { dept: 'فني اشعة', shift: 'shift2' }] },
    { label: 'فطار وحدات + أشعة', price: 100, pairs: [{ dept: 'وحدات', shift: 'shift1' }, { dept: 'أشعة', shift: 'shift1' }] },
    { label: 'فطار بلهارسيا', price: 100, pairs: [{ dept: 'بلهارسيا', shift: 'shift1' }] },
    { label: 'فطار ناقلات', price: 100, pairs: [{ dept: 'ناقلات', shift: 'shift1' }] },
    { label: 'فطار ملاريا', price: 100, pairs: [{ dept: 'ملاريا', shift: 'shift1' }] },
    { label: 'لبن تعقيم', price: 10, pairs: [{ dept: 'لبن تعقيم', shift: 'shift1' }] }
  ],
  page2: [
    { label: 'كلى نفقة - شفت أول', price: 90, pairs: [{ dept: 'كلى نفقة', shift: 'shift1' }] },
    { label: 'كلى نفقة - شفت ثاني', price: 90, pairs: [{ dept: 'كلى نفقة', shift: 'shift2' }] },
    { label: 'كلى نفقة - شفت ثالث', price: 90, pairs: [{ dept: 'كلى نفقة', shift: 'shift3' }] },
    { label: 'كلى تامين - شفت أول', price: 90, pairs: [{ dept: 'كلى تأمين', shift: 'shift1' }] },
    { label: 'كلى تامين - شفت ثاني', price: 90, pairs: [{ dept: 'كلى تأمين', shift: 'shift2' }] },
    { label: 'كلى تامين - شفت ثالث', price: 90, pairs: [{ dept: 'كلى تأمين', shift: 'shift3' }] }
  ],
  page3: [
    { label: 'فطار اعتيادي', price: 50, pairs: [{ dept: 'اعتيادي', shift: 'shift1' }] },
    { label: 'فطار درن+سوائل+مراهق', price: 30, pairs: [{ dept: 'درن و عالى البروتين', shift: 'shift1' }, { dept: 'سوائل', shift: 'shift1' }, { dept: 'مراهق', shift: 'shift1' }] },
    { label: 'فطار ت سكرى+كبدى+اطفال+رايل+كلوي', price: 30, pairs: [{ dept: 'ت سكرى', shift: 'shift1' }, { dept: 'كبدى', shift: 'shift1' }, { dept: 'اطفال', shift: 'shift1' }, { dept: 'رايل', shift: 'shift1' }, { dept: 'كلوي', shift: 'shift1' }] },
    { label: 'فطار سكرى+سهل+ضغط+صدر', price: 40, pairs: [{ dept: 'سكرى', shift: 'shift1' }, { dept: 'سهل البلع', shift: 'shift1' }, { dept: 'ضغط', shift: 'shift1' }, { dept: 'صدر', shift: 'shift1' }] },
    { label: 'غداء اعتيادي', price: 150, pairs: [{ dept: 'اعتيادي', shift: 'shift2' }] },
    { label: 'غداء درن+سوائل+مراهق', price: 35, pairs: [{ dept: 'درن و عالى البروتين', shift: 'shift2' }, { dept: 'سوائل', shift: 'shift2' }, { dept: 'مراهق', shift: 'shift2' }] },
    { label: 'غداء ت سكرى+كبدى+رايل+كلوي', price: 40, pairs: [{ dept: 'ت سكرى', shift: 'shift2' }, { dept: 'كبدى', shift: 'shift2' }, { dept: 'رايل', shift: 'shift2' }, { dept: 'كلوي', shift: 'shift2' }] },
    { label: 'غداء سكرى+سهل+ضغط+صدر', price: 145, pairs: [{ dept: 'سكرى', shift: 'shift2' }, { dept: 'سهل البلع', shift: 'shift2' }, { dept: 'ضغط', shift: 'shift2' }, { dept: 'صدر', shift: 'shift2' }] },
    { label: 'غداء اطفال', price: 30, pairs: [{ dept: 'اطفال', shift: 'shift2' }] },
    { label: 'عشاء اعتيادي', price: 50, pairs: [{ dept: 'اعتيادي', shift: 'shift3' }] },
    { label: 'عشاء درن+سوائل+مراهق', price: 30, pairs: [{ dept: 'درن و عالى البروتين', shift: 'shift3' }, { dept: 'سوائل', shift: 'shift3' }, { dept: 'مراهق', shift: 'shift3' }] },
    { label: 'عشاء سكرى+سهل+ضغط+صدر', price: 40, pairs: [{ dept: 'سكرى', shift: 'shift3' }, { dept: 'سهل البلع', shift: 'shift3' }, { dept: 'ضغط', shift: 'shift3' }, { dept: 'صدر', shift: 'shift3' }] },
    { label: 'عشاء ت سكرى+كبدى+اطفال+رايل+كلوي', price: 30, pairs: [{ dept: 'ت سكرى', shift: 'shift3' }, { dept: 'كبدى', shift: 'shift3' }, { dept: 'اطفال', shift: 'shift3' }, { dept: 'رايل', shift: 'shift3' }, { dept: 'كلوي', shift: 'shift3' }] }
  ],
  page4: 'page3',   // identical definition
  page5: 'page3'    // identical definition
};
