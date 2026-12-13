#!/usr/bin/env node
/* ============================================================
 * test-math.js — Validates pure helpers + report column math
 * Run:  node scripts/test-math.js
 * ============================================================ */
'use strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const utilsSrc = fs.readFileSync(path.join(ROOT, 'js', 'utils.js'), 'utf8');
const configSrc = fs.readFileSync(path.join(ROOT, 'js', 'config.js'), 'utf8');

const { toNum, fmt, buildPeriodKey, periodRangeLabel, daysInMonth } = loadUtils(utilsSrc);
const SHEETS = extract('SHEETS', configSrc);
const REPORTS = extract('REPORTS', configSrc);

let errors = 0;
const eq = (label, got, want) => {
  if (got !== want) { console.error(`✗ ${label}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); errors++; }
  else console.log(`✓ ${label}`);
};

/* number parsing (incl. Arabic-Indic digits) */
eq("toNum('12.5')", toNum('12.5'), 12.5);
eq("toNum('abc')", toNum('abc'), 0);
eq("toNum('1,200')", toNum('1,200'), 1200);
eq("toNum('-5')", toNum('-5'), -5);
eq('toNum("")', toNum(''), 0);
eq("toNum('٣')", toNum('٣'), 3);
eq("toNum('٤٥')", toNum('٤٥'), 45);

/* formatting */
eq('fmt(12.50)', fmt(12.5), '12.5');
eq('fmt(0.1+0.2)', fmt(0.1 + 0.2), '0.3');
eq('fmt(NaN)', fmt(NaN), '0');

/* date helpers */
eq('daysInMonth(2025,2)', daysInMonth(2025, 2), 28);
eq('daysInMonth(2024,2)', daysInMonth(2024, 2), 29);
eq('buildPeriodKey', buildPeriodKey('page1', 2026, 12, 1), 'page1_2026_12_P1');
eq('periodRangeLabel P1', periodRangeLabel(2026, 12, 1), 'من 1/12/2026 إلى 15/12/2026');
eq('periodRangeLabel P2', periodRangeLabel(2026, 12, 2), 'من 16/12/2026 إلى 31/12/2026');

/* report column mapping (mirrors sheet-engine sumPairs) */
const shiftIndex = { shift1: 0, shift2: 1, shift3: 2, breakfast: 0, lunch: 1, dinner: 2 };
const colOf = (sheet, dept, shift) => {
  const di = sheet.depts.findIndex(d => d.name === dept);
  if (di < 0) return -1;
  const off = sheet.depts.slice(0, di).reduce((s, d) => s + d.span, 0);
  return off + shiftIndex[shift];
};

SHEETS.forEach(sheet => {
  const cols = sheet.depts.reduce((s, d) => s + d.span, 0);
  const finalSum = sheet.depts.some(d => d.finalSum);
  let def = REPORTS[sheet.id];
  while (typeof def === 'string') def = REPORTS[def];
  def.forEach(row => row.pairs.forEach(({ dept, shift }) => {
    const c = colOf(sheet, dept, shift);
    if (c < 0 || c >= cols) { console.error(`✗ ${sheet.id}: ${dept}/${shift} → col ${c} out of range`); errors++; }
    if (finalSum && c === cols - 1) { console.error(`✗ ${sheet.id}: ${dept}/${shift} points at final-sum column`); errors++; }
  }));
});
console.log('✓ report column mapping for all sheets');

if (errors) { console.error(`\n${errors} error(s) found`); process.exit(1); }
console.log('\nAll math checks passed');

function loadUtils(src) {
  return new Function(src + '\n;return { toNum, fmt, buildPeriodKey, periodRangeLabel, daysInMonth };')();
}

function extract(name, src) {
  const re = new RegExp('const\\s+' + name + '\\s*=\\s*(\\[[\\s\\S]*?\\]|\\{[\\s\\S]*?\\});');
  const m = src.match(re);
  if (!m) throw new Error('Cannot extract ' + name);
  return eval('(' + m[1] + ')');
}
