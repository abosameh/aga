'use strict';
/* ============================================================
 * main.js — Electron main process
 * ------------------------------------------------------------
 * Desktop build with an embedded SQLite backend. The Firebase CDN
 * is blocked so the renderer's `firebase` global falls back to the
 * SQLite-backed shim exposed by preload.js.
 * ============================================================ */

const { app, BrowserWindow, Menu, shell, ipcMain, session } = require('electron');
const fs = require('fs');
const path = require('path');
const db = require('./db.cjs');

function refreshPicsManifest() {
  try {
    const dir = path.join(__dirname, '..', 'pics');
    if (!fs.existsSync(dir)) return;
    const exts = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif']);
    const manifestPath = path.join(dir, 'manifest.json');
    let existing = [];
    try { existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8')).pics || []; } catch (_) {}
    const byFile = new Map(existing.filter(p => p && p.file).map(p => [p.file, p]));
    const files = fs.readdirSync(dir, { withFileTypes: true })
      .filter(d => d.isFile() && exts.has(path.extname(d.name).toLowerCase()))
      .map(d => d.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const next = JSON.stringify({ pics: files.map(file => byFile.get(file) || { file, rotation: 0 }) }, null, 2) + '\n';
    if (!fs.existsSync(manifestPath) || fs.readFileSync(manifestPath, 'utf8') !== next) fs.writeFileSync(manifestPath, next);
  } catch (_) {}
}

const isMac = process.platform === 'darwin';

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: 'نظام إدارة الوجبات — مستشفى أجا النموذجي',
    autoHideMenuBar: !isMac,
    icon: path.join(__dirname, '..', 'logo.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: false,
      nodeIntegration: false,
      sandbox: false
    }
  });

  win.loadFile(path.join(__dirname, '..', 'index.html'));

  win.webContents.on('console-message', (e, level, message) => {
    if (level >= 2) console.error('[renderer]', message);
  });
  win.webContents.on('render-process-gone', (e, details) => {
    console.error('[renderer-gone]', JSON.stringify(details));
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Handle print from renderer
  win.webContents.on('print', (e, options) => {
    e.preventDefault();
    win.webContents.print(options);
  });

  return win;
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  refreshPicsManifest();
  db.init(app.getPath('userData'));

  /* Force the offline backend: never load the real Firebase SDK. */
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['https://www.gstatic.com/firebasejs/*'] },
    (details, callback) => callback({ cancel: true })
  );

  /* ---------------- IPC: documents ---------------- */
  ipcMain.handle('db:get', (e, { coll, id }) => db.get(coll, id));
  ipcMain.handle('db:set', (e, { coll, id, data, merge }) => db.set(coll, id, data, merge));
  ipcMain.handle('db:update', (e, { coll, id, patch }) => db.update(coll, id, patch));
  ipcMain.handle('db:delete', (e, { coll, id }) => db.remove(coll, id));
  ipcMain.handle('db:add', (e, { coll, data }) => db.add(coll, data));
  ipcMain.handle('db:list', (e, { coll, orderBy, dir, limit, whereField, whereOp, whereValue }) => db.list(coll, orderBy, dir, limit, whereField, whereOp, whereValue));

  /* ---------------- IPC: key/value ---------------- */
  ipcMain.handle('kv:get', (e, k) => db.getKv(k));
  ipcMain.handle('kv:set', (e, { k, v }) => { db.setKv(k, v); return true; });
  ipcMain.handle('kv:del', (e, k) => { db.delKv(k); return true; });

  /* ---------------- IPC: print ---------------- */
  ipcMain.handle('print', (e, options = {}) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (win) {
      win.webContents.print({ silent: false, printBackground: true, ...options });
    }
    return { success: true };
  });

  /* ---------------- IPC: NVIDIA Vision API ---------------- */
  function extractJsonFromResponse(text) {
    if (!text) return null;
    try { return JSON.parse(text.trim()); } catch (_) {}
    let cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    try { return JSON.parse(cleaned); } catch (_) {}
    const firstBrace = cleaned.indexOf('{');
    const firstBracket = cleaned.indexOf('[');
    let start = -1;
    if (firstBrace !== -1 && firstBracket !== -1) start = Math.min(firstBrace, firstBracket);
    else if (firstBrace !== -1) start = firstBrace;
    else if (firstBracket !== -1) start = firstBracket;
    if (start !== -1) {
      const openChar = cleaned[start];
      const closeChar = openChar === '{' ? '}' : ']';
      let depth = 0;
      let inString = false;
      let escape = false;
      for (let i = start; i < cleaned.length; i++) {
        const ch = cleaned[i];
        if (inString) {
          if (escape) escape = false;
          else if (ch === '\\') escape = true;
          else if (ch === '"') inString = false;
        } else {
          if (ch === '"') inString = true;
          else if (ch === openChar) depth++;
          else if (ch === closeChar) depth--;
        }
        if (depth === 0) {
          const candidate = cleaned.slice(start, i + 1);
          try { return JSON.parse(candidate); } catch (_) {}
          break;
        }
      }
    }
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) { try { return JSON.parse(match[0]); } catch (_) {} }
    return null;
  }

  ipcMain.handle('nvidia-vision', async (e, { base64, mimeType, apiKey, endpoint, model }) => {
    const prompt = `You are an OCR data extraction engine for Egyptian hospital meal forms.
Read the image "إستمارة الحركة اليومية لحصر الوجبات اليومية المنصرفة للمرضى والعاملين" carefully.
Extract ONLY numbers (convert Arabic words: واحد=1, اثنان=2, ثلاثة=3, أربعة=4, خمسة=5, ستة=6, سبعة=7, ثمانية=8, تسعة=9, عشرة=10, etc. to digits).
Empty cells or "/" or "-" become empty string "".

OUTPUT RULES - VIOLATION = FAILURE:
1. Output ONLY a single valid JSON object. NO markdown, NO commentary, NO explanations.
2. Do NOT include any text before or after the JSON.
3. Do NOT wrap in code fences.
4. Use EXACTLY the keys below.

{
  "date": { "weekday": "", "day": "", "month": "", "year": "" },
  "patients": {
    "مجاني": { "إفطار": {}, "غداء": {}, "عشاء": {} },
    "التأمين": { "إفطار": {}, "غداء": {}, "عشاء": {} },
    "نفقة الدولة": { "إفطار": {}, "غداء": {}, "عشاء": {} },
    "العدد الإجمالي": {}
  },
  "workers": { "إفطار": {}, "غداء": {}, "عشاء": {} },
  "dialysis": {
    "نفقة دولة": { "الشفت الأول": "", "الشفت الثاني": "", "الشفت الثالث": "" },
    "تأمين صحي": { "الشفت الأول": "", "الشفت الثاني": "", "الشفت الثالث": "" }
  },
  "category": { "بلهارسيا": "", "ناقلات": "", "ملاريا": "", "الوحدات": "", "أشعة": "" },
  "milk": { "المغسلة": "", "التعقيم": "", "الانتظار": "", "الإجمالي": "" }
}

Patient department keys (21 per meal):
["اعتيادي","درن وعالى","صدر","ضغط","سكري","كبدي","ت سكري","كلوي","سوائل","رايل","رايل ت","سهل البلع","كلوي سكري","حمى","شهور","١ : ٢","٢ : ٤","٤ : ٨","٨ : ١٢","مراهق"]

Worker department keys (13 per meal):
["أطباء","تمريض","عمال","معمل","بنك الدم","كاتب استقبال","تخدير","ماكينة","صيدلي طوارئ","صيانة","أشعة","عمال غاز"]

REMEMBER: Pure JSON only. Nothing else.`;

    const targetEndpoint = endpoint || 'https://integrate.api.nvidia.com/v1/chat/completions';
    const targetModel = model || 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
    const isReasoningModel = targetModel.includes('reasoning');

    const body = {
      model: targetModel,
      temperature: 0.1,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}`, detail: 'high' } }
        ]
      }]
    };
    if (isReasoningModel) {
      body.reasoning_budget = 16384;
      body.chat_template_kwargs = { enable_thinking: true };
    } else {
      body.response_format = { type: 'json_object' };
    }

    const resp = await fetch(targetEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    });

    if (!resp.ok) {
      const errBody = await resp.json().catch(() => ({}));
      throw new Error(errBody.error?.message || `HTTP ${resp.status}`);
    }

    const result = await resp.json();
    const msg = result.choices?.[0]?.message || {};
    const rawText = msg.reasoning_content || msg.content || '';
    const parsed = extractJsonFromResponse(rawText);
    if (!parsed) throw new Error('Failed to extract JSON from model response');
    return JSON.stringify(parsed);
  });

  /* ---------------- IPC: auth ---------------- */
  ipcMain.handle('auth:create', (e, { email, password, name }) => db.createCred(email, password, name));
  ipcMain.handle('auth:byEmail', (e, email) => db.findCredByEmail(email));
  ipcMain.handle('auth:byUid', (e, uid) => db.findCredByUid(uid));
  ipcMain.handle('auth:setPassword', (e, { uid, password }) => { db.setCredPassword(uid, password); return true; });
  ipcMain.handle('auth:setName', (e, { uid, name }) => { db.setCredName(uid, name); return true; });
  ipcMain.handle('auth:verify', (e, { password, hash }) => db.verifyPassword(password, hash));

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});
