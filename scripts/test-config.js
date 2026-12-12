/* ============================================================
 * test-config.js — Validates config.js consistency
 * ------------------------------------------------------------
 * Checks that prices count, dept spans, report pairs and
 * legacy column mapping all line up. Run: npm run test:config
 * ============================================================ */
'use strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const src = fs.readFileSync(path.join(ROOT, 'js', 'config.js'), 'utf8');
const SHEETS = extract('SHEETS', src);
const REPORTS = extract('REPORTS', src);

let errors = 0;
const fail = (msg) => { console.error('✗ ' + msg); errors++; };
const ok = (msg) => console.log('✓ ' + msg);

SHEETS.forEach(sheet => {
  const cols = sheet.depts.reduce((s, d) => s + d.span, 0);
  const finalSum = sheet.depts.some(d => d.finalSum);

  if (sheet.prices && sheet.prices.length !== cols) {
    fail(`${sheet.id}: prices.length (${sheet.prices.length}) != total cols (${cols})`);
  } else ok(`${sheet.id}: ${cols} columns, prices ${sheet.prices ? 'OK' : '— (none)'}`);

  if (sheet.shifts) {
    const expected = sheet.shifts.flat
      ? sheet.shifts.labels.length
      : sheet.shifts.labels.length * sheet.depts.length;
    if (expected !== cols) {
      fail(`${sheet.id}: shifts (${expected}) != total cols (${cols})`);
    }
  }

  /* resolve report references */
  let reportDef = REPORTS[sheet.id];
  let seen = new Set();
  while (typeof reportDef === 'string') {
    if (seen.has(reportDef)) { fail(`${sheet.id}: circular report reference`); break; }
    seen.add(reportDef);
    reportDef = REPORTS[reportDef];
  }

  if (!reportDef) { fail(`${sheet.id}: no report definition`); return; }

  const shiftIndex = { shift1: 0, shift2: 1, shift3: 2, breakfast: 0, lunch: 1, dinner: 2 };

  reportDef.forEach(row => {
    row.pairs.forEach(pair => {
      const di = sheet.depts.findIndex(d => d.name === pair.dept);
      if (di < 0) { fail(`${sheet.id}: report pair dept "${pair.dept}" not found`); return; }
      if (shiftIndex[pair.shift] === undefined) { fail(`${sheet.id}: bad shift "${pair.shift}"`); return; }
      const col = sheet.depts.slice(0, di).reduce((s, d) => s + d.span, 0) + shiftIndex[pair.shift];
      if (col >= cols) { fail(`${sheet.id}: pair ${pair.dept}/${pair.shift} out of range`); }
      if (finalSum && col === cols - 1) { fail(`${sheet.id}: pair points at final-sum column`); }
    });
  });
  ok(`${sheet.id}: ${reportDef.length} report rows OK`);
});

if (errors) { console.error(`\n${errors} error(s) found`); process.exit(1); }
console.log('\nAll config checks passed');

function extract(name, src) {
  const re = new RegExp('const\\s+' + name + '\\s*=\\s*(\\[[\\s\\S]*?\\]|\\{[\\s\\S]*?\\});');
  const m = src.match(re);
  if (!m) throw new Error('Cannot extract ' + name);
  return eval('(' + m[1] + ')');
}
