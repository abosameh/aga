#!/usr/bin/env node
/* ============================================================
 * backup.js — Full Firestore backup/restore to a local file
 * ------------------------------------------------------------
 * One-time:  npm i firebase-admin
 * Auth:      download a service-account key (Firebase console →
 *            Project settings → Service accounts → Generate key)
 *            then point GOOGLE_APPLICATION_CREDENTIALS at it.
 *
 * Backup:    GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/backup.js [out.json]
 * Restore:   GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/backup.js --restore backup.json
 *
 * Runs with Admin privileges, so it bypasses Firestore rules and
 * backs up every collection (grids/reports/users/messages/system)
 * plus the Firebase Auth user list.
 * ============================================================ */
'use strict';
import fs from 'fs';
import admin from 'firebase-admin';

const PROJECT_ID = 'agahospital-ba7d1';
const COLLECTIONS = ['grids', 'reports', 'dailyForms', 'users', 'messages', 'system'];

admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId: PROJECT_ID });
const db = admin.firestore();

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

function pack(v) {
  if (v && typeof v.toDate === 'function') return { __type: 'timestamp', value: v.toDate().toISOString() };
  return v;
}
function unpack(v) {
  if (v && v.__type === 'timestamp' && v.value) return admin.firestore.Timestamp.fromDate(new Date(v.value));
  return v;
}
function map(data, fn) {
  const out = {};
  for (const [k, val] of Object.entries(data || {})) out[k] = fn(val);
  return out;
}

async function backup(outFile) {
  const collections = {};
  for (const name of COLLECTIONS) {
    const snap = await db.collection(name).get();
    collections[name] = snap.docs.map(d => ({ id: d.id, data: map(d.data(), pack) }));
    console.log(`  ${name}: ${snap.size}`);
  }
  let authUsers = [];
  try {
    authUsers = (await admin.auth().listUsers(1000)).users.map(u => ({
      uid: u.uid, email: u.email, displayName: u.displayName, disabled: u.disabled
    }));
    console.log(`  auth users: ${authUsers.length}`);
  } catch (e) {
    console.warn('  auth users: skipped (' + e.message + ')');
  }
  const payload = {
    meta: { app: 'aga-meal', projectId: PROJECT_ID, exportedAt: new Date().toISOString(), tool: 'backup.js', version: 1 },
    collections,
    authUsers
  };
  fs.writeFileSync(outFile, JSON.stringify(payload, null, 2));
  console.log('Saved → ' + outFile);
}

async function restore(inFile) {
  const payload = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  const collections = payload.collections || {};
  for (const [name, docs] of Object.entries(collections)) {
    if (!Array.isArray(docs)) continue;
    let batch = db.batch();
    let n = 0;
    for (const entry of docs) {
      const ref = entry.id ? db.collection(name).doc(entry.id) : db.collection(name).doc();
      batch.set(ref, map(entry.data || {}, unpack), { merge: true });
      if (++n % 400 === 0) { await batch.commit(); batch = db.batch(); }
    }
    await batch.commit();
    console.log(`  ${name}: restored ${docs.length}`);
  }
  console.log('Restore complete.');
}

const args = process.argv.slice(2);
const restoreIdx = args.indexOf('--restore');
(async () => {
  if (restoreIdx >= 0) {
    const file = args[restoreIdx + 1];
    if (!file) { console.error('Usage: node scripts/backup.js --restore <file.json>'); process.exit(1); }
    await restore(file);
  } else {
    await backup(args[0] || `aga-backup_${stamp()}.json`);
  }
})().catch(e => { console.error('Failed:', e.message); process.exit(1); });
