'use strict';
/* ============================================================
 * main.js — Electron main process
 * ------------------------------------------------------------
 * Desktop build with an embedded SQLite backend. The Firebase CDN
 * is blocked so the renderer's `firebase` global falls back to the
 * SQLite-backed shim exposed by preload.js.
 * ============================================================ */

const { app, BrowserWindow, Menu, shell, ipcMain, session } = require('electron');
const path = require('path');
const db = require('./db.cjs');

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
  ipcMain.handle('db:list', (e, { coll, orderBy, dir, limit }) => db.list(coll, orderBy, dir, limit));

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
