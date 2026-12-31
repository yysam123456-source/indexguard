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
  let etagVersions = { '/etag/a': 'v1', '/etag/b': 'v1' };
  let flakyFail = true;
  let privateAuthed = false;
  const server = await startServer((req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    BASE = base;
    const pathname = new URL(req.url, base).pathname;
    if (pathname === '/login') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'sid=ok; Path=/; Max-Age=3600' });
      res.end('<!doctype html><html><head><title>Login</title></head><body><h1>Login OK</h1></body></html>');
      return;
    }
    if (pathname === '/private/page') {
      const cookie = String(req.headers.cookie || '');
      if (!cookie.includes('sid=ok')) return send(res, 403, 'text/html; charset=utf-8', '<!doctype html><html><head><title>Denied</title></head><body>login required</body></html>');
      privateAuthed = true;
      return send(res, 200, 'text/html; charset=utf-8', pageHtml(base, 777));
    }
    if (pathname === '/flaky') {
      if (flakyFail) { try { req.socket.destroy(); } catch (e) {} return; }
      return send(res, 200, 'text/html; charset=utf-8', pageHtml(base, 55));
    }
    if (pathname === '/etag/a' || pathname === '/etag/b') {
      const etag = `"${etagVersions[pathname] || 'v1'}"`;
      const html = `<!doctype html><html><head><title>Etag ${pathname}</title></head><body></body></html>`;
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', etag, 'content-length': Buffer.byteLength(html) });
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', etag });
      res.end(html);
      return;
    }
    if (pathname === '/robots.txt') return send(res, 200, 'text/plain', `User-agent: *\nDisallow: /private\nSitemap: ${base}/sitemap.xml\n`);
    if (pathname === '/sitemap.xml') return send(res, 200, 'application/xml', `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${base}/sitemap-1.xml</loc></sitemap><sitemap><loc>${base}/sitemap-2.xml</loc></sitemap></sitemapindex>`);
    if (pathname === '/sitemap-1.xml') {
      const items = [];
      const recent = new Date().toISOString();
      for (let i = 1; i <= 25; i += 1) items.push(`<url><loc>${base}/p/${i}</loc><lastmod>${recent}</lastmod></url>`);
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
    if (pathname === '/links/') return send(res, 200, 'text/html; charset=utf-8', `<!doctype html><html><head><title>Links Home</title><meta name="description" content="links"></head><body><a href="/links/a">A</a><a href="/links/b">B</a><a href="/links/tag/x">Tag</a><a href="/links/param?x=1">Param</a><a href="https://example.org/out">Out</a></body></html>`);
    if (pathname === '/forms/') return send(res, 200, 'text/html; charset=utf-8', `<!doctype html><html><head><title>Forms Home</title><meta name="description" content="forms"></head><body><a href="/forms/page">Page</a><form method="get" action="/forms/search"><input name="q"></form><form method="post" action="/forms/submit"><input name="x"></form></body></html>`);
    if (pathname === '/forms/page' || pathname === '/forms/search' || pathname === '/forms/submit') return send(res, 200, 'text/html; charset=utf-8', pageHtml(base, 88));
    if (pathname === '/links/a') return send(res, 200, 'text/html; charset=utf-8', `<!doctype html><html><head><title>Links A</title><meta name="description" content="links"></head><body><a href="/links/a/child">Child</a></body></html>`);
    if (pathname === '/links/b') return send(res, 200, 'text/html; charset=utf-8', `<!doctype html><html><head><title>Links B</title><meta name="description" content="links"></head><body><a href="/links/a">Dup</a><a href="/links/b?q=2">Query</a></body></html>`);
    if (pathname === '/links/tag/x' || pathname === '/links/a/child' || pathname === '/links/param') return send(res, 200, 'text/html; charset=utf-8', pageHtml(base, 99));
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

  await runTest(results, '站点发现：包含/排除路径通配、跳过参数与 lastmod 增量过滤', async () => {
    const filtered = await crawler.discoverFullSiteUrls(`${BASE}/`, { maxUrls: 500, includePatterns: '/p/2*', excludePatterns: '/p/26*, /p/27*' });
    assert(filtered.source === 'sitemap', `filtered source mismatch: ${filtered.source}`);
    assert(filtered.urls.length === 10, `include/exclude expected start + 9 entries, got ${filtered.urls.length}`);
    assert(filtered.filteredOut === 44, `filteredOut expected 44 (unique URLs), got ${filtered.filteredOut}`);
    assert(filtered.urls.includes(`${BASE}/p/2`) && filtered.urls.includes(`${BASE}/p/20`) && filtered.urls.includes(`${BASE}/p/29`), `included URLs missing: ${filtered.urls.join(',')}`);
    assert(!filtered.urls.includes(`${BASE}/p/1`) && !filtered.urls.includes(`${BASE}/p/26`) && !filtered.urls.includes(`${BASE}/p/27`), 'excluded URL leaked');
    const recent = await crawler.discoverFullSiteUrls(`${BASE}/`, { maxUrls: 500, lastmodDays: 7 });
    assert(recent.lastmodFilteredOut === 28, `lastmodFilteredOut expected 28, got ${recent.lastmodFilteredOut}`);
    assert(recent.sitemapUrlCount === 25 && recent.urls.length === 26, `lastmod recent expected 25 entries + start, got ${recent.sitemapUrlCount}/${recent.urls.length}`);
    const capped = await crawler.discoverFullSiteUrls(`${BASE}/`, { maxUrls: 10 });
    assert(capped.truncated === true, 'explicit truncated flag');
    const q = await crawler.discoverFullSiteUrls(`${BASE}/`, { maxUrls: 500, skipQuery: true });
    assert(q.urls.every((u) => !u.includes('?')), 'skipQuery should keep queryless sitemap URLs');
    const none = await crawler.discoverFullSiteUrls(`${BASE}/`, { maxUrls: 500, includePatterns: '/not-matched/*' });
    assert(none.urls.length === 0 && none.sitemapRawCount === 53 && none.filteredOut === 53, `filtered-all should yield 0 URLs without links fallback: ${JSON.stringify({ urls: none.urls.length, raw: none.sitemapRawCount, filteredOut: none.filteredOut })}`);
    const startedNone = await executeDashboard(`window.indexguardDesktop.fullScanStart({ startUrl:${JSON.stringify(`${BASE}/`)}, scanMode:'auto', maxUrls:50, filters:{includePatterns:'/not-matched/*'}, settleMs:10, pageType:'website' })`);
    assert(startedNone && startedNone.ok === false && String(startedNone.error).includes('筛选后没有可扫描的 URL'), `expected filter-all error, got ${JSON.stringify(startedNone)}`);
  });

  await runTest(results, '同站链接模式：无 sitemap 场景按深度扩展并应用排除/参数过滤', async () => {
    const started = await executeDashboard(`window.indexguardDesktop.fullScanStart({ startUrl:${JSON.stringify(`${BASE}/links/`)}, scanMode:'links', maxUrls:50, maxDepth:1, filters:{includePatterns:'/links/*', excludePatterns:'/links/tag/*', skipQuery:true}, settleMs:10, pageType:'website' })`);
    assert(started && started.ok, `links full scan start failed: ${JSON.stringify(started)}`);
    const done = await poll(async () => {
      const st = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`);
      return st && st.job && st.job.status === 'done' ? st.job : null;
    }, 60000, 'links mode completion');
    assert(done.source === 'links' && done.discovery && done.discovery.seedOnly === true, `links source mismatch: ${JSON.stringify({ source: done.source, seedOnly: done.discovery && done.discovery.seedOnly })}`);
    assert(done.maxDepth === 1, `maxDepth not persisted: ${done.maxDepth}`);
    assert(done.totalPlanned === 3 && done.completed === 3 && done.ok === 3, `links expected 3 pages (start+a+b), got planned=${done.totalPlanned} done=${done.completed}`);
    const detailFile = path.join(reportDir, 'full-scan-results.jsonl');
    const records = fs.readFileSync(detailFile, 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
    const urls = records.map((r) => r.url);
    assert(urls.length === 3, `links detail line count expected 3, got ${urls.length}`);
    assert(urls.some((u) => u.endsWith('/links/a')) && urls.some((u) => u.endsWith('/links/b')), `links URLs missing a/b: ${urls.join(',')}`);
    assert(!urls.some((u) => u.includes('/tag/') || u.includes('?') || u.includes('/child') || u.includes('example.org')), `links filter leaked: ${urls.join(',')}`);
    await executeDashboard(`window.indexguardDesktop.fullScanDiscard()`);
  });

  await runTest(results, '表单 / 交互入口：发现 GET 表单 action，不自动提交 POST 表单', async () => {
    const started = await executeDashboard(`window.indexguardDesktop.fullScanStart({ startUrl:${JSON.stringify(`${BASE}/forms/`)}, scanMode:'links', maxUrls:20, maxDepth:1, filters:{includePatterns:'/forms/*'}, settleMs:10, pageType:'website' })`);
    assert(started && started.ok, `forms link scan start failed: ${JSON.stringify(started)}`);
    const done = await poll(async () => { const st = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`); return st && st.job && st.job.status === 'done' ? st.job : null; }, 30000, 'forms link scan done');
    assert(done.totalPlanned === 3 && done.ok === 3, `forms link scan expected 3 pages (home+page+GET search), got ${JSON.stringify({ planned: done.totalPlanned, ok: done.ok })}`);
    const records = fs.readFileSync(path.join(reportDir, 'full-scan-results.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
    const urls = records.map((r) => r.url);
    assert(urls.some((u) => u.endsWith('/forms/search')), `GET form action not discovered: ${urls.join(',')}`);
    assert(!urls.some((u) => u.endsWith('/forms/submit')), `POST form must not be auto-submitted: ${urls.join(',')}`);
    await executeDashboard(`window.indexguardDesktop.fullScanDiscard()`);
  });

  await runTest(results, 'URL 清单模式：大批量清单跳过扩展，去重并应用排除规则', async () => {
    const listText = [`${BASE}/p/1`, `${BASE}/p/2`, `${BASE}/p/3`, `${BASE}/p/4`, `${BASE}/p/4`].join('\n');
    const started = await executeDashboard(`window.indexguardDesktop.fullScanStart({ scanMode:'list', urlList:${JSON.stringify(listText)}, maxUrls:100, filters:{excludePatterns:'/p/3'}, settleMs:10, pageType:'website' })`);
    assert(started && started.ok, `list full scan start failed: ${JSON.stringify(started)}`);
    const done = await poll(async () => {
      const st = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`);
      return st && st.job && st.job.status === 'done' ? st.job : null;
    }, 60000, 'list mode completion');
    assert(done.source === 'list' && done.completed === 3 && done.totalPlanned === 3, `list expected 3 pages after exclude/dedupe, got source=${done.source} completed=${done.completed} planned=${done.totalPlanned}`);
    const detailFile = path.join(reportDir, 'full-scan-results.jsonl');
    const records = fs.readFileSync(detailFile, 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert(records.length === 3 && !records.some((r) => r.url.endsWith('/p/3')), `list detail mismatch: ${records.map((r) => r.url).join(',')}`);
    await executeDashboard(`window.indexguardDesktop.fullScanDiscard()`);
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


  await runTest(results, '抓取边界：参数归一化（忽略跟踪参数并排序）与子域名范围判断', async () => {
    const norm = crawler.canonicalizeCrawlUrl(`${BASE}/p/1?utm_source=x&b=2&a=1&fbclid=zzz#frag`, { dedupeParams: true });
    assert(norm === `${BASE}/p/1?a=1&b=2`, `canonicalize mismatch: ${norm}`);
    const raw = crawler.canonicalizeCrawlUrl(`${BASE}/p/1?b=2&a=1`, { dedupeParams: false });
    assert(raw === `${BASE}/p/1?b=2&a=1`, `dedupeParams=false should keep original query: ${raw}`);
    assert(crawler.isHostAllowed('blog.example.com', 'www.example.com', true), 'subdomain should be allowed when enabled');
    assert(crawler.isHostAllowed('example.com', 'www.example.com', true), 'bare domain should be in scope');
    assert(!crawler.isHostAllowed('blog.example.com', 'www.example.com', false), 'subdomain blocked by default');
    assert(!crawler.isHostAllowed('evil.com', 'www.example.com', true), 'unrelated domain blocked');
    assert(!crawler.isHostAllowed('sub.127.0.0.1', '127.0.0.1', true), 'IP should not expand to subdomain');
    const dedupedList = await executeDashboard(`window.indexguardDesktop.fullScanStart({ scanMode:'list', urlList:${JSON.stringify(`${BASE}/p/1?utm_source=a\n${BASE}/p/1?utm_medium=b\n${BASE}/p/1?b=2&a=1\n${BASE}/p/1?a=1&b=2`)}, maxUrls:20, settleMs:10, pageType:'website' })`);
    assert(dedupedList && dedupedList.ok, `dedupe list start failed: ${JSON.stringify(dedupedList)}`);
    assert(dedupedList.totalPlanned === 2, `query canonicalization should dedupe to 2 URLs, got ${dedupedList.totalPlanned}`);
    await executeDashboard(`window.indexguardDesktop.fullScanDiscard()`);
  });

  await runTest(results, '登录态：打开登录窗口后扫描复用同一会话访问受保护页面', async () => {
    const opened = await executeDashboard(`window.indexguardDesktop.openLoginWindow(${JSON.stringify(`${BASE}/login`)})`);
    assert(opened && opened.ok, `open login window failed: ${JSON.stringify(opened)}`);
    const loginWin = await poll(() => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('/login')), 10000, 'login window opened');
    await sleep(250);
    try { loginWin.close(); } catch (e) {}
    const started = await executeDashboard(`window.indexguardDesktop.fullScanStart({ scanMode:'list', urlList:${JSON.stringify(`${BASE}/private/page`)}, maxUrls:5, settleMs:10, pageType:'website' })`);
    assert(started && started.ok, `private page scan start failed: ${JSON.stringify(started)}`);
    const done = await poll(async () => {
      const st = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`);
      return st && st.job && st.job.status === 'done' ? st.job : null;
    }, 30000, 'private page scan done');
    assert(done.ok === 1 && done.failed === 0, `private scan result mismatch: ${JSON.stringify(done)}`);
    assert(privateAuthed === true, 'protected page should receive login cookie from shared session');
    await executeDashboard(`window.indexguardDesktop.fullScanDiscard()`);
  });

  await runTest(results, '增量模式：仅扫内容变化页面（ETag）与仅扫上次有问题页面', async () => {
    const list = `${BASE}/etag/a\n${BASE}/etag/b`;
    const first = await executeDashboard(`window.indexguardDesktop.fullScanStart({ scanMode:'list', urlList:${JSON.stringify(list)}, maxUrls:10, settleMs:10, pageType:'website', filters:{changeMode:'changed'} })`);
    assert(first && first.ok && first.totalPlanned === 2, `first changed-mode scan should include both new URLs: ${JSON.stringify(first)}`);
    await poll(async () => { const st = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`); return st && st.job && st.job.status === 'done'; }, 30000, 'first changed scan done');
    const unchanged = await executeDashboard(`window.indexguardDesktop.fullScanStart({ scanMode:'list', urlList:${JSON.stringify(list)}, maxUrls:10, settleMs:10, pageType:'website', filters:{changeMode:'changed'} })`);
    assert(unchanged && unchanged.ok === false && String(unchanged.error).includes('没有发现内容变化的页面'), `unchanged incremental should stop early: ${JSON.stringify(unchanged)}`);
    etagVersions['/etag/a'] = 'v2';
    const changed = await executeDashboard(`window.indexguardDesktop.fullScanStart({ scanMode:'list', urlList:${JSON.stringify(list)}, maxUrls:10, settleMs:10, pageType:'website', filters:{changeMode:'changed'} })`);
    assert(changed && changed.ok && changed.totalPlanned === 1, `changed-only scan should plan 1 changed URL, got ${JSON.stringify(changed)}`);
    await poll(async () => { const st = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`); return st && st.job && st.job.status === 'done'; }, 30000, 'changed scan done');
    const records = fs.readFileSync(path.join(reportDir, 'full-scan-results.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert(records.length === 1 && records[0].url === `${BASE}/etag/a`, `changed scan should only scan /etag/a: ${records.map((r) => r.url).join(',')}`);
    const issuesStarted = await executeDashboard(`window.indexguardDesktop.fullScanStart({ scanMode:'list', urlList:${JSON.stringify(list)}, maxUrls:10, settleMs:10, pageType:'website', filters:{changeMode:'issues'} })`);
    assert(issuesStarted && issuesStarted.ok && issuesStarted.totalPlanned >= 1 && issuesStarted.totalPlanned <= 2, `issues incremental scan mismatch: ${JSON.stringify(issuesStarted)}`);
    await poll(async () => { const st = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`); return st && st.job && st.job.status === 'done'; }, 30000, 'issues scan done');
    const issueRecords = fs.readFileSync(path.join(reportDir, 'full-scan-results.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert(issueRecords.length >= 1 && issueRecords.every((r) => r.report && Array.isArray(r.report.issues) && r.report.issues.length > 0), 'issues mode should only include pages with issues');
    const discovery = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`);
    assert(discovery.job && discovery.job.discovery && discovery.job.discovery.changeMode === 'issues', `issues changeMode not persisted: ${JSON.stringify(discovery.job && discovery.job.discovery)}`);
    await executeDashboard(`window.indexguardDesktop.fullScanDiscard()`);
  });

  await runTest(results, '全站失败重试：只重扫失败 URL 并合并进原结果与明细', async () => {
    flakyFail = true;
    const urls = `${BASE}/flaky\n${BASE}/p/1`;
    const started = await executeDashboard(`window.indexguardDesktop.fullScanStart({ scanMode:'list', urlList:${JSON.stringify(urls)}, maxUrls:10, settleMs:10, pageType:'website' })`);
    assert(started && started.ok, `flaky list start failed: ${JSON.stringify(started)}`);
    const done1 = await poll(async () => { const st = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`); return st && st.job && st.job.status === 'done' ? st.job : null; }, 30000, 'flaky first scan done');
    assert(done1.totalPlanned === 2 && done1.ok === 1 && done1.failed === 1, `expected 1 ok / 1 failed, got ${JSON.stringify(done1)}`);
    flakyFail = false;
    const retried = await executeDashboard(`window.indexguardDesktop.retryFailed()`);
    assert(retried && retried.ok && retried.fullScan === true, `full retry failed: ${JSON.stringify(retried)}`);
    assert(retried.summary && retried.summary.ok === 2 && retried.summary.total === 2 && retried.summary.failed === 0, `retry summary mismatch: ${JSON.stringify(retried.summary)}`);
    const afterJob = await executeDashboard(`window.indexguardDesktop.fullScanStatus()`);
    assert(afterJob.job && afterJob.job.status === 'done' && afterJob.job.ok === 2 && afterJob.job.failed === 0 && afterJob.job.completed === 2, `job after retry mismatch: ${JSON.stringify(afterJob.job)}`);
    const records = fs.readFileSync(path.join(reportDir, 'full-scan-results.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert(records.length === 2 && records.every((r) => r.ok), `detail JSONL after retry should have 2 ok records, got ${records.length}`);
    assert(records.some((r) => r.url === `${BASE}/flaky` && r.ok), 'flaky URL should be merged as ok');
    const noRetry = await executeDashboard(`window.indexguardDesktop.retryFailed()`);
    assert(noRetry && noRetry.ok === false, `second retry with no failures should return not ok: ${JSON.stringify(noRetry)}`);
    await executeDashboard(`window.indexguardDesktop.fullScanDiscard()`);
  });

  await runTest(results, '全站定时巡检：创建全站定时任务、编辑配置并立即执行', async () => {
    const list = `${BASE}/p/1\n${BASE}/p/2`;
    const created = await executeDashboard(`window.indexguardDesktop.scheduleAdd({ kind:'full', scanMode:'list', urlList:${JSON.stringify(list)}, startUrl:${JSON.stringify(`${BASE}/p/1`)}, maxUrls:50, maxDepth:3, settleMs:10, intervalMinutes:30, pageType:'website', filters:{changeMode:'off', dedupeParams:true, includeSubdomains:false, skipQuery:false} })`);
    assert(created && created.ok && created.task && created.task.kind === 'full', `full schedule create failed: ${JSON.stringify(created)}`);
    assert(created.task.maxUrls === 50 && created.task.scanMode === 'list' && created.task.filters.dedupeParams === true, `full schedule fields mismatch: ${JSON.stringify(created.task)}`);
    const updated = await executeDashboard(`window.indexguardDesktop.scheduleUpdate({ id:${JSON.stringify(created.task.id)}, maxUrls:12, filters:{changeMode:'issues'} })`);
    assert(updated && updated.ok, `full schedule update failed: ${JSON.stringify(updated)}`);
    const updatedTask = updated.tasks.find((t) => t.id === created.task.id);
    assert(updatedTask.maxUrls === 12 && updatedTask.filters.changeMode === 'issues' && updatedTask.filters.dedupeParams === true, `full schedule updated fields mismatch: ${JSON.stringify(updatedTask)}`);
    const restored = await executeDashboard(`window.indexguardDesktop.scheduleUpdate({ id:${JSON.stringify(created.task.id)}, filters:{changeMode:'off'} })`);
    assert(restored && restored.ok, 'restore full schedule filter failed');
    const ran = await executeDashboard(`window.indexguardDesktop.scheduleRunNow(${JSON.stringify(created.task.id)})`);
    assert(ran && ran.ok && ran.reportBase, `full schedule run failed: ${JSON.stringify(ran)}`);
    assert(ran.summary && ran.summary.ok === 2 && ran.summary.total === 2, `full schedule run summary mismatch: ${JSON.stringify(ran.summary)}`);
    const listRes = await executeDashboard(`window.indexguardDesktop.scheduleList()`);
    const task = listRes.find((t) => t.id === created.task.id);
    assert(task && task.lastStatus === 'ok' && task.lastReportBase === ran.reportBase && task.runHistory.length === 1, `full schedule task state mismatch: ${JSON.stringify(task)}`);
    assert(fs.existsSync(path.join(reportDir, `${ran.reportBase}.json`)) && fs.existsSync(path.join(reportDir, `${ran.reportBase}.html`)), 'scheduled full report files missing');
    await executeDashboard(`window.indexguardDesktop.scheduleRemove(${JSON.stringify(created.task.id)})`);
    await executeDashboard(`window.indexguardDesktop.fullScanDiscard()`);
  });

  const failed = results.filter((r) => !r.ok);
  console.log('FULL_SCAN_ACCEPTANCE=' + JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, failures: failed.map((f) => ({ name: f.name, error: String(f.error).split('\n')[0] })) }));
  for (const cleanup of cleanups.reverse()) { try { await cleanup(); } catch (e) {} }
  try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch (e) {}
  await app.quit();
  process.exit(failed.length ? 1 : 0);
});
