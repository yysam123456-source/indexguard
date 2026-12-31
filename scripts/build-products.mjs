/**
 * Build product shells from the single canonical userscript core.
 * Source of truth: ../../indexguard-lite.user.js
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const core = resolve(root, 'indexguard-lite.user.js');
const extensionDir = resolve(root, 'products/chrome-extension');

mkdirSync(extensionDir, { recursive: true });
copyFileSync(core, resolve(extensionDir, 'content.js'));

const script = readFileSync(core, 'utf8');
const version = script.match(/^\/\/\s*@version\s+(\S+)/m)?.[1] || '0.0.0';
const manifestPath = resolve(extensionDir, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
manifest.version = version;
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`Synced Chrome extension content.js and manifest.json -> v${version}`);
