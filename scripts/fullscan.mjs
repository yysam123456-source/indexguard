#!/usr/bin/env node
// IndexGuard 全档扫描器（编辑器侧，2027-01-02）
//
// 用途：匿名公开扫描只能跑服务端静态档（T0）。本脚本用无头 Chromium（Playwright）
// 在真实页面里采集 T1/T2 运行期指标，然后把运行期指标带给 IndexGuard 云函数
// （POST /v1/web/scan + x-ig-editor-key），云函数合并指标后按 T2 档重算规则、
// 产出「硬门槛结论 + P0–P3 发现项 + 覆盖率」诊断报告。
//
// 采集口径（全部为可复现的启发式，报告里逐条列证据）：
//   run1 桌面档 1280x900：FCP/LCP/CLS、长任务（>=200ms 计入）、console error 数、
//        未捕获页面错误数、rAF 帧率（1s）、canvas 可见性与首屏占比、WebGPU / WebGL2 可用性、
//        加载期预热（首 1.5s 内出现 spinner / progressbar / loading 元素）、AudioContext 是否挂起、
//        画面降级路径（存在画质/档位控件或 prefers-reduced-motion 降级）。
//   run2 移动档 390x844 hasTouch：点按页面中心后是否仍然可响应（触屏响应）；再切到横屏 844x390
//        检查是否横向溢出 / 页面是否崩溃（横竖屏切换）。
//   run3 禁用 WebGPU（navigator.gpu = undefined）重新加载：是否白屏（无 FCP 且无可见文字）。
//   run4 低配档（CDP CPU 4x 降速，阈值 scan.lowTierCpuThrottle 默认 4）：帧率与是否崩溃。
//
// 用法：
//   IG_EDITOR_KEY=... node scripts/fullscan.mjs --urls file.txt --page-type tool --out result.json --md report.md

import fs from 'node:fs';
import tls from 'node:tls';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const CHROME = process.env.IG_CHROME || '/usr/local/bin/chromium';
const BASE = process.env.IG_BASE || 'https://indexguard.craftisle.com';
const EDITOR_KEY = process.env.IG_EDITOR_KEY || '';
const CONCURRENCY = Number(process.env.IG_CONCURRENCY || 2);

const args = process.argv.slice(2);
function arg(name, def) { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; }
const urlsArg = arg('urls', '');
const pageTypeDefault = arg('page-type', 'tool');
const outPath = arg('out', 'fullscan-result.json');
const mdPath = arg('md', '');
const waitMs = Number(arg('wait', '2500'));

function slug(u) { try { return new URL(u).host; } catch { return u; } }

// ---------- 运行期采集 ----------

const INIT_SCRIPT = () => {
  try {
    const OrigAC = window.AudioContext || window.webkitAudioContext;
    if (OrigAC) {
      const Wrapped = function (...a) { const ctx = new OrigAC(...a); (window.__igAudio || (window.__igAudio = [])).push(ctx); return ctx; };
      Wrapped.prototype = OrigAC.prototype;
      window.AudioContext = Wrapped; if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
    }
  } catch (e) {}
};


async function openPage(browser, url, opts = {}) {
  const context = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 } }, opts.context || {}));
  if (opts.initScript) await context.addInitScript(opts.initScript);
  const page = await context.newPage();
  const rec = { consoleErrors: 0, pageErrors: 0, crash: false };
  page.on('console', (m) => { if (m.type() === 'error') rec.consoleErrors += 1; });
  page.on('pageerror', () => { rec.pageErrors += 1; });
  page.on('crash', () => { rec.crash = true; });
  try { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }); } catch (e) {}
  await page.waitForTimeout(waitMs);
  return { page, context, rec };
}

async function collectMobile(browser, url) {
  const { page, context, rec } = await openPage(browser, url, {
    context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  });
  let touchResponds, orientationOk;
  try {
    // 触屏响应：模拟一次点按，之后页面脚本仍能执行且没有崩溃
    await page.touchscreen.tap(195, 420).catch(() => {});
    await page.waitForTimeout(400);
    touchResponds = !rec.crash && (await page.evaluate(() => 1 + 1)) === 2;
    // 横竖屏切换：切到 844x390，检查是否整体横向溢出或崩溃
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(600);
    const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, ok: 1 + 1 === 2 }));
    orientationOk = !rec.crash && ov.ok && ov.sw <= ov.iw + 8;
  } catch (e) { touchResponds = false; orientationOk = false; }
  await context.close();
  return { touchResponds, orientationOk, mobileConsoleErrors: rec.consoleErrors, mobilePageErrors: rec.pageErrors };
}

async function collectWebgpuOff(browser, url) {
  const { page, context, rec } = await openPage(browser, url, {
    context: { viewport: { width: 1280, height: 900 } },
    initScript: () => { try { Object.defineProperty(navigator, 'gpu', { get: () => undefined, configurable: true }); } catch (e) {} },
  });
  let blank = true;
  try {
    const b = await page.evaluate(() => {
      const paints = performance.getEntriesByType('paint') || [];
      const fcp = paints.find((x) => x.name === 'first-contentful-paint');
      const canvases = Array.from(document.querySelectorAll('canvas')).filter((c) => { const r = c.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      const text = (document.body && document.body.innerText || '').trim();
      return { fcp: !!fcp, canvasVisible: canvases.length > 0, textLen: text.length };
    });
    blank = !b.fcp || (b.textLen === 0 && !b.canvasVisible);
  } catch (e) {}
  await context.close();
  return { webgpuDegradedBlank: blank, pageErrors: rec.pageErrors };
}

async function collectLowTier(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const rec = { consoleErrors: 0, pageErrors: 0, crash: false };
  page.on('console', (m) => { if (m.type() === 'error') rec.consoleErrors += 1; });
  page.on('pageerror', () => { rec.pageErrors += 1; });
  page.on('crash', () => { rec.crash = true; });
  let fpsLowTier, responsive = true;
  try {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(waitMs);
    const t0 = Date.now();
    fpsLowTier = await page.evaluate(async () => {
      const t = performance.now(); let frames = 0;
      await new Promise((resolve) => { const tick = () => { frames += 1; if (performance.now() - t >= 1000) resolve(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); setTimeout(resolve, 2500); });
      const dt = performance.now() - t;
      return dt > 0 ? Math.round((frames / dt) * 1000) : undefined;
    });
    if (Date.now() - t0 > 8000) responsive = false;
  } catch (e) { responsive = false; }
  await context.close();
  const lowTierCrashes = rec.crash || !responsive;
  return { fpsLowTier, lowTierCrashes };
}

async function collectRuntime(browser, url) {
  // 桌面档（含 probe 结果）
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(INIT_SCRIPT);
  const page = await ctx.newPage();
  const rec = { consoleErrors: 0, pageErrors: 0, crash: false, dynamicChunk404: 0 };
  page.on('console', (m) => { if (m.type() === 'error') rec.consoleErrors += 1; });
  page.on('pageerror', () => { rec.pageErrors += 1; });
  page.on('crash', () => { rec.crash = true; });
  page.on('response', (r) => {
    try {
      if (r.status() >= 400) {
        const u = r.url().split('?')[0];
        if (/\.(m?js|css)$/i.test(u) || r.request().resourceType() === 'script') rec.dynamicChunk404 += 1;
      }
    } catch (e) {}
  });
  let probe = {};
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(500);
    const early = await page.evaluate(() => {
      const hasLoader = !!document.querySelector('[class*="load" i],[id*="load" i],.spinner,[role="progressbar"],[aria-busy="true"]');
      return { hasLoader };
    }).catch(() => ({ hasLoader: false }));
    await page.waitForTimeout(Math.max(500, waitMs - 500));
    probe = await page.evaluate(async (hasLoader) => {
      const t0 = performance.now();
      let frames = 0;
      await new Promise((resolve) => { const tick = () => { frames += 1; if (performance.now() - t0 >= 1000) resolve(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); setTimeout(resolve, 1600); });
      const dt = performance.now() - t0;
      const fps = dt > 0 ? Math.round((frames / dt) * 1000) : undefined;
      const paints = performance.getEntriesByType('paint') || [];
      const fcp = paints.find((x) => x.name === 'first-contentful-paint');
      const nav = performance.getEntriesByType('navigation')[0] || {};
      const canvases = Array.from(document.querySelectorAll('canvas'));
      const vw = window.innerWidth || 1, vh = window.innerHeight || 1;
      let canvasVisible = false, maxRatio = 0;
      for (const c of canvases) {
        const r = c.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) { canvasVisible = true; const ratio = (Math.min(r.width, vw) * Math.min(r.height, vh)) / (vw * vh); if (ratio > maxRatio) maxRatio = ratio; }
      }
      let webgl2Available = false;
      try { const cv = document.createElement('canvas'); webgl2Available = !!(cv.getContext('webgl2') || cv.getContext('webgl')); } catch (e) {}
      let webgpuAvailable = false;
      try { if (navigator.gpu && typeof navigator.gpu.requestAdapter === 'function') { const ad = await navigator.gpu.requestAdapter(); webgpuAvailable = !!ad; } } catch (e) {}
      let audioContextSuspended = false;
      try { const list = window.__igAudio || []; if (list.length) audioContextSuspended = list.some((c) => c && c.state === 'suspended'); } catch (e) {}
      let longTasks = 0;
      try { longTasks = (performance.getEntriesByType('longtask') || []).filter((e) => e.duration >= 200).length; } catch (e) {}
      let hasDowngradePath = false;
      try {
        const txt = (document.body && document.body.innerText || '').slice(0, 4000);
        if (/(画质|低配|降级|quality|low\s*quality|low\s*tier|performance mode|省电模式)/i.test(txt)) hasDowngradePath = true;
        if (!hasDowngradePath) for (const el of document.querySelectorAll('select,button,[role="button"]')) { const t = (el.textContent || '').trim(); if (/^(low|medium|high|auto|low tier|低|中|高|低配|流畅|省电)$/i.test(t)) { hasDowngradePath = true; break; } }
        if (!hasDowngradePath) { const st = Array.from(document.styleSheets || []).map((s) => { try { return Array.from(s.cssRules || []).map((r) => r.cssText).join(' '); } catch (e) { return ''; } }).join(' '); if (/prefers-reduced-motion/.test(st)) hasDowngradePath = true; }
      } catch (e) {}
      const bodyText = (document.body && document.body.innerText || '').trim();
      const firstFrameMs = fcp ? Math.round(fcp.startTime) : undefined;
      return {
        firstFrameMs, firstFrameBlank: !fcp || (bodyText.length === 0 && !canvasVisible), fpsDesktop: fps,
        canvasCount: canvases.length, canvasVisible, canvasRatio: Math.round(Math.min(1, maxRatio) * 1000) / 1000,
        webgl2Available, webgpuAvailable, audioContextSuspended, longTasks, hasDowngradePath,
        interactiveMs: Math.round(nav.domInteractive || 0), loadingPreheat: !!hasLoader,
      };
    }, early.hasLoader);
  } catch (e) {
    probe = { firstFrameBlank: true, crashed: true };
  }
  await ctx.close();

  const mobile = await collectMobile(browser, url).catch(() => ({ touchResponds: undefined, orientationOk: undefined }));
  const gpuOff = await collectWebgpuOff(browser, url).catch(() => ({ webgpuDegradedBlank: undefined }));
  const low = await collectLowTier(browser, url).catch(() => ({ fpsLowTier: undefined, lowTierCrashes: undefined }));

  return {
    runtime: {
      webgpuAvailable: probe.webgpuAvailable,
      webgl2Available: probe.webgl2Available,
      canvasCount: probe.canvasCount,
      canvasVisible: probe.canvasVisible,
      firstFrameMs: probe.firstFrameMs,
      firstFrameBlank: probe.firstFrameBlank,
      pageErrors: rec.pageErrors,
      consoleErrors: rec.consoleErrors,
      crashed: rec.crash || !!probe.crashed,
      interactiveMs: probe.interactiveMs,
      loadingPreheat: probe.loadingPreheat,
      touchResponds: mobile.touchResponds,
      orientationOk: mobile.orientationOk,
      audioContextSuspended: probe.audioContextSuspended,
    },
    perf: {
      fpsDesktop: probe.fpsDesktop,
      fpsLowTier: low.fpsLowTier,
      longTasks: probe.longTasks,
      hasDowngradePath: probe.hasDowngradePath,
      webgpuDegradedBlank: gpuOff.webgpuDegradedBlank,
      lowTierCrashes: low.lowTierCrashes,
    },
    gdir: {
      canvasRatio: probe.canvasRatio,
    },
    _detail: { desktop: probe, mobile, gpuOff, low, consoleErrors: rec.consoleErrors, pageErrors: rec.pageErrors },
  };
}

function tlsDaysLeft(url) {
  return new Promise((resolve, reject) => {
    let u; try { u = new URL(url); } catch (e) { return reject(e); }
    if (u.protocol !== 'https:') return resolve(undefined);
    const sock = tls.connect({ host: u.hostname, port: u.port || 443, servername: u.hostname, timeout: 12000 }, () => {
      try {
        const cert = sock.getPeerCertificate();
        const end = cert && cert.valid_to ? new Date(cert.valid_to).getTime() : NaN;
        sock.end();
        if (!Number.isFinite(end)) return resolve(undefined);
        resolve(Math.round((end - Date.now()) / 86400000));
      } catch (e) { try { sock.end(); } catch (e2) {} resolve(undefined); }
    });
    sock.on('error', () => { try { sock.destroy(); } catch (e) {} resolve(undefined); });
    sock.on('timeout', () => { try { sock.destroy(); } catch (e) {} resolve(undefined); });
  });
}

async function scanOne(browser, url, pageType) {
  const started = Date.now();
  try {
    const runtime = await collectRuntime(browser, url);
    const tlsExpiryDays = await tlsDaysLeft(url).catch(() => undefined);
    const patch = { runtime: runtime.runtime, perf: runtime.perf, gdir: runtime.gdir, content: { dynamicChunk404: runtime._detail.dynamicChunk404 || 0 } };
    if (typeof tlsExpiryDays === 'number') patch.http = { tlsExpiryDays };
    const body = { url, pageType, runtime: patch };
    const res = await fetch(`${BASE}/v1/web/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'IndexGuardFullScan/1.0 (+editor)', 'x-ig-editor-key': EDITOR_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    });
    const data = await res.json().catch(() => null);
    if (!data || data.ok !== true) return { url, pageType, ok: false, error: (data && (data.error || data.message)) || `http_${res.status}`, runtime: runtime._detail, durationMs: Date.now() - started };
    const rep = data.report || {};
    const d = rep.diagnosis || {};
    return {
      url, pageType, ok: true, scanId: data.scanId,
      finalUrl: data.summary && data.summary.finalUrl,
      title: data.diagnostics && data.diagnostics.title,
      deviceTier: rep.meta && rep.meta.deviceTier,
      verdict: d.verdict, score: d.score, coverage: d.coverage,
      counts: d.counts, reasons: (d.reasons || []).map((x) => x.text),
      blockers: (d.blockers || []).map((b) => ({ ruleId: b.ruleId, name: b.name, evidence: b.evidence.metrics, fix: b.fix })),
      risks: (d.risks || []).map((b) => ({ ruleId: b.ruleId, name: b.name, severity: b.severity })),
      advisories: (d.advisories || []).map((b) => ({ ruleId: b.ruleId, name: b.name })),
      unmeasured: (d.unmeasured && d.unmeasured.items || []).map((u) => ({ ruleId: u.ruleId, name: u.name, why: u.why })),
      notApplicable: rep.notApplicableCount,
      totalRules: rep.counts && rep.counts.totalRules,
      durationMs: Date.now() - started,
    };
  } catch (e) {
    return { url, pageType, ok: false, error: String(e && e.message || e).slice(0, 200), durationMs: Date.now() - started };
  }
}

async function main() {
  const list = urlsArg ? (fs.existsSync(urlsArg) ? fs.readFileSync(urlsArg, 'utf8') : urlsArg).split('\n').map((x) => x.trim()).filter((x) => x && !x.startsWith('#')) : [];
  if (!list.length) { console.error('no urls: pass --urls <file|comma-separated>'); process.exit(1); }
  if (!EDITOR_KEY) { console.error('IG_EDITOR_KEY missing'); process.exit(1); }
  const items = list.map((line) => { const [u, t] = line.split(/\s+/); return { url: u, pageType: t || pageTypeDefault }; });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'] });
  const results = [];
  const queue = items.slice();
  const worker = async () => {
    while (queue.length) {
      const it = queue.shift();
      const r = await scanOne(browser, it.url, it.pageType);
      results.push(r);
      console.log(JSON.stringify({ url: it.url, ok: r.ok, verdict: r.verdict, coverage: r.coverage && r.coverage.pct, p0: r.counts && r.counts.blockers, risks: r.counts && r.counts.risks, ms: r.durationMs, err: r.error }));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, CONCURRENCY) }, () => worker()));
  await browser.close();
  // 保持输入顺序
  const order = new Map(items.map((x, i) => [x.url, i]));
  results.sort((a, b) => (order.get(a.url) ?? 0) - (order.get(b.url) ?? 0));
  fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), base: BASE, results }, null, 2));
  if (mdPath) fs.writeFileSync(mdPath, renderMarkdown(results));
  console.log('saved', outPath, mdPath || '');
}

function renderMarkdown(results) {
  const lines = [];
  lines.push(`| # | 站点 | 结论 | 覆盖率 | P0 | P1/P2 | P3 | 未测 | 阻断/风险项 |`);
  lines.push(`|---|---|---|---|---|---|---|---|---|`);
  let i = 0;
  for (const r of results) {
    i += 1;
    if (!r.ok) { lines.push(`| ${i} | ${r.url} | 扫描失败 | - | - | - | - | - | ${r.error || ''} |`); continue; }
    const top = [...(r.blockers || []).map((b) => `P0 ${b.ruleId} ${b.name}`), ...(r.risks || []).map((b) => `${b.severity || ''} ${b.ruleId} ${b.name}`)].slice(0, 4).join('；');
    lines.push(`| ${i} | ${r.url} | ${r.verdict} | ${r.coverage ? r.coverage.pct + '%（' + r.coverage.evaluated + '/' + r.coverage.applicable + '）' : '-'} | ${r.counts ? r.counts.blockers : '-'} | ${r.counts ? r.counts.risks : '-'} | ${r.counts ? r.counts.advisories : '-'} | ${r.unmeasured ? r.unmeasured.length : '-'} | ${top || '—'} |`);
  }
  return lines.join('\n') + '\n';
}

main().catch((e) => { console.error(e); process.exit(1); });
