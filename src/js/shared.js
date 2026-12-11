/**
 * AGA Hospital Meal System — Shared JavaScript
 * Common utilities: auth guard, localStorage, Firestore sync, reports, DOM helpers
 * Load BEFORE page-specific scripts
 */

// ============================================================================
// CONFIGURATION
// ============================================================================
const CONFIG = {
  firebase: {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "",
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "",
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "",
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
    appId: import.meta.env.VITE_FIREBASE_APP_ID || "",
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || ""
  },
  storagePrefix: "aga_",
  pages: {
    workers: "workers",
    employees: "page1",
    kidneyUnits: "page2",
    freePatients: "page3",
    insurancePatients: "page4",
    selfPayPatients: "page5",
    kidneySelfPayInvoice: "page6",
    kidneyInsuranceInvoice: "page7"
  }
};

// ============================================================================
// FIREBASE INITIALIZATION
// ============================================================================
let firebaseApp, auth, db;

function initFirebase() {
  if (typeof firebase === "undefined") {
    console.warn("[AGA] Firebase SDK not loaded");
    return false;
  }
  try {
    firebaseApp = firebase.initializeApp(CONFIG.firebase);
    auth = firebase.auth();
    db = firebase.firestore();
    console.log("[AGA] Firebase initialized");
    return true;
  } catch (e) {
    console.error("[AGA] Firebase init failed:", e);
    return false;
  }
}

// ============================================================================
// AUTH HELPERS
// ============================================================================
const Auth = {
  currentUser: null,
  listeners: new Set(),

  init() {
    if (!auth) return Promise.resolve(null);
    return new Promise(resolve => {
      auth.onAuthStateChanged(user => {
        this.currentUser = user;
        this.listeners.forEach(cb => cb(user));
        resolve(user);
      });
    });
  },

  onChange(cb) {
    this.listeners.add(cb);
    if (this.currentUser) cb(this.currentUser);
    return () => this.listeners.delete(cb);
  },

  signIn(email, password) {
    return auth.signInWithEmailAndPassword(email, password);
  },

  signOut() {
    return auth.signOut().then(() => { this.currentUser = null; });
  },

  getUser() {
    return this.currentUser;
  },

  isAdmin() {
    const u = this.currentUser;
    return u && u.email && u.email.startsWith("admin@");
  },

  // Synthetic email from display name (used in auth.html)
  emailForName(name) {
    const base = String(name).trim().toLowerCase().replace(/[^a-z0-9\u0621-\u064A]/g, "");
    return base ? `${base}@hospital.local` : "";
  }
};

// ============================================================================
// LOCALSTORAGE WRAPPER
// ============================================================================
const Store = {
  prefix: CONFIG.storagePrefix,

  key(pageId) { return `${this.prefix}${pageId}`; },

  get(pageId, fallback = null) {
    try {
      const raw = localStorage.getItem(this.key(pageId));
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      console.error("[Store] Parse error:", e);
      return fallback;
    }
  },

  set(pageId, data) {
    try {
      localStorage.setItem(this.key(pageId), JSON.stringify(data));
      return true;
    } catch (e) {
      console.error("[Store] Save error:", e);
      return false;
    }
  },

  remove(pageId) { localStorage.removeItem(this.key(pageId)); },

  clearAll() {
    Object.keys(localStorage).filter(k => k.startsWith(this.prefix)).forEach(k => localStorage.removeItem(k));
  },

  // Current user session
  setUser(user) { this.set("currentUser", user); },
  getUser() { return this.get("currentUser"); },
  clearUser() { this.remove("currentUser"); }
};

// ============================================================================
// FIRESTORE SYNC
// ============================================================================
const Sync = {
  async saveOnline(pageId, data, uid) {
    if (!db || !uid) throw new Error("Firestore not ready or user not authenticated");
    const docRef = db.collection("meals").doc(pageId).collection("data").doc(uid);
    await docRef.set({ data, updatedAt: firebase.firestore.FieldValue.serverTimestamp(), uid });
    return true;
  },

  async loadOnline(pageId, uid) {
    if (!db || !uid) throw new Error("Firestore not ready or user not authenticated");
    const docRef = db.collection("meals").doc(pageId).collection("data").doc(uid);
    const snap = await docRef.get();
    return snap.exists ? snap.data().data : null;
  },

  async saveInvoice(pageId, invoiceData, uid) {
    if (!db || !uid) throw new Error("Firestore not ready");
    const docRef = db.collection("invoices").doc(pageId).collection("data").doc(uid);
    await docRef.set({ ...invoiceData, updatedAt: firebase.firestore.FieldValue.serverTimestamp(), uid });
  },

  async loadInvoice(pageId, uid) {
    if (!db || !uid) return null;
    const snap = await db.collection("invoices").doc(pageId).collection("data").doc(uid).get();
    return snap.exists ? snap.data() : null;
  }
};

// ============================================================================
// TABLE UTILITIES (Waffle Grid)
// ============================================================================
const Table = {
  // Extract all editable cell values from a waffle table
  extract(tableSelector = "table.waffle") {
    const table = document.querySelector(tableSelector);
    if (!table) return null;
    const data = [];
    table.querySelectorAll("tbody tr").forEach((row, r) => {
      const rowData = [];
      row.querySelectorAll("td[contenteditable='true']").forEach((cell, c) => {
        rowData.push({ row: r, col: c, value: cell.textContent.trim() });
      });
      if (rowData.length) data.push(rowData);
    });
    return data;
  },

  // Populate table from stored data
  populate(tableSelector, data) {
    const table = document.querySelector(tableSelector);
    if (!table || !data) return;
    data.forEach((rowData, r) => {
      const row = table.querySelectorAll("tbody tr")[r];
      if (!row) return;
      rowData.forEach(({ col, value }) => {
        const cell = row.querySelectorAll("td[contenteditable='true']")[col];
        if (cell) cell.textContent = value;
      });
    });
  },

  // Attach auto-save listeners
  attachAutoSave(tableSelector, pageId, debounceMs = 500) {
    const table = document.querySelector(tableSelector);
    if (!table) return;
    let timer;
    table.addEventListener("input", e => {
      if (!e.target.matches("td[contenteditable='true']")) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const data = Table.extract(tableSelector);
        Store.set(pageId, data);
        Table.updateTotals(tableSelector);
        Table.updateReport(tableSelector);
      }, debounceMs);
    });
  },

  // Calculate row/col totals (page-specific logic injected via callback)
  updateTotals(tableSelector, calculator) {
    const table = document.querySelector(tableSelector);
    if (!table || !calculator) return;
    calculator(table);
  },

  // Update report section (page-specific)
  updateReport(tableSelector, builder) {
    const reportEl = document.querySelector(".report");
    if (!reportEl || !builder) return;
    builder(reportEl, Table.extract(tableSelector));
  }
};

// ============================================================================
// REPORT BUILDER (Generic)
// ============================================================================
const Report = {
  build(reportEl, tableData, options = {}) {
    const { groupByDept = true, sumColumns = "all", labelColumn = 0 } = options;
    // Generic implementation - pages override with specific logic
    console.log("[Report] Using generic builder - override in page script");
  }
};

// ============================================================================
// UI HELPERS
// ============================================================================
const UI = {
  showStatus(msg, type = "info", container = "#status") {
    const el = document.querySelector(container);
    if (!el) return;
    el.textContent = msg;
    el.className = `status msg-${type}`;
    el.style.display = "block";
    if (type !== "loading") setTimeout(() => { el.style.display = "none"; }, 5000);
  },

  hideStatus(container = "#status") {
    const el = document.querySelector(container);
    if (el) el.style.display = "none";
  },

  showLoading(show = true) {
    const el = document.getElementById("loading");
    if (el) el.style.display = show ? "flex" : "none";
  },

  toast(msg, type = "success") {
    const el = document.createElement("div");
    el.className = `toast toast-${type}`;
    el.textContent = msg;
    Object.assign(el.style, {
      position: "fixed", bottom: "20px", left: "50%", transform: "translateX(-50%)",
      padding: "12px 24px", borderRadius: "8px", zIndex: 9999,
      background: type === "success" ? "#2e7d32" : type === "error" ? "#c62828" : "#1565c0",
      color: "#fff", fontWeight: 600, boxShadow: "0 4px 12px rgba(0,0,0,0.2)"
    });
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  },

  confirm(msg) { return window.confirm(msg); },

  // Sanitize contenteditable content (prevent XSS)
  sanitize(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.textContent;
  }
};

// ============================================================================
// PAGE LIFECYCLE HOOKS
// ============================================================================
const Page = {
  current: null,
  init(pageId, options = {}) {
    this.current = pageId;
    console.log(`[AGA] Page init: ${pageId}`);

    // Load saved data
    const saved = Store.get(pageId);
    if (saved && options.tableSelector) {
      Table.populate(options.tableSelector, saved);
    }

    // Attach auto-save
    if (options.tableSelector) {
      Table.attachAutoSave(options.tableSelector, pageId);
    }

    // Auth guard
    Auth.onChange(user => {
      if (!user && pageId !== "auth") {
        window.location.href = "auth.html?return=" + encodeURIComponent(window.location.pathname);
      }
    });

    // Toolbar buttons (generic)
    this.bindToolbar(pageId, options);
  },

  bindToolbar(pageId, options) {
    const saveBtn = document.getElementById("saveOnlineBtn") || document.getElementById("saveBtn");
    const loadBtn = document.getElementById("loadOnlineBtn") || document.getElementById("loadBtn");
    const printBtn = document.getElementById("printBtn");
    const clearBtn = document.getElementById("clearBtn");

    if (saveBtn) saveBtn.onclick = () => this.saveOnline(pageId, options);
    if (loadBtn) loadBtn.onclick = () => this.loadOnline(pageId, options);
    if (printBtn) printBtn.onclick = () => window.print();
    if (clearBtn) clearBtn.onclick = () => this.clearLocal(pageId, options);
  },

  async saveOnline(pageId, options) {
    const user = Auth.getUser();
    if (!user) return UI.showStatus("يجب تسجيل الدخول أولاً", "error");
    UI.showLoading(true);
    UI.showStatus("جاري الحفظ...", "loading");
    try {
      const data = options.tableSelector ? Table.extract(options.tableSelector) : options.getData?.();
      await Sync.saveOnline(pageId, data, user.uid);
      UI.toast("تم الحفظ في السحابة", "success");
      UI.showStatus("تم الحفظ بنجاح", "success");
    } catch (e) {
      console.error(e);
      UI.toast("فشل الحفظ: " + e.message, "error");
      UI.showStatus("فشل الحفظ: " + e.message, "error");
    } finally {
      UI.showLoading(false);
    }
  },

  async loadOnline(pageId, options) {
    const user = Auth.getUser();
    if (!user) return UI.showStatus("يجب تسجيل الدخول أولاً", "error");
    UI.showLoading(true);
    UI.showStatus("جاري التحميل...", "loading");
    try {
      const data = await Sync.loadOnline(pageId, user.uid);
      if (data && options.tableSelector) {
        Table.populate(options.tableSelector, data);
        Store.set(pageId, data);
        Table.updateTotals(options.tableSelector, options.calculator);
        Table.updateReport(options.tableSelector, options.reportBuilder);
      }
      UI.toast("تم التحميل من السحابة", "success");
      UI.showStatus("تم التحميل بنجاح", "success");
    } catch (e) {
      console.error(e);
      UI.toast("فشل التحميل: " + e.message, "error");
      UI.showStatus("فشل التحميل: " + e.message, "error");
    } finally {
      UI.showLoading(false);
    }
  },

  clearLocal(pageId, options) {
    if (!UI.confirm("مسح جميع البيانات المحلية؟")) return;
    Store.remove(pageId);
    if (options.tableSelector) {
      const table = document.querySelector(options.tableSelector);
      table?.querySelectorAll("td[contenteditable='true']").forEach(c => c.textContent = "");
      Table.updateTotals(options.tableSelector, options.calculator);
      Table.updateReport(options.tableSelector, options.reportBuilder);
    }
    UI.toast("تم المسح", "success");
  }
};

// ============================================================================
// EXPORTS (ES Modules + Global for non-module scripts)
// ============================================================================
export { CONFIG, Auth, Store, Sync, Table, Report, UI, Page, initFirebase, db };

// Global fallback for non-module scripts
if (typeof window !== 'undefined') {
  window.AGA = { CONFIG, Auth, Store, Sync, Table, Report, UI, Page, initFirebase };
}

// Auto-init Firebase on load
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initFirebase);
} else {
  initFirebase();
}