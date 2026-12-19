# Graph Report - aga-v2  (2026-12-17)

## Corpus Check
- 28 files · ~236,021 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 220 nodes · 215 edges · 29 communities (16 shown, 13 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 18 edges (avg confidence: 0.5)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5c5ea1aa`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- db.cjs
- files
- package.json
- preload.cjs
- build
- test-math.js
- utils.js
- backup.js
- Modular Firebase SDK migration plan
- scripts
- generate-pages.js
- نظام إدارة الوجبات — مستشفى أجا النموذجي
- test-config.js
- Deployment
- config.js
- proxy_vision
- app-bootstrap.js
- auth.js
- cells.js
- cloud.js
- firebase-init.js
- ocr-parser.js
- sheet-engine.js
- storage.js
- summary-engine.js
- work-engine.js
- manifest.json
- sw.js
- nvidia-proxy.js

## God Nodes (most connected - your core abstractions)
1. `files` - 15 edges
2. `scripts` - 10 edges
3. `Modular Firebase SDK migration plan` - 9 edges
4. `build` - 8 edges
5. `نظام إدارة الوجبات — مستشفى أجا النموذجي` - 8 edges
6. `Deployment` - 6 edges
7. `get()` - 5 edges
8. `linux` - 4 edges
9. `genId()` - 3 edges
10. `set()` - 3 edges

## Surprising Connections (you probably didn't know these)
- None detected - all connections are within the same source files.

## Import Cycles
- None detected.

## Communities (29 total, 13 thin omitted)

### Community 0 - "db.cjs"
Cohesion: 0.12
Nodes (15): add(), createCred(), crypto, Database, findCredByEmail(), findCredByUid(), fs, genId() (+7 more)

### Community 1 - "files"
Cohesion: 0.10
Nodes (18): { app, BrowserWindow, Menu, shell, ipcMain, session }, db, path, files, admin.html, auth.html, css/**/*, electron/**/* (+10 more)

### Community 2 - "package.json"
Cohesion: 0.11
Nodes (17): better-sqlite3, electron, electron-builder, author, dependencies, better-sqlite3, description, devDependencies (+9 more)

### Community 3 - "preload.cjs"
Cohesion: 0.17
Nodes (13): appAuth(), authFor(), authInstances, colRef(), docRef(), FieldValue, firebase, firestoreInstance() (+5 more)

### Community 4 - "build"
Cohesion: 0.15
Nodes (13): build, appId, asarUnpack, linux, mac, productName, win, category (+5 more)

### Community 5 - "test-math.js"
Cohesion: 0.15
Nodes (8): configSrc, __dirname, REPORTS, ROOT, SHEETS, shiftIndex, { toNum, fmt, buildPeriodKey, periodRangeLabel, daysInMonth }, utilsSrc

### Community 6 - "utils.js"
Cohesion: 0.20
Nodes (4): daysInMonth(), normalizeDigits(), periodRangeLabel(), toNum()

### Community 7 - "backup.js"
Cohesion: 0.22
Nodes (8): args, backup(), COLLECTIONS, db, pack(), restore(), restoreIdx, unpack()

### Community 8 - "Modular Firebase SDK migration plan"
Cohesion: 0.20
Nodes (9): Current state (compat SDK 10.12.0), Known pre-existing issue (not migration-caused), Modular Firebase SDK migration plan, Phase 1 — absorb leaks into the facade (still compat, no behavior change), Phase 2 — web: modular SDK via CDN ES modules (no build step), Phase 3 — Electron: make modules loadable, port the shim, Phase 4 (optional) — self-host SDK, Rollback / sequencing (+1 more)

### Community 9 - "scripts"
Cohesion: 0.20
Nodes (10): scripts, backup, build, build:linux, build:win, generate, start, test (+2 more)

### Community 10 - "generate-pages.js"
Cohesion: 0.20
Nodes (7): appConfig, configSrc, __dirname, PAGES_DIR, ROOT, sheets, template

### Community 11 - "نظام إدارة الوجبات — مستشفى أجا النموذجي"
Cohesion: 0.22
Nodes (8): الأوامر, البنية, الصفحات, المزايا, النسخ الاحتياطي (Backup), النشر, ملاحظات, نظام إدارة الوجبات — مستشفى أجا النموذجي

### Community 12 - "test-config.js"
Cohesion: 0.22
Nodes (5): __dirname, REPORTS, ROOT, SHEETS, src

### Community 13 - "Deployment"
Cohesion: 0.29
Nodes (6): After deploying, Deployment, Local preview (identical to Pages), Notes, Option A — GitHub Actions (recommended, auto-deploy), Option B — no workflow (manual)

### Community 14 - "config.js"
Cohesion: 0.33
Nodes (5): APP_CONFIG, FIREBASE_CONFIG, PERIODS, REPORTS, SHEETS

### Community 28 - "nvidia-proxy.js"
Cohesion: 0.67
Nodes (3): ALLOWED_HOSTS, CORS, fetch()

## Knowledge Gaps
- **116 isolated node(s):** `path`, `fs`, `crypto`, `Database`, `{ app, BrowserWindow, Menu, shell, ipcMain, session }` (+111 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **13 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `files` connect `files` to `build`?**
  _High betweenness centrality (0.132) - this node is a cross-community bridge._
- **Why does `electron/**/*` connect `files` to `preload.cjs`?**
  _High betweenness centrality (0.126) - this node is a cross-community bridge._
- **Why does `build` connect `build` to `files`, `package.json`?**
  _High betweenness centrality (0.119) - this node is a cross-community bridge._
- **What connects `path`, `fs`, `crypto` to the rest of the system?**
  _116 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `db.cjs` be split into smaller, more focused modules?**
  _Cohesion score 0.11594202898550725 - nodes in this community are weakly interconnected._
- **Should `files` be split into smaller, more focused modules?**
  _Cohesion score 0.09523809523809523 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.1111111111111111 - nodes in this community are weakly interconnected._