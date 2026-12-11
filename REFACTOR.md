# AGA Hospital Meal System — Refactored Architecture

## Quick Start

```bash
# Install dependencies
npm install

# Development server (with HMR)
npm run dev

# Production build
npm run build

# Preview production build
npm run preview
```

## Project Structure

```
aga/
├── index.html              # Entry pages (unchanged names for GitHub Pages)
├── auth.html
├── admin.html
├── workers.html
├── page1.html .. page7.html
├── logo.png
├── _headers                # GitHub Pages security headers (CSP, HSTS, etc.)
├── firestore.rules         # Firestore security rules
├── vite.config.js          # Vite build configuration
├── package.json
├── .gitignore
├── public/
│   └── sw.js               # Service Worker (offline support)
└── src/
    ├── css/
    │   └── shared.css      # All shared styles (variables, tables, print, etc.)
    └── js/
        ├── shared.js       # Core utilities (Auth, Store, Sync, Table, UI, Page)
        └── main.js         # App entry point (imports shared, initializes Firebase)
```

## Key Improvements

### 1. Shared CSS (`src/css/shared.css`)
- **Single source** for all variables, reset, layout, tables, toolbar, reports, print styles
- **CSS Custom Properties** for theming (--primary, --radius, --shadow-*, etc.)
- **Print-optimized** with `@media print` hiding toolbars, stamps, signatures
- **RTL-first** with logical properties

### 2. Shared JS (`src/js/shared.js`)
| Module | Responsibility |
|--------|----------------|
| `Auth` | Firebase Auth state, sign in/out, admin check |
| `Store` | localStorage wrapper with prefix, auto-save |
| `Sync` | Firestore read/write (meals, invoices) |
| `Table` | Extract/populate waffle grids, auto-save listeners |
| `Report` | Generic report builder (override per page) |
| `UI` | Toasts, status messages, loading, sanitization |
| `Page` | Lifecycle: init, toolbar bindings, save/load/clear |

### 3. Firestore Rules (`firestore.rules`)
- **Per-user isolation**: users only read/write their own `meals/{page}/{uid}`
- **Admin override**: admins access all via `isAdmin()` claim
- **No self-escalation**: users cannot set `isAdmin=true` on themselves
- **Audit logs**: write-only for users, read-only for admins

### 4. CSP Headers (`_headers`)
```
Content-Security-Policy: default-src 'self';
  script-src 'self' 'unsafe-inline' https://www.gstatic.com;
  style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  font-src 'self' https://fonts.gstatic.com;
  connect-src 'self' https://*.firebaseio.com https://*.googleapis.com ...
```

### 5. Vite Build (`vite.config.js`)
- **Multi-page entry** (all 10 HTML files)
- **Terser minification** (console dropped in prod)
- **Code splitting** (Firebase chunk, vendor chunk)
- **Hash filenames** for cache busting
- **Critical CSS inlined** in production
- **Source maps** (hidden in prod)
- **Service Worker** for offline

## Migration Guide

### For Each Page (page1–page7, workers, admin):
1. **Remove inline `<style>`** — link `/src/css/shared.css` instead
2. **Remove inline `<script>`** — move page logic to a `<script type="module">` block
3. **Import shared modules**:
   ```js
   import { AGA } from '/src/js/shared.js';
   const { Auth, Store, Sync, Table, UI, Page } = AGA;
   ```
4. **Call `Page.init(pageId, options)`** in `DOMContentLoaded`:
   ```js
   Page.init('employees', {
     tableSelector: '#mealTable',
     calculator: calculateTotals,
     reportBuilder: buildReport
   });
   ```
5. **Define page-specific**:
   - `DEPTS` array (departments + shifts)
   - `calculateTotals(table)` function
   - `buildReport(reportEl, tableData)` function

### Example: Minimal Page Template
```html
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Page Title</title>
</head>
<body>
  <div class="app">
    <header class="header-top"><div class="header-logo"><img src="logo.png" alt=""></div></header>
    <h1 class="title">Page Title</h1>
    <div class="toolbar">...</div>
    <div class="grid-container"><table class="waffle" id="mealTable">...</table></div>
    <div class="status" id="status"></div>
    <div class="report" id="reportSection" hidden>...</div>
    <footer class="footer">...</footer>
  </div>
  <div id="loading">...</div>

  <script src="https://www.gstatic.com/firebasejs/11.0.0/firebase-app-compat.js"></script>
  <script src="https://www.gstatic.com/firebasejs/11.0.0/firebase-auth-compat.js"></script>
  <script src="https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore-compat.js"></script>
  <script type="module" src="/src/js/main.js"></script>
  <script type="module">
    import { AGA } from '/src/js/shared.js';
    // Page-specific logic here
  </script>
</body>
</html>
```

## Deployment

### GitHub Pages (Current)
1. Push to `main` branch
2. GitHub Pages serves from root
3. `_headers` file automatically applied
4. CSP, HSTS, cache headers active

### Firebase Hosting (Alternative)
```bash
npm install -g firebase-tools
firebase login
firebase init hosting
# Select "dist" as public directory
# Configure as SPA? No (multi-page)
firebase deploy
```
Add `firebase.json`:
```json
{
  "hosting": {
    "public": "dist",
    "headers": [
      { "source": "**", "headers": [ { "key": "Content-Security-Policy", "value": "..." } ] }
    ],
    "rewrites": [ { "source": "**", "destination": "/index.html" } ]
  }
}
```

## Firestore Rules Deployment
```bash
firebase deploy --only firestore:rules
```
Test in Console → Firestore → Rules → Playground.

## Development Tips

- **Dev server**: `npm run dev` → http://localhost:3000
- **Hot Module Replacement** works for CSS/JS
- **Debug globals** in console: `__AGA_STORE__`, `__AGA_AUTH__`, `__AGA_SYNC__`
- **Firebase Emulator** (optional):
  ```bash
  firebase init emulators
  firebase emulators:start
  ```
  Update `shared.js` CONFIG to point to `localhost:8080` when emulating.

## Security Checklist

- [ ] Replace placeholder `apiKey` in `shared.js` with real key
- [ ] Restrict Firebase Auth domains in Console
- [ ] Deploy `firestore.rules` and verify in Playground
- [ ] Enable App Check (reCAPTCHA v3) in Firebase Console
- [ ] Review CSP in `_headers` — remove `'unsafe-inline'` after refactor
- [ ] Set up Firebase Alerts for quota/errors

## License
Internal use — AGA Hospital Meal Management System