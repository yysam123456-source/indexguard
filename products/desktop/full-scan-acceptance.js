'use strict';

/**
 * IndexGuard Studio 全站全量扫描（Pro）验收
 * - 完整展开 sitemapindex、同域过滤、robots Disallow 过滤、maxUrls 截断
 * - 超过 50 页上限的站点（54 页）真正全量扫描
 * - 暂停 / 断点继续 / 结果汇总 / full-scan-results.jsonl 明细
 * - Pro 门禁（INDEXGUARD_ENFORCE_PRO=1 时未授权拒绝）
 * - 汇总报告导出
 */

const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const reportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-full-'));
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-full-userdata-'));
app.setPath('userData', userDataDir);
process.env.INDEXGUARD_SMOKE = '1';
process.env.INDEXGUARD_REPORT_DIR = reportDir;
process.env.INDEXGUARD_SCHEDULE_TICK_MS = '600000';
process.env.INDEXGUARD_SCHEDULE_FIRST_TICK_MS = '600000';
process.env.INDEXGUARD_FULL_SETTLE_MS = '20';
process.env.INDEXGUARD_FULL_RETRIES = '0';
app.disableHardwareAcceleration();

const crawler = require('./lib/site-crawler');
const fullScan = require('./lib/full-scan');
require('./main.js');
app.on('window-all-closed', () => {});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanups = [];
let dashboard = null;

function assert(cond, msg) { if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`); }
function send(res, status, type, body) { res.writeHead(status, { 'content-type': type }); res.end(body); }
async function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      cleanups.push(() => new Promise((r) => server.close(() => r())));
      resolve(server);
    });
  });
}
async function poll(fn, timeoutMs, label, intervalMs = 120) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeoutMs) {
    try { const value = await fn(); if (value) return value; } catch (e) { lastError = e; }
    await sleep(intervalMs);
  }
  throw new Error(`POLL TIMEOUT: ${label}${lastError ? ` (${lastError.message || lastError})` : ''}`);
}
async function executeDashboard(js) { return dashboard.webContents.executeJavaScript(js, true); }
async function runTest(results, name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log(`PASS ${name}`); }
  catch (error) { results.push({ name, ok: false, error: String(error && error.stack || error) }); console.error(`FAIL ${name}: ${error && error.message || error}`); }
}
function pageHtml(base, n) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Full Page ${n}</title><meta name="description" content="Full scan acceptance page ${n}."><link rel="canonical" href="${base}/p/${n}"></head><body><h1>Full ${n}</h1><p>full scan acceptance short body ${n}</p></body></html>`;
}

app.whenReady().then(async () => {
  const results = [];
  cleanups.push(() => { try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {} });
  cleanups.push(() => { try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch (e) {} });

  let BASE = '';
  const server = await startServer((req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    BASE = base;
    const pathname = new URL(req.url, base).pathname;
    if (pathname === '/robots.txt') return send(res, 200, 'text/plain', `User-agent: *\nDisallow: /private\nSitemap: ${base}/sitemap.xml\n`);
    if (pathname === '/sitemap.xml') return send(res, 200, 'application/xml', `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${base}/sitemap-1.xml</loc></sitemap><sitemap><loc>${base}/sitemap-2.xml</loc></sitemap></sitemapindex>`);
    if (pathname === '/sitemap-1.xml') {
      const items = [];
      for (let i = 1; i <= 25; i += 1) items.push(`<url><loc>${base}/p/${i}</loc><lastmod>2026-12-30</lastmod></url>`);
      items.push(`<url><loc>${base}/p/1</loc></url>`); // duplicate
      items.push(`<url><loc>${base}/private/secret</loc></url>`); // disallowed
      items.push('<url><loc>https://example.org/other-host</loc></url>'); // cross host
      return send(res, 200, 'application/xml', `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items.join('')}</urlset>`);
    }
    if (pathname === '/sitemap-2.xml') {
      const items = [];
      for (let i = 26; i <= 53; i += 1) items.push(`<url><loc>${base}/p/${i}</loc></url>`);
      return send(res, 200, 'application/xml', `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items.join('')}</urlset>`);
    }
    if (pathname === '/') return send(res, 200, 'text/html; charset=utf-8', pageHtml(base, 0));
    const m = pathname.match(/^\/p\/(\d+)$/);
    if (m) return send(res, 200, 'text/html; charset=utf-8', pageHtml(base, Number(m[1])));
    return send(res, 404, 'text/plain', 'not found');
  });

  BASE = `http://127.0.0.1:${server.address().port}`;
  dashboard = await poll(() => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.getTitle() === 'IndexGuard Studio'), 10000, 'dashboard window');
  await poll(() => dashboard.webContents.executeJavaScript(`!!window.indexguardDesktop && document.getElementById('version') && document.getElementById('version').textContent !== 'loading…'`, true).catch(() => false), 10000, 'dashboard ready');

  await runTest(results, '全站发现：sitemapindex 递归 + 同域/robots 过滤 + maxUrls 截断', async () => {
    const full = await crawler.discoverFullSiteUrls(`${BASE}/`, { maxUrls: 5000 });
    assert(full.source === 'sitemap' && full.seedOnly === false, `source mismatch: ${JSON.stringify({ source: full.source, seedOnly: full.seedOnly })}`);
    assert(full.sitemapFilesRead === 3, `expected root + 2 child sitemaps read, got ${full.sitemapFilesRead}`);
    assert(full.sitemapUrlCount === 53, `expected 53 unique same-host entries, got ${full.sitemapUrlCount}`);
    assert(full.urls.length === 54, `start + 53 entries expected, got ${full.urls.length}`);
    assert(full.disallowedSkipped === 1, `disallowed skipped mismatch: ${full.disallowedSkipped}`);
    assert(full.urls.includes(`${BASE}/p/53`) && full.urls.includes(`${BASE}/p/25`) && full.urls[0] === `${BASE}/`, 'discovered URLs incomplete');
    assert(!full.urls.some((u) => u.includes('/private/') || u.includes('example.org')), `disallowed/cross-host leaked: ${full.urls.filter((u) => u.includes('/private/') || u.includes('example.org'))}`);
    const capped = await crawler.discoverFullSiteUrls(`${BASE}/`, { maxUrls: 10 });
    assert(capped.urls.length === 10 && capped.truncated === true, `maxUrls cap mismatch: len=${capped.urls.length} truncated=${capped.truncated}`);
  });

  await runTest(results, 'Pro 门禁：INDEXGUARD_ENFORCE_PRO=1 且未授权时拒绝全站扫描', async () => {
    process.env.INDEXGUARD_ENFORCE_PRO = '1';
    try {
      const res = await executeDashboard(`window.indexguardDesktop.fullScanStart({ startUrl:${JSON.stringify(`${BASE}/`)}, maxUrls: 5, pageType:'website' })`);
      assert(res && res.ok === false && String(res.error).includes('Pro 授权'), `expected Pro gate rejection: ${JSON.stringify(res)}`);
    } finally {
      delete process.env.INDEXGUARD_ENFORCE_PRO;
    }
  });

  let exportedDone = false;
  await runTest(results, '全站全量扫描：54 页超过 50 页上限，支持暂停/断点继续并生成汇总与明细', async () => {
    await executeDashboard(`(function(){
      document.querySelector('.mode-tab[data-mode="site"]').click();
      document.getElementById('siteUrl').value=${JSON.stringify(`${BASE}/`)};
      document.getElementById('fullMaxUrls').value='5000';
      document.getElementById('fullScanBtn').click();
      return true;
    })()`);
    await poll(() => executeDashboard(`document.getElementById('fullScanStatus').textContent.includes('全站扫描 1/54') || document.getElementById('fullScanStatus').textContent.includes('全站进度 1/54')`), 15000, 'full scan started first page');
    await executeDashboard(`document.getElementById('fullScanPauseBtn').click(); true`);
    await poll(() => executeDashboard(`(function(){ var b=document.getElementById('fullScanResumeBtn'); return b && b.style.display !== 'none' && !document.getElementById('fullScanBtn').disabled; })()`), 15000, 'full scan paused');
    const paused = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`);
    assert(paused && paused.ok && paused.job && paused.job.status === 'paused', `paused job status mismatch: ${JSON.stringify(paused)}`);
    assert(paused.job.completed >= 1 && paused.job.completed < 54, `paused progress unexpected: ${paused.job.completed}/${paused.job.totalPlanned}`);
    assert(paused.job.totalPlanned === 54, `full job should plan all 54 pages, got ${paused.job.totalPlanned}`);
    const pausedText = await executeDashboard(`document.getElementById('fullScanStatus').textContent`);
    assert(pausedText.includes('已暂停') && pausedText.includes('继续'), `paused UI text mismatch: ${pausedText}`);
    await executeDashboard(`document.getElementById('fullScanResumeBtn').click(); true`);
    await poll(() => executeDashboard(`(function(){ return document.getElementById('statPages').textContent === '54/54' && document.getElementById('fullScanBtn').disabled === false; })()`), 180000, 'full scan resumed and completed');
    const ui = await executeDashboard(`(function(){ return {
      batchStatus: document.getElementById('batchStatus').textContent,
      fullResult: document.getElementById('fullScanResult').textContent,
      failed: document.getElementById('statFailed').textContent,
      resultsVisible: document.getElementById('resultsWrap').classList.contains('show'),
      ruleAggHidden: document.getElementById('ruleAgg').hidden,
      discoveryHidden: document.getElementById('discoveryCard').hidden,
      retryDisabled: document.getElementById('retryFailedBtn').disabled,
      exportDisabled: document.getElementById('exportAllBtn').disabled,
      resumeVisible: document.getElementById('fullScanResumeBtn').style.display !== 'none'
    }; })()`);
    assert(ui.batchStatus.includes('全站全量扫描完成') && ui.failed === '0', `completion status mismatch: ${JSON.stringify(ui)}`);
    assert(ui.fullResult.includes('full-scan-results.jsonl') && ui.fullResult.includes('54'), `full result text mismatch: ${ui.fullResult}`);
    assert(ui.resultsVisible === false && ui.ruleAggHidden === false && ui.discoveryHidden === false, `full summary layout mismatch: ${JSON.stringify(ui)}`);
    assert(ui.retryDisabled === true && ui.exportDisabled === false && ui.resumeVisible === false, `full completion buttons mismatch: ${JSON.stringify(ui)}`);
    const detailFile = path.join(reportDir, 'full-scan-results.jsonl');
    assert(fs.existsSync(detailFile), 'full-scan-results.jsonl missing');
    const lines = fs.readFileSync(detailFile, 'utf8').trim().split(/\r?\n/);
    assert(lines.length === 54, `detail JSONL line count expected 54, got ${lines.length}`);
    const sample = JSON.parse(lines[0]);
    assert(sample.report && Array.isArray(sample.report.issues) && sample.url, 'detail JSONL record should contain full page report');
    const jobRes = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`);
    assert(jobRes.job && jobRes.job.status === 'done' && jobRes.job.completed === 54 && jobRes.job.ok === 54, `done job mismatch: ${JSON.stringify(jobRes.job)}`);
  });

  await runTest(results, '全站报告导出：汇总 JSON/HTML 含 fullScan 标记、54 页与 topIssues', async () => {
    await executeDashboard(`(function(){
      document.getElementById('exportFmtMd').checked=false;
      document.getElementById('exportFmtPdf').checked=false;
      document.getElementById('exportFmtHtml').checked=true;
      document.getElementById('exportFmtJson').checked=true;
      document.getElementById('exportAllBtn').click();
      return true;
    })()`);
    await poll(() => executeDashboard(`document.getElementById('exportFiles').textContent.includes('已导出')`), 30000, 'full report export');
    const filesText = await executeDashboard(`document.getElementById('exportFiles').textContent`);
    assert(filesText.includes('打开 HTML') && filesText.includes('打开 JSON'), `export buttons mismatch: ${filesText}`);
    const docs = fs.readdirSync(reportDir).filter((f) => /^indexguard-batch-.*\.json$/.test(f)).map((f) => ({ f, m: fs.statSync(path.join(reportDir, f)).mtimeMs })).sort((a, b) => b.m - a.m);
    assert(docs.length > 0, 'exported JSON missing');
    const report = JSON.parse(fs.readFileSync(path.join(reportDir, docs[0].f), 'utf8'));
    assert(report.fullScan === true && report.detailFile === 'full-scan-results.jsonl', `report meta mismatch: ${JSON.stringify({ fullScan: report.fullScan, detailFile: report.detailFile })}`);
    assert(report.summary && report.summary.total === 54 && report.summary.ok === 54 && report.summary.failed === 0, `report summary mismatch: ${JSON.stringify(report.summary)}`);
    assert(Array.isArray(report.pages) && report.pages.length === 54, `report pages length mismatch: ${report.pages && report.pages.length}`);
    assert(Array.isArray(report.topIssues) && report.topIssues.length > 0, 'report topIssues missing');
    assert(report.siteEvaluation && !report.siteEvaluation.error, `site evaluation missing/error: ${JSON.stringify(report.siteEvaluation)}`);
    const htmlDocs = fs.readdirSync(reportDir).filter((f) => /^indexguard-batch-.*\.html$/.test(f)).map((f) => ({ f, m: fs.statSync(path.join(reportDir, f)).mtimeMs })).sort((a, b) => b.m - a.m);
    assert(htmlDocs.length > 0, 'exported HTML missing');
    const html = fs.readFileSync(path.join(reportDir, htmlDocs[0].f), 'utf8');
    assert(html.includes('跨页高频问题') && html.includes(`${BASE}/p/53`), 'exported HTML missing recurring issues or full page list');
    const discarded = await executeDashboard(`window.indexguardDesktop.fullScanDiscard()`);
    assert(discarded && discarded.ok, `full scan discard failed: ${JSON.stringify(discarded)}`);
    const afterDiscard = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`);
    assert(afterDiscard && afterDiscard.ok && !afterDiscard.job, `job file should be cleared: ${JSON.stringify(afterDiscard)}`);
    exportedDone = true;
  });

  const failed = results.filter((r) => !r.ok);
  console.log('FULL_SCAN_ACCEPTANCE=' + JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, failures: failed.map((f) => ({ name: f.name, error: String(f.error).split('\n')[0] })) }));
  for (const cleanup of cleanups.reverse()) { try { await cleanup(); } catch (e) {} }
  try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch (e) {}
  await app.quit();
  process.exit(failed.length ? 1 : 0);
});
