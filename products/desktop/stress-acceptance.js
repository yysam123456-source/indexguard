'use strict';

/**
 * IndexGuard Studio 万页级压力与规模验收（本地合成站点，不访问公网）
 * 1) 10,000 URL sitemap 全量发现 + 过滤/截断校验
 * 2) 10,000 URL 全站任务建立、队列持久化与暂停/恢复状态（不逐页渲染全部 1 万页）
 * 3) 120 页真实 Electron 扫描吞吐与内存采样，用于估算万页耗时
 */

const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const reportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-stress-'));
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-stress-userdata-'));
app.setPath('userData', userDataDir);
process.env.INDEXGUARD_SMOKE = '1';
process.env.INDEXGUARD_REPORT_DIR = reportDir;
process.env.INDEXGUARD_SCHEDULE_TICK_MS = '600000';
process.env.INDEXGUARD_SCHEDULE_FIRST_TICK_MS = '600000';
process.env.INDEXGUARD_FULL_SETTLE_MS = '0';
process.env.INDEXGUARD_FULL_RETRIES = '0';
app.disableHardwareAcceleration();

const crawler = require('./lib/site-crawler');
require('./main.js');
app.on('window-all-closed', () => {});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanups = [];
let dashboard = null;
function assert(cond, msg) { if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`); }
async function poll(fn, timeoutMs, label, intervalMs = 120) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try { const v = await fn(); if (v) return v; } catch (e) {}
    await sleep(intervalMs);
  }
  throw new Error(`POLL TIMEOUT: ${label}`);
}
async function executeDashboard(js) { return dashboard.webContents.executeJavaScript(js, true); }
async function runTest(results, name, fn) {
  const started = Date.now();
  try { const info = await fn(); results.push({ name, ok: true, extra: info || null }); console.log(`PASS ${name}${info ? ` ${JSON.stringify(info)}` : ''}`); }
  catch (error) { results.push({ name, ok: false, error: String(error && error.stack || error) }); console.error(`FAIL ${name}: ${error && error.message || error}`); }
}
function pageHtml(base, n) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stress Page ${n}</title><meta name="description" content="stress page ${n}"><link rel="canonical" href="${base}/n/${n}"></head><body><h1>Stress ${n}</h1><p>stress acceptance body ${n}</p></body></html>`;
}

const TOTAL_URLS = 10000;

app.whenReady().then(async () => {
  const results = [];
  cleanups.push(() => { try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {} });
  cleanups.push(() => { try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch (e) {} });

  let BASE = '';
  const server = await new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const base = `http://127.0.0.1:${srv.address().port}`;
      BASE = base;
      const pathname = new URL(req.url, base).pathname;
      if (pathname === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end(`User-agent: *\nSitemap: ${base}/sitemap.xml\n`); return; }
      if (pathname === '/sitemap.xml') {
        const items = [];
        for (let i = 1; i <= TOTAL_URLS; i += 1) items.push(`<url><loc>${base}/n/${i}</loc></url>`);
        const xml = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items.join('')}</urlset>`;
        res.writeHead(200, { 'content-type': 'application/xml', 'content-length': Buffer.byteLength(xml) });
        res.end(xml);
        return;
      }
      if (pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(pageHtml(base, 0)); return; }
      const m = pathname.match(/^\/n\/(\d+)$/);
      if (m) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(pageHtml(base, Number(m[1]))); return; }
      res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found');
    });
    srv.listen(0, '127.0.0.1', () => { cleanups.push(() => new Promise((r) => srv.close(() => r()))); resolve(srv); });
  });
  BASE = `http://127.0.0.1:${server.address().port}`;

  dashboard = await poll(() => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.getTitle() === 'IndexGuard Studio'), 10000, 'dashboard window');
  await poll(() => dashboard.webContents.executeJavaScript(`!!window.indexguardDesktop && document.getElementById('version') && document.getElementById('version').textContent !== 'loading…'`, true).catch(() => false), 10000, 'dashboard ready');

  await runTest(results, `万页发现：10,000 URL sitemap 全量展开、去重与容量校验`, async () => {
    const t0 = Date.now();
    const full = await crawler.discoverFullSiteUrls(`${BASE}/`, { maxUrls: 50000 });
    const elapsed = Date.now() - t0;
    assert(full.source === 'sitemap' && full.sitemapUrlCount === TOTAL_URLS, `sitemap count mismatch: ${JSON.stringify({ source: full.source, count: full.sitemapUrlCount })}`);
    assert(full.urls.length === TOTAL_URLS + 1, `discovered URLs expected ${TOTAL_URLS + 1}, got ${full.urls.length}`);
    assert(full.truncated === false, '50,000 cap should not truncate 10,000 URLs');
    assert(full.urls[0] === `${BASE}/` && full.urls.includes(`${BASE}/n/${TOTAL_URLS}`) && full.urls.includes(`${BASE}/n/1`), 'first/last sitemap URL missing');
    const capped = await crawler.discoverFullSiteUrls(`${BASE}/`, { maxUrls: 10000 });
    assert(capped.urls.length === 10000 && capped.truncated === true, `10,000 cap mismatch: len=${capped.urls.length} truncated=${capped.truncated}`);
    return { ms: elapsed, urls: full.urls.length };
  });

  await runTest(results, '万页级任务：建立 10,000 URL 全站队列、落盘并支持暂停/清空', async () => {
    const started = await executeDashboard(`(function(){
      window.__stressDone = false; window.__stressResult = null;
      window.indexguardDesktop.fullScanStart({ startUrl:${JSON.stringify(`${BASE}/`)}, scanMode:'auto', maxUrls:10000, settleMs:0, pageType:'website' })
        .then((r) => { window.__stressResult = r; window.__stressDone = true; });
      return true;
    })()`);
    assert(started === true, 'stress full scan kickoff failed');
    await poll(async () => {
      const st = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`);
      return st && st.job && st.job.totalPlanned === 10000 && st.job.completed >= 1 ? st.job : null;
    }, 30000, '10k full job created and started');
    await poll(async () => {
      const res = await executeDashboard(`window.indexguardDesktop.fullScanPause()`);
      return res && res.ok ? res : null;
    }, 10000, 'pause accepted');
    const result = await poll(async () => {
      const done = await executeDashboard(`window.__stressDone === true`);
      return done ? await executeDashboard(`window.__stressResult`) : null;
    }, 30000, '10k job paused');
    assert(result && result.ok && result.paused && result.job, `expected paused result, got ${JSON.stringify(result && { ok: result.ok, paused: result.paused })}`);
    assert(result.job.totalPlanned === 10000 && result.job.completed >= 1 && result.job.completed < 10000, `paused progress mismatch: ${JSON.stringify({ completed: result.job.completed, total: result.job.totalPlanned })}`);
    const jobFile = path.join(reportDir, 'full-scan-job.json');
    const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
    assert(job.status === 'paused' && job.queue.length + job.completed === 10000, `job queue mismatch: status=${job.status} queue=${job.queue.length} completed=${job.completed}`);
    const queueBytes = fs.statSync(jobFile).size;
    const discard = await executeDashboard(`window.indexguardDesktop.fullScanDiscard()`);
    assert(discard && discard.ok, `discard failed: ${JSON.stringify(discard)}`);
    return { completedBeforePause: result.job.completed, queueBytes };
  });

  await runTest(results, '真实扫描吞吐：120 页 Electron 逐页扫描基准与内存采样', async () => {
    const urls = [];
    for (let i = 1; i <= 120; i += 1) urls.push(`${BASE}/n/${i}`);
    const t0 = Date.now();
    const started = await executeDashboard(`window.indexguardDesktop.fullScanStart({ scanMode:'list', urlList:${JSON.stringify(urls.join('\n'))}, maxUrls:200, settleMs:0, pageType:'website' })`);
    const elapsed = Date.now() - t0;
    assert(started && started.ok && started.summary && started.summary.total === 120 && started.summary.ok === 120 && started.summary.failed === 0, `120-page scan mismatch: ${JSON.stringify(started && started.summary)}`);
    const pps = elapsed > 0 ? (120 / (elapsed / 1000)) : 0;
    const est10kMin = pps > 0 ? Math.round((TOTAL_URLS / pps / 60) * 10) / 10 : null;
    const mem = process.memoryUsage();
    const summary = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`);
    assert(summary && summary.job && summary.job.status === 'done' && summary.job.completed === 120, `120-page job not done: ${JSON.stringify(summary && summary.job)}`);
    await executeDashboard(`window.indexguardDesktop.fullScanDiscard()`);
    return { pages: 120, ms: elapsed, pagesPerSecond: Math.round(pps * 100) / 100, est10kMinutes: est10kMin, rssMb: Math.round(mem.rss / 1048576) };
  });

  const failed = results.filter((r) => !r.ok);
  console.log('STRESS_ACCEPTANCE=' + JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, failures: failed.map((f) => ({ name: f.name, error: String(f.error).split('\n')[0] })) }));
  for (const cleanup of cleanups.reverse()) { try { await cleanup(); } catch (e) {} }
  try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch (e) {}
  await app.quit();
  process.exit(failed.length ? 1 : 0);
});
