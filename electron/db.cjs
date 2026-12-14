'use strict';
/* ============================================================
 * db.js — embedded SQLite store (better-sqlite3)
 * ------------------------------------------------------------
 * A generic Firestore-like document store: docs(coll,id,json) +
 * kv (settings/session) + creds (local auth). Used by the Electron
 * main process; the renderer talks to it over IPC.
 * ============================================================ */

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');

let db = null;

const nowIso = () => new Date().toISOString();
const genId = () => crypto.randomBytes(12).toString('hex');

function init(dir) {
  fs.mkdirSync(dir, { recursive: true });
  db = new Database(path.join(dir, 'aga.db'));
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS docs (coll TEXT, id TEXT, json TEXT, updatedAt TEXT, PRIMARY KEY (coll, id));
    CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
    CREATE TABLE IF NOT EXISTS creds (uid TEXT PRIMARY KEY, email TEXT UNIQUE, displayName TEXT, hash TEXT);
  `);
  return db;
}

/* ---------------- documents ---------------- */

function get(coll, id) {
  const row = db.prepare('SELECT json FROM docs WHERE coll=? AND id=?').get(coll, id);
  return row ? JSON.parse(row.json) : null;
}

function set(coll, id, data, merge) {
  const existing = merge ? get(coll, id) : null;
  const merged = Object.assign({}, existing || {}, data || {});
  db.prepare('INSERT INTO docs (coll,id,json,updatedAt) VALUES (?,?,?,?) ON CONFLICT(coll,id) DO UPDATE SET json=excluded.json, updatedAt=excluded.updatedAt')
    .run(coll, id, JSON.stringify(merged), nowIso());
  return get(coll, id);
}

function update(coll, id, patch) { return set(coll, id, patch, true); }

function remove(coll, id) {
  db.prepare('DELETE FROM docs WHERE coll=? AND id=?').run(coll, id);
  return true;
}

function add(coll, data) {
  const id = genId();
  set(coll, id, data, false);
  return id;
}

function list(coll, orderBy, dir, limit) {
  const rows = db.prepare('SELECT id, json FROM docs WHERE coll=?').all(coll)
    .map(r => ({ id: r.id, data: JSON.parse(r.json) }));
  if (orderBy) {
    rows.sort((a, b) => {
      const av = a.data[orderBy];
      const bv = b.data[orderBy];
      if (av === bv) return 0;
      let cmp;
      if (av === undefined || av === null) cmp = -1;
      else if (bv === undefined || bv === null) cmp = 1;
      else cmp = av > bv ? 1 : -1;
      return dir === 'desc' ? -cmp : cmp;
    });
  }
  return limit ? rows.slice(0, limit) : rows;
}

/* ---------------- key/value (system flag, session) ---------------- */

function getKv(k) {
  const r = db.prepare('SELECT v FROM kv WHERE k=?').get(k);
  return r ? JSON.parse(r.v) : null;
}
function setKv(k, v) {
  db.prepare('INSERT INTO kv (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v));
}
function delKv(k) { db.prepare('DELETE FROM kv WHERE k=?').run(k); }

/* ---------------- local auth ---------------- */

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(String(pw), salt, 32).toString('hex');
  return salt + ':' + h;
}

function verifyPassword(pw, stored) {
  if (!stored || typeof stored !== 'string' || !stored.includes(':')) return false;
  const [salt, h] = stored.split(':');
  const test = crypto.scryptSync(String(pw), salt, 32).toString('hex');
  try { return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(test, 'hex')); }
  catch (_) { return false; }
}

function createCred(email, password, displayName) {
  const uid = genId();
  db.prepare('INSERT INTO creds (uid,email,displayName,hash) VALUES (?,?,?,?)').run(uid, email, displayName || '', hashPassword(password));
  return { uid, email, displayName: displayName || '' };
}
function findCredByEmail(email) { return db.prepare('SELECT * FROM creds WHERE email=?').get(String(email)) || null; }
function findCredByUid(uid) { return db.prepare('SELECT * FROM creds WHERE uid=?').get(uid) || null; }
function setCredPassword(uid, password) { db.prepare('UPDATE creds SET hash=? WHERE uid=?').run(hashPassword(password), uid); }
function setCredName(uid, name) { db.prepare('UPDATE creds SET displayName=? WHERE uid=?').run(name, uid); }

module.exports = {
  init, get, set, update, remove, add, list,
  getKv, setKv, delKv,
  createCred, findCredByEmail, findCredByUid, setCredPassword, setCredName, verifyPassword
};
