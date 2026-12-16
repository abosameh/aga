/* page8-fill-from-photo.js — one-click browser-console fill for page8.
 *
 * Usage: open page8.html on the site, press F12 -> Console, paste this
 * whole file, press Enter. It sets the date to 1/9/2026, fills the
 * transcribed handwritten quantities from 11.jpg (illegible cells left
 * blank), then saves online (snapshot) and into the page1-5 grids.
 * A confirmation dialog appears before writing to the grids.
 */
(async () => {
  const tables = document.querySelectorAll('.daily-form table');
  if (!tables.length || !document.getElementById('saveGridsBtn')) {
    alert('This script must run on page8 (الحركة اليومية).');
    return;
  }
  window.confirm = window.confirm; // keep native confirm for the grids save

  const setDate = (id, v) => {
    const el = document.getElementById(id);
    el.value = String(v);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  setDate('fdYear', 2026); setDate('fdMonth', 9); setDate('fdDay', 1);

  /* Patients (dataCells indexes): 0 اعتيادي 1 درن 2 صدر 3 ضغط 4 سكرى 5 كبدى
     6 ت سكرى 7 كلوي 8 سوائل 9 رايل 10 رايل ت 11 سهل البلع 12 كلوي سكرى 13 حمي
     14 شهور 15 ١:٢ 16 ٢:٤ 17 ٤:٨ 18 ٨:١٢ 19 مراهق */
  const PATIENTS = [
    { 0: 3, 1: 1, 2: 2, 4: 3, 7: 2, 8: 4, 9: 1, 19: 1 },
    { 0: 3, 1: 1, 2: 2, 4: 3, 7: 2, 8: 4, 9: 1, 19: 1 },
    { 0: 2, 1: 1, 2: 1, 4: 2, 7: 3, 8: 5, 9: 1 },
    { 0: 2, 4: 2, 9: 1, 17: 1, 19: 1 },
    { 0: 2, 4: 2, 9: 1, 11: 2, 17: 1, 19: 1 },
    { 0: 2, 3: 1, 4: 6, 5: 1, 7: 1, 8: 3, 9: 3, 17: 1, 19: 1 },
    { 0: 5, 3: 1, 4: 6, 5: 1, 7: 1, 8: 3, 9: 3, 13: 1, 19: 1 },
    { 0: 5, 3: 1, 4: 7, 7: 1, 8: 1, 9: 3, 13: 1, 19: 1 },
    { 0: 7, 2: 2, 4: 7, 6: 1, 8: 1, 9: 5, 13: 1 }
  ];
  const prows = tables[0].querySelectorAll('tbody tr');
  PATIENTS.forEach((map, r) => {
    const base = (r % 3 === 0) ? 2 : 1; // group cell present on group-first rows
    Object.entries(map).forEach(([k, v]) => { prows[r].children[base + Number(k)].textContent = String(v); });
  });

  /* Workers (dept indexes): 0 أطباء 1 تمريض 2 عمال 3 معمل 4 بنك الدم
     5 كاتب استقبال 6 تخدير 7 ماكينة 8 صيدلي طوارئ 9 صيانة 10 أشعة 11 عمال غاز
     (أطباء/تمريض غداء+عشاء illegible in photo -> left blank) */
  const WORKERS = [
    { 8: 1, 11: 1 },
    { 2: 2, 3: 2, 4: 2, 5: 1, 6: 2, 8: 1, 9: 3, 10: 3, 11: 1 },
    { 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 8: 1, 9: 1, 10: 2, 11: 1 }
  ];
  const wrows = tables[1].querySelectorAll('tbody tr');
  WORKERS.forEach((map, r) => {
    const base = r === 0 ? 2 : 1; // الوجبة group cell only on first row
    Object.entries(map).forEach(([k, v]) => { wrows[r].children[base + Number(k)].textContent = String(v); });
  });

  /* الغسيل الكلوي: نفقة دولة 17/16/8 — تأمين صحي 21/21/12 */
  const dial = tables[2].querySelectorAll('tbody tr');
  [17, 16, 8].forEach((v, i) => { dial[0].children[1 + i].textContent = String(v); });
  [21, 21, 12].forEach((v, i) => { dial[1].children[1 + i].textContent = String(v); });

  /* الفئة: بلهارسيا 11، ناقلات 5، ملاريا 7، وحدات 19، أشعة 11 */
  const cat = tables[3].querySelectorAll('tbody tr')[0].children;
  [11, 5, 7, 19, 11].forEach((v, i) => { cat[1 + i].textContent = String(v); });

  /* لبن تعقيم: مغسلة 1، تعقيم 1، أشعة 5 -> الإجمالي 7 (live sum) */
  const milk = tables[4].querySelectorAll('tbody tr')[0].children;
  milk[0].textContent = '1'; milk[1].textContent = '1'; milk[2].textContent = '5';
  milk[2].dispatchEvent(new Event('input', { bubbles: true }));

  const status = document.getElementById('saveStatus');
  if (status) status.textContent = 'تم تعبئة الإستمارة من الصورة — جاري الحفظ…';

  document.getElementById('saveOnlineBtn').click();
  await new Promise(r => setTimeout(r, 1500));
  document.getElementById('saveGridsBtn').click();
  await new Promise(r => setTimeout(r, 2500));
  if (status) status.textContent += ' — راجع رسالة الحالة أعلاه للتأكد من نجاح الحفظ في الجداول.';
})();
