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
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await withTimeout(page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }), 23000, null);
  await page.waitForTimeout(waitMs);
  return { page, context, rec };
}


// 页面操作一律加保险丝：导航 / 弹窗 / 新建标签等异常页面不能把整个扫描卡死
function withTimeout(p, ms, fallback) {
  return Promise.race([
    Promise.resolve(p).catch(() => fallback),
    new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}
async function safeClose(context) {
  await withTimeout(context.close(), 5000, null);
}

async function collectMobile(browser, url) {
  const { page, context, rec } = await openPage(browser, url, {
    context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  });
  let touchResponds, orientationOk;
  try {
    // 触屏响应：模拟一次点按（点按可能触发跳转/新开标签，属于正常响应），之后页面脚本仍能执行且没有崩溃
    await withTimeout(page.touchscreen.tap(195, 420), 4000, null);
    await withTimeout(page.waitForTimeout(400), 1500, null);
    const alive = await withTimeout(page.evaluate(() => 1 + 1), 4000, null);
    touchResponds = alive === 2 ? true : alive === null ? undefined : !rec.crash;
    // 横竖屏切换：切到 844x390，检查是否整体横向溢出或崩溃
    await withTimeout(page.setViewportSize({ width: 844, height: 390 }), 4000, null);
    await withTimeout(page.waitForTimeout(600), 1500, null);
    const ov = await withTimeout(page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, ok: 1 + 1 === 2 })), 4000, null);
    orientationOk = ov ? (!rec.crash && ov.ok && ov.sw <= ov.iw + 8) : undefined;
  } catch (e) { touchResponds = undefined; orientationOk = undefined; }
  await safeClose(context);
  return { touchResponds, orientationOk, mobileConsoleErrors: rec.consoleErrors, mobilePageErrors: rec.pageErrors };
}

async function collectWebgpuOff(browser, url) {
  const { page, context, rec } = await openPage(browser, url, {
    context: { viewport: { width: 1280, height: 900 } },
    initScript: () => { try { Object.defineProperty(navigator, 'gpu', { get: () => undefined, configurable: true }); } catch (e) {} },
  });
  let blank;
  try {
    const b = await withTimeout(page.evaluate(() => {
      const paints = performance.getEntriesByType('paint') || [];
      const fcp = paints.find((x) => x.name === 'first-contentful-paint');
      const canvases = Array.from(document.querySelectorAll('canvas')).filter((c) => { const r = c.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      const text = (document.body && document.body.innerText || '').trim();
      return { fcp: !!fcp, canvasVisible: canvases.length > 0, textLen: text.length };
    }), 5000, null);
    if (b) blank = !b.fcp || (b.textLen === 0 && !b.canvasVisible);
  } catch (e) {}
  await safeClose(context);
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
    await withTimeout(page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }), 33000, null);
    await withTimeout(page.waitForTimeout(waitMs), waitMs + 2000, null);
    const t0 = Date.now();
    fpsLowTier = await withTimeout(page.evaluate(async () => {
      const t = performance.now(); let frames = 0;
      await new Promise((resolve) => { const tick = () => { frames += 1; if (performance.now() - t >= 1000) resolve(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); setTimeout(resolve, 2500); });
      const dt = performance.now() - t;
      return dt > 0 ? Math.round((frames / dt) * 1000) : undefined;
    }), 8000, null);
    if (Date.now() - t0 > 8000) responsive = false;
    if (fpsLowTier === null) responsive = false;
  } catch (e) { responsive = false; }
  await safeClose(context);
  const lowTierCrashes = rec.crash || !responsive;
  return { fpsLowTier: typeof fpsLowTier === 'number' ? fpsLowTier : undefined, lowTierCrashes };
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
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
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
    await withTimeout(page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 }), 28000, null);
    await withTimeout(page.waitForTimeout(500), 1500, null);
    const early = await withTimeout(page.evaluate(() => {
      const hasLoader = !!document.querySelector('[class*="load" i],[id*="load" i],.spinner,[role="progressbar"],[aria-busy="true"]');
      return { hasLoader };
    }), 4000, { hasLoader: false });
    await withTimeout(page.waitForTimeout(Math.max(500, waitMs - 500)), waitMs + 1500, null);
    probe = await withTimeout(page.evaluate(async (hasLoader) => {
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
      // 压缩观测：浏览器侧能拿到解码后字节与传输字节，transferSize 明显小于 decodedBodySize 即说明线上启用了压缩
      let assetsCompressed;
      try {
        if (nav && nav.decodedBodySize > 0 && nav.transferSize > 0) assetsCompressed = nav.transferSize < nav.decodedBodySize * 0.95;
      } catch (e) {}
      return {
        firstFrameMs, firstFrameBlank: !fcp || (bodyText.length === 0 && !canvasVisible), fpsDesktop: fps, assetsCompressed,
        canvasCount: canvases.length, canvasVisible, canvasRatio: Math.round(Math.min(1, maxRatio) * 1000) / 1000,
        webgl2Available, webgpuAvailable, audioContextSuspended, longTasks, hasDowngradePath,
        interactiveMs: Math.round(nav.domInteractive || 0), loadingPreheat: !!hasLoader,
      };
    }, early.hasLoader), 9000, null);
    if (!probe) probe = { firstFrameBlank: undefined, crashed: false };
  } catch (e) {
    probe = { firstFrameBlank: true, crashed: true };
  }
  await safeClose(ctx);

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
      assetsCompressed: probe.assetsCompressed,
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

function shapeFromReport(url, pageType, report, d, meta, started) {
  const rep = report || {};
  const diag = d || rep.diagnosis || {};
  return {
    url, pageType, ok: true,
    scanId: meta.scanId || '',
    finalUrl: meta.finalUrl || url,
    title: meta.title || '',
    deviceTier: (rep.meta && rep.meta.deviceTier) || meta.deviceTier || 'T2',
    verdict: diag.verdict, score: diag.score, coverage: diag.coverage,
    counts: diag.counts, reasons: (diag.reasons || []).map((x) => x.text),
    blocked: !!(diag.blocked && diag.blocked.detected), blockedReason: (diag.blocked && diag.blocked.reason) || '',
    blockers: (diag.blockers || []).map((x) => ({ ruleId: x.ruleId, name: x.name, evidence: x.evidence && x.evidence.metrics, fix: x.fix })),
    risks: (diag.risks || []).map((x) => ({ ruleId: x.ruleId, name: x.name, severity: x.severity })),
    advisories: (diag.advisories || []).map((x) => ({ ruleId: x.ruleId, name: x.name })),
    unmeasured: (diag.unmeasured && diag.unmeasured.items || []).map((u) => ({ ruleId: u.ruleId, name: u.name, why: u.why })),
    notApplicable: rep.notApplicableCount,
    totalRules: rep.counts && rep.counts.totalRules,
    durationMs: Date.now() - started,
  };
}

// 自扫兜底：IndexGuard 的 Worker 去 fetch 自己的域名会回环超时（Cloudflare 522），
// 这种情况下在本地进程里跑同一套 probe + engine + diagnosis（同一份代码，口径一致）。
async function localScan(url, pageType, patch, started) {
  const probeMod = await import('../telemetry/src/probe.mjs');
  const eng = await import('../telemetry/src/engine.mjs');
  const diagMod = await import('../telemetry/src/diagnosis.mjs');
  const r = await probeMod.probeUrl(url, { pageType, sampleSitemap: true, sampleSize: 5, timeoutMs: 18000 });
  if (!r || !r.ok) return { url, pageType, ok: false, error: (r && r.error) || 'probe_failed', durationMs: Date.now() - started };
  const metrics = JSON.parse(JSON.stringify(r.metrics));
  for (const sec of ['runtime', 'perf', 'gdir']) {
    if (!patch[sec]) continue;
    metrics[sec] = Object.assign({}, metrics[sec] || {}, patch[sec]);
  }
  if (patch.content) metrics.content = Object.assign({}, metrics.content || {}, patch.content);
  if (patch.http) metrics.http = Object.assign({}, metrics.http || {}, patch.http);
  const report = eng.evaluate(metrics, eng.RULES_DOC, eng.THRESHOLDS_DOC, { mode: 'single', deviceTier: 'T2' });
  const d = diagMod.buildDiagnosis(report, eng.RULES_DOC, { status: metrics.http && metrics.http.status, title: (r.extra && r.extra.title) || (r.metrics && r.metrics.content && r.metrics.content.titleText) });
  return shapeFromReport(url, pageType, report, d, { title: r.extra && r.extra.title, finalUrl: r.finalUrl, scanId: 'local', deviceTier: 'T2' }, started);
}

async function scanOne(browser, url, pageType) {
  const started = Date.now();
  try {
    const runtime = await collectRuntime(browser, url);
    const tlsExpiryDays = await tlsDaysLeft(url).catch(() => undefined);
    const patch = { runtime: runtime.runtime, perf: runtime.perf, gdir: runtime.gdir, content: { dynamicChunk404: runtime._detail.dynamicChunk404 || 0 } };
    if (typeof tlsExpiryDays === 'number') patch.http = { tlsExpiryDays };
    const selfHost = /^https?:\/\/(indexguard\.craftisle\.com|indexguard-telemetry\.)/i.test(url);
    if (selfHost) return await localScan(url, pageType, patch, started);
    const res = await fetch(`${BASE}/v1/web/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'IndexGuardFullScan/1.0 (+editor)', 'x-ig-editor-key': EDITOR_KEY },
      body: JSON.stringify({ url, pageType, runtime: patch }),
      signal: AbortSignal.timeout(60000),
    });
    const data = await res.json().catch(() => null);
    if (!data || data.ok !== true) return { url, pageType, ok: false, error: (data && (data.error || data.message)) || `http_${res.status}`, runtime: runtime._detail, durationMs: Date.now() - started };
    return shapeFromReport(url, pageType, data.report, data.report && data.report.diagnosis, {
      scanId: data.scanId,
      finalUrl: data.summary && data.summary.finalUrl,
      title: data.diagnostics && data.diagnostics.title,
    }, started);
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
      // 单 URL 硬超时：个别页面（下载流 / beforeunload 卡死等）不能拖住整批
      const perUrlMs = Number(process.env.IG_URL_TIMEOUT_MS || 120000);
      const r = await Promise.race([
        scanOne(browser, it.url, it.pageType),
        new Promise((resolve) => setTimeout(() => resolve({ url: it.url, pageType: it.pageType, ok: false, error: `timeout_${Math.round(perUrlMs / 1000)}s`, durationMs: perUrlMs }), perUrlMs)),
      ]);
      results.push(r);
      // 增量落盘：中途被打断也不丢已完成的结果
      try { fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), base: BASE, partial: true, results }, null, 2)); } catch (e) {}
      console.log(JSON.stringify({ url: it.url, ok: r.ok, verdict: r.verdict, coverage: r.coverage && r.coverage.pct, p0: r.counts && r.counts.blockers, risks: r.counts && r.counts.risks, ms: r.durationMs, err: r.error }));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, CONCURRENCY) }, () => worker()));
  await browser.close();
  // 保持输入顺序
  const order = new Map(items.map((x, i) => [x.url, i]));
  results.sort((a, b) => (order.get(a.url) ?? 0) - (order.get(b.url) ?? 0));
  fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), base: BASE, partial: false, results }, null, 2));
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
