#!/usr/bin/env node
/* ============================================================
 * generate-pages.js — Builds the five page HTML files from
 * template.html + config.js. Run:  node scripts/generate-pages.js
 * ============================================================ */
'use strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ROOT = path.join(__dirname, '..');
const PAGES_DIR = path.join(ROOT, 'pages');

/* Extract APP_CONFIG and SHEETS from config.js (plain object literals,
 * safe to eval — the file is part of this repo). */
const configSrc = fs.readFileSync(path.join(ROOT, 'js', 'config.js'), 'utf8');
const appConfig = extract('APP_CONFIG', configSrc);
const sheets = extract('SHEETS', configSrc);

const ORG_NAME = appConfig.hospitalName;
const ORG_SUB = appConfig.ministryName;
const DEVELOPER = appConfig.developer;

const template = fs.readFileSync(path.join(PAGES_DIR, 'template.html'), 'utf8');

sheets.forEach(sheet => {
  const nounMatch = String(sheet.title).match(/^جدول تفريغ وجبات مرضى\s*(.+)$/);
  const summaryTitle = sheet.summaryTitle || (nounMatch
    ? `بيان بإجمالي عدد الوجبات لمرضى ${nounMatch[1]} و أسعارها`
    : 'بيان الإجمالي');
  const html = template
    .replace(/__SHEET_ID__/g, sheet.id)
    .replace(/__TITLE__/g, sheet.title)
    .replace(/__DESC__/g, sheet.title)
    .replace(/__SUMMARY_TITLE__/g, summaryTitle)
    .replace(/__ORG_NAME__/g, ORG_NAME)
    .replace(/__ORG_SUB__/g, ORG_SUB)
    .replace(/__DEVELOPER__/g, DEVELOPER);
  const out = path.join(ROOT, sheet.file);
  fs.writeFileSync(out, html);
  console.log(`✓ ${sheet.file} (${sheet.id})`);
});

/* Standalone live pages: page6 (invoices) + page7 (workers). */
function emitStandalone(templateFile, outFile, token, value) {
  const p = path.join(PAGES_DIR, templateFile);
  if (!fs.existsSync(p)) return;
  const html = fs.readFileSync(p, 'utf8')
    .replace(new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), value)
    .replace(/__ORG_NAME__/g, ORG_NAME)
    .replace(/__ORG_SUB__/g, ORG_SUB)
    .replace(/__DEVELOPER__/g, DEVELOPER);
  fs.writeFileSync(path.join(ROOT, outFile), html);
  console.log(`✓ ${outFile}`);
}
emitStandalone('template-summary.html', 'page6.html', '__SUMMARY_TITLE__', 'بيان فاتوره — إدخال أعداد الوجبات');
emitStandalone('template-work.html', 'page7.html', '__WORK_TITLE__', 'بيان فاتوره — العاملين');

function extract(name, src) {
  const re = new RegExp('const\\s+' + name + '\\s*=\\s*(\\[[\\s\\S]*?\\]|\\{[\\s\\S]*?\\});');
  const m = src.match(re);
  if (!m) throw new Error('Cannot extract ' + name);
  return eval('(' + m[1] + ')');
}
