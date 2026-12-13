# نظام إدارة الوجبات — مستشفى أجا النموذجي

تطبيق ويب ثابت (HTML/CSS/JS) لإدارة وتفريغ وجبات المرضى والعاملين،
مع Firebase (تسجيل دخول + Firestore)، ولوحة مسؤول، وعمل دون اتصال (PWA)،
وتقارير قابلة للطباعة والتصدير.

## الصفحات

| الملف | الوظيفة |
|---|---|
| `index.html` | الصفحة الرئيسية (روابط الجداول + نموذج التواصل) |
| `page1.html … page5.html` | جداول الوجبات (مولّدة من `pages/template.html`) |
| `auth.html` | تسجيل الدخول |
| `admin.html` | لوحة المسؤول (المستخدمون، الصلاحيات، الجداول، الفواتير، الرسائل) |
| `setup.html` | إنشاء المسؤول الأول (مرة واحدة) |

## البنية

```
js/
  config.js          كل الإعدادات: الجداول، الأقسام، الأسعار، التقارير، Firebase
  utils.js           دوال مساعدة (أرقام عربية، تنسيق، مفاتيح الفترات)
  firebase-init.js   تهيئة Firebase + App Check (اختياري)
  cloud.js           طبقة Firestore (users / grids / reports / messages)
  auth.js            الجلسة + الصلاحيات + تغيير كلمة المرور
  storage.js         طبقة localStorage (الحفظ المحلي)
  sheet-engine.js    محرك الجداول (بناء، جمع، تقارير، حفظ/تحميل، طباعة)
  app-bootstrap.js   تهيئة الصفحة + قائمة الجوال + مؤشر عدم الاتصال
pages/template.html  قالب الصفحات (يُستخدم لتوليد page1..5)
scripts/            توليد الصفحات + اختبارات الإعدادات والحسابات
css/                hub.css (الرئيسية) + sheet.css (الجداول)
firestore.rules     قواعد أمان Firestore
```

## المزايا

- تسجيل دخول + صلاحيات لكل جدول (إنشاء/عرض/تعديل/حذف/حفظ/بحث).
- حفظ محلي (localStorage) وحفظ سحابي (Firestore) لكل شهر ونصف شهر.
- تقارير وفواتير تُحسب آلياً + تصدير CSV + طباعة/PDF.
- PWA: قابل للتثبيت ويعمل دون اتصال (service worker).
- تحقق من المدخلات الرقمية + دعم الأرقام العربية.
- نموذج تواصل يخزّن الرسائل في Firestore ويُقرأ من لوحة المسؤول.

## الأوامر

| الأمر | الوظيفة |
|---|---|
| `python3 -m http.server 8000` | تشغيل النسخة الويب محلياً |
| `node scripts/generate-pages.js` | إعادة توليد الصفحات الخمس بعد تعديل `config.js` |
| `node scripts/test-config.js` | فحص سلامة الإعدادات (الأعمدة، الأسعار، التقارير) |
| `node scripts/test-math.js` | فحص الحسابات (الأرقام العربية، الفترات، أعمدة التقارير) |
| `firebase deploy --only firestore:rules` | نشر قواعد الأمان |
| `firebase deploy --only hosting` | نشر الموقع على Firebase Hosting |

## النشر

- **GitHub Pages**: كل المسارات نسبية وworkflow جاهز في `.github/workflows/`.
- **Firebase Hosting**: `firebase deploy --only hosting` (إعدادات الترويسات في `firebase.json`).
- **قواعد Firestore**: `firebase deploy --only firestore:rules`.
- **App Check (اختياري)**: ضع مفتاح reCAPTCHA v3 في `APP_CHECK_SITE_KEY` داخل `js/config.js`.

## ملاحظات

- كل الإعدادات (الأقسام، الأسعار، التقارير) في `js/config.js` فقط — ثم أعد توليد الصفحات.
- الأسعار منقولة من النسخة الأصلية حرفياً حتى لا تتغير أي نتيجة مالية.
- كلمة المرور تُدار عبر حقل "الاسم" (بريد مُولّد `name@hospital.local`)؛ لذلك لا يدعم
  النظام استعادة كلمة المرور بالبريد — يستخدم المستخدم زر "🔑 كلمة المرور" لتغييرها بنفسه.
