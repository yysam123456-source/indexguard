#!/usr/bin/env node
// Package the Chrome extension shell into a store-uploadable zip (no Chrome Web Store account required to build).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT = path.join(ROOT, 'products', 'chrome-extension');
const manifestPath = path.join(EXT, 'manifest.json');
if (!fs.existsSync(manifestPath)) {
  console.error(`manifest not found: ${manifestPath}`);
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const version = manifest.version || '0.0.0';
const dist = path.join(ROOT, 'dist');
fs.mkdirSync(dist, { recursive: true });
const zipPath = path.join(dist, `indexguard-chrome-v${version}.zip`);
fs.rmSync(zipPath, { force: true });
execFileSync('zip', ['-r', '-X', zipPath, '.', '-x', '*.DS_Store', '-x', '__MACOSX/*'], { cwd: EXT, stdio: 'inherit' });
console.log(JSON.stringify({ ok: true, zipPath, version, manifestVersion: manifest.manifest_version }, null, 2));
