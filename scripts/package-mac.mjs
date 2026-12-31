#!/usr/bin/env node
// Package IndexGuard Studio for macOS without paid Apple Developer certificates.
// Builds an ad-hoc signed .app, a .zip and a .dmg from the locally installed Electron runtime.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESKTOP = path.join(ROOT, 'products', 'desktop');
const pkg = JSON.parse(fs.readFileSync(path.join(DESKTOP, 'package.json'), 'utf8'));
const pkgVersion = pkg.version || '0.0.0';
const appName = 'IndexGuard Studio';
const dist = path.join(ROOT, 'dist');
const electronApp = path.join(DESKTOP, 'node_modules', 'electron', 'dist', 'Electron.app');

if (process.platform !== 'darwin') {
  console.error('package-mac.mjs must run on macOS');
  process.exit(1);
}
if (!fs.existsSync(electronApp)) {
  console.error(`Electron runtime not found: ${electronApp}. Run npm install in products/desktop first.`);
  process.exit(1);
}

fs.mkdirSync(dist, { recursive: true });
const appPath = path.join(dist, `${appName}.app`);
fs.rmSync(appPath, { recursive: true, force: true });
fs.cpSync(electronApp, appPath, { recursive: true, verbatimSymlinks: true });

const infoPlist = path.join(appPath, 'Contents', 'Info.plist');
const plistSet = (key, value) => {
  try {
    execFileSync('/usr/libexec/PlistBuddy', ['-c', `Set :${key} ${value}`, infoPlist], { stdio: 'pipe' });
  } catch (e) {
    try {
      execFileSync('/usr/libexec/PlistBuddy', ['-c', `Add :${key} string ${value}`, infoPlist], { stdio: 'pipe' });
    } catch (e2) {}
  }
};
plistSet('CFBundleDisplayName', appName);
plistSet('CFBundleName', appName);
plistSet('CFBundleIdentifier', 'com.indexguard.studio');
plistSet('CFBundleShortVersionString', pkgVersion);
plistSet('CFBundleVersion', pkgVersion);

// Resources/app mirrors the repository layout so main.js can resolve ROOT = ../..
const resApp = path.join(appPath, 'Contents', 'Resources', 'app');
fs.rmSync(resApp, { recursive: true, force: true });
fs.mkdirSync(resApp, { recursive: true });
fs.writeFileSync(path.join(resApp, 'package.json'), JSON.stringify({
  name: 'indexguard-studio',
  productName: appName,
  version: pkgVersion,
  private: true,
  description: pkg.description || 'IndexGuard Studio desktop app',
  main: 'products/desktop/main.js',
}, null, 2));
fs.copyFileSync(path.join(ROOT, 'indexguard-lite.user.js'), path.join(resApp, 'indexguard-lite.user.js'));

const dstDesktop = path.join(resApp, 'products', 'desktop');
fs.mkdirSync(dstDesktop, { recursive: true });
for (const file of ['main.js', 'preload.js', 'index.html', 'README.md']) {
  const src = path.join(DESKTOP, file);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dstDesktop, file));
}
for (const dir of ['lib', 'assets']) {
  const src = path.join(DESKTOP, dir);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(dstDesktop, dir), { recursive: true });
}

let signed = false;
try {
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'pipe' });
  signed = true;
} catch (e) {
  console.warn('ad-hoc codesign skipped:', String(e && e.message || e));
}

const zipPath = path.join(dist, `indexguard-studio-mac-v${pkgVersion}.zip`);
fs.rmSync(zipPath, { force: true });
execFileSync('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', appPath, zipPath], { stdio: 'inherit' });

const dmgPath = path.join(dist, `indexguard-studio-mac-v${pkgVersion}.dmg`);
fs.rmSync(dmgPath, { force: true });
execFileSync('hdiutil', ['create', '-volname', appName, '-srcfolder', appPath, '-ov', '-format', 'UDZO', dmgPath], { stdio: 'inherit' });

console.log(JSON.stringify({ ok: true, appPath, zipPath, dmgPath, version: pkgVersion, signed }, null, 2));
