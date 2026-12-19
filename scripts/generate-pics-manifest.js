#!/usr/bin/env node
/* Regenerates pics/manifest.json from the image files in pics/.
 * Existing entries keep their rotation; new files get rotation 0,
 * removed files are dropped. Run: node scripts/generate-pics-manifest.js [--watch] */
'use strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PICS_DIR = path.join(__dirname, '..', 'pics');
const MANIFEST_PATH = path.join(PICS_DIR, 'manifest.json');
const EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif']);

function generate() {
  if (!fs.existsSync(PICS_DIR)) return;
  let existing = [];
  try { existing = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')).pics || []; } catch (_) {}
  const byFile = new Map(existing.filter(p => p && p.file).map(p => [p.file, p]));
  const files = fs.readdirSync(PICS_DIR, { withFileTypes: true })
    .filter(d => d.isFile() && EXTENSIONS.has(path.extname(d.name).toLowerCase()))
    .map(d => d.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const pics = files.map(file => byFile.get(file) || { file, rotation: 0 });
  const next = JSON.stringify({ pics }, null, 2) + '\n';
  const current = fs.existsSync(MANIFEST_PATH) ? fs.readFileSync(MANIFEST_PATH, 'utf8') : null;
  if (current !== next) {
    fs.writeFileSync(MANIFEST_PATH, next);
    console.log(`✓ pics/manifest.json (${pics.length} pics)`);
  }
  return pics.length;
}

generate();

if (process.argv.includes('--watch') && fs.existsSync(PICS_DIR)) {
  let timer = null;
  fs.watch(PICS_DIR, (_event, filename) => {
    if (!filename || filename === 'manifest.json') return;
    clearTimeout(timer);
    timer = setTimeout(generate, 300);
  });
  console.log(`Watching ${PICS_DIR} — manifest updates on file add/remove...`);
}
