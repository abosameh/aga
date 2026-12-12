/* ============================================================
 * main.js — Electron main process
 * ------------------------------------------------------------
 * Turns the web app into a desktop application.
 *   - Opens the hub (index.html) in a native window
 *   - Ctrl/Cmd+Shift+I opens DevTools
 *   - Local storage persists inside the user's app-data dir
 *
 * Run:  npx electron .
 * ============================================================ */
'use strict';
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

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
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.loadFile(path.join(__dirname, '..', 'index.html'));

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);   // open external links in the system browser
    return { action: 'deny' };
  });

  return win;
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});
