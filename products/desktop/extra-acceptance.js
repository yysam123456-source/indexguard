'use strict';

/**
 * IndexGuard Studio M3 增量全量验收（第二轮缺口修复）
 * - 核心 api.scan overrides 与恢复
 * - robots Disallow 过滤、SPA 渲染链接回退
 * - 多快照历史与趋势
 * - 品牌模板与报告清理
 * - 调度 partial 状态与页面阈值透传
 * - 批量重试、取消
 * - IPC 页面级阈值透传
 * - UI 页面阈值、品牌、授权、任务编辑/启停
 */

const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const reportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-extra-'));
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-extra-userdata-'));
app.setPath('userData', userDataDir);
process.env.INDEXGUARD_SMOKE = '1';
process.env.INDEXGUARD_REPORT_DIR = reportDir;
process.env.INDEXGUARD_SCHEDULE_TICK_MS = '600000';
process.env.INDEXGUARD_SCHEDULE_FIRST_TICK_MS = '600000';
app.disableHardwareAcceleration();

const batch = require('./lib/batch');
const crawler = require('./lib/site-crawler');
const scheduler = require('./lib/scheduler');
require('./main.js');
app.on('window-all-closed', () => {});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanups = [];
let dashboard = null;

function assert(cond, msg) { if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`); }
function issueIds(result) { return ((result && result.issues) || []).map((i) => i.ruleId); }
function wordy(seed, n = 80) { return Array.from({ length: n }, (_, i) => `${seed}${i % 9}`).join(' '); }
function pageHtml({ title = 'Thin Test Page', desc = 'A page used by acceptance tests.', canonical = '', h1 = 'Thin', body = '' } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${title ? `<title>${title}</title>` : ''}${desc ? `<meta name="description" content="${desc}">` : ''}${canonical ? `<link rel="canonical" href="${canonical}">` : ''}</head><body><h1>${h1}</h1>${body}</body></html>`;
}
function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      cleanups.push(() => new Promise((r) => server.close(() => r())));
      resolve(server);
    });
  });
}
function send(res, status, type, body) { res.writeHead(status, { 'content-type': type }); res.end(body); }
async function poll(fn, timeoutMs, label) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeoutMs) {
    try { const value = await fn(); if (value) return value; } catch (e) { lastError = e; }
    await sleep(100);
  }
  throw new Error(`POLL TIMEOUT: ${label}${lastError ? ` (${lastError.message || lastError})` : ''}`);
}
async function executeDashboard(js) { return dashboard.webContents.executeJavaScript(js, true); }
async function runTest(results, name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log(`PASS ${name}`); }
  catch (error) { results.push({ name, ok: false, error: String(error && error.stack || error) }); console.error(`FAIL ${name}: ${error && error.message || error}`); }
}
async function makeCoreWindow(url) {
  const win = new BrowserWindow({ show: false, width: 1000, height: 800, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  await win.loadURL(url);
  await win.webContents.executeJavaScript(fs.readFileSync(path.join(ROOT, 'indexguard-lite.user.js'), 'utf8'), true);
  return win;
}

app.whenReady().then(async () => {
  const results = [];
  cleanups.push(() => { try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {} });

  // Thin page server (80 English words => triggers R-SEO-013 by default)
  const serverThin = await startServer((req, res) => {
    const base = `http://127.0.0.1:${serverThin.address().port}`;
    const pathname = new URL(req.url, base).pathname;
    if (pathname === '/thin') return send(res, 200, 'text/html; charset=utf-8', pageHtml({ canonical: `${base}/thin`, body: `<p>${wordy('thin')}</p>` }));
    return send(res, 404, 'text/plain', 'not found');
  });
  const baseThin = `http://127.0.0.1:${serverThin.address().port}`;

  // robots + sitemap filter server
  const serverRobots = await startServer((req, res) => {
    const base = `http://127.0.0.1:${serverRobots.address().port}`;
    const pathname = new URL(req.url, base).pathname;
    if (pathname === '/robots.txt') return send(res, 200, 'text/plain', `User-agent: *\nDisallow: /private\nAllow: /private/public\nDisallow: /*.pdf$\nSitemap: ${base}/sitemap.xml\n`);
    if (pathname === '/sitemap.xml') return send(res, 200, 'application/xml', `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${base}/</loc></url><url><loc>${base}/ok</loc></url><url><loc>${base}/private/secret</loc></url><url><loc>${base}/private/public/open</loc></url><url><loc>${base}/file.pdf</loc></url></urlset>`);
    return send(res, 200, 'text/html; charset=utf-8', pageHtml({ canonical: `${base}${pathname}`, body: `<p>${wordy('r')}</p>` }));
  });
  const baseRobots = `http://127.0.0.1:${serverRobots.address().port}`;

  // SPA rendered-links fallback server
  const serverSpa = await startServer((req, res) => {
    const base = `http://127.0.0.1:${serverSpa.address().port}`;
    const pathname = new URL(req.url, base).pathname;
    if (pathname === '/robots.txt' || pathname === '/sitemap.xml') return send(res, 404, 'text/plain', 'missing');
    if (pathname === '/') return send(res, 200, 'text/html; charset=utf-8', `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>SPA Home</title></head><body><div id="root"></div><script>setTimeout(function(){var a=document.createElement('a');a.setAttribute('href','/spa-next');a.textContent='next';document.body.appendChild(a);},80);</script></body></html>`);
    if (pathname === '/spa-next') return send(res, 200, 'text/html; charset=utf-8', pageHtml({ title: 'SPA Next', canonical: `${base}/spa-next`, body: `<p>${wordy('spa')}</p>` }));
    return send(res, 404, 'text/plain', 'not found');
  });
  const baseSpa = `http://127.0.0.1:${serverSpa.address().port}`;

  // Flaky server: first /flaky request drops connection, second succeeds
  let flakyHits = 0;
  const serverFlaky = await startServer((req, res) => {
    const base = `http://127.0.0.1:${serverFlaky.address().port}`;
    const pathname = new URL(req.url, base).pathname;
    if (pathname !== '/flaky') return send(res, 404, 'text/plain', 'not found');
    flakyHits += 1;
    if (flakyHits === 1) { res.destroy(); return; }
    send(res, 200, 'text/html; charset=utf-8', pageHtml({ title: 'Flaky Recovered', desc: 'Recovered after retry.', canonical: `${base}/flaky`, body: `<p>${wordy('flaky', 190)}</p>` }));
  });
  const baseFlaky = `http://127.0.0.1:${serverFlaky.address().port}`;

  // Dynamic server for history snapshots
  let dynHits = 0;
  const serverHist = await startServer((req, res) => {
    const base = `http://127.0.0.1:${serverHist.address().port}`;
    const pathname = new URL(req.url, base).pathname;
    if (pathname !== '/dyn') return send(res, 404, 'text/plain', 'not found');
    dynHits += 1;
    if (dynHits === 1) return send(res, 200, 'text/html; charset=utf-8', pageHtml({ title: '', desc: '', canonical: '', h1: 'Dyn', body: `<p>${wordy('dyn', 80)}</p>` }));
    return send(res, 200, 'text/html; charset=utf-8', pageHtml({ title: 'Dynamic Complete Page', desc: 'Now complete.', canonical: `${base}/dyn`, body: `<p>${wordy('dyn', 190)}</p>` }));
  });
  const baseHist = `http://127.0.0.1:${serverHist.address().port}`;

  // Slow server for cancellation (each response waits 1.2s)
  const slowHits = { n: 0 };
  const serverSlow = await startServer((req, res) => {
    const base = `http://127.0.0.1:${serverSlow.address().port}`;
    const pathname = new URL(req.url, base).pathname;
    slowHits.n += 1;
    setTimeout(() => send(res, 200, 'text/html; charset=utf-8', pageHtml({ title: `Slow ${pathname}`, desc: 'slow page.', canonical: `${base}${pathname}`, body: `<p>${wordy('slow', 190)}</p>` })), 1200);
  });
  const baseSlow = `http://127.0.0.1:${serverSlow.address().port}`;

  dashboard = await poll(() => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.getTitle() === 'IndexGuard Studio'), 10000, 'dashboard window');
  await poll(() => dashboard.webContents.executeJavaScript(`!!window.indexguardDesktop && document.getElementById('version') && document.getElementById('version').textContent !== 'loading…'`, true).catch(() => false), 10000, 'dashboard ready');

  await runTest(results, '增量-核心扫描：overrides 生效且在扫描后恢复', async () => {
    const win = await makeCoreWindow(`${baseThin}/thin`);
    try {
      const def = await win.webContents.executeJavaScript(`window.__INDEXGUARD_LITE__.scan({ pageType: 'website' })`, true);
      assert(def.ok && issueIds(def.report).includes('R-SEO-013'), `default scan should trigger R-SEO-013: ${issueIds(def.report)}`);
      const relaxed = await win.webContents.executeJavaScript(`window.__INDEXGUARD_LITE__.scan({ pageType: 'website', overrides: { 'seo.thinWordsLatin': 50 } })`, true);
      assert(relaxed.ok && !issueIds(relaxed.report).includes('R-SEO-013'), `override should clear R-SEO-013: ${issueIds(relaxed.report)}`);
      const restored = await win.webContents.executeJavaScript(`window.__INDEXGUARD_LITE__.scan({ pageType: 'website' })`, true);
      assert(restored.ok && issueIds(restored.report).includes('R-SEO-013'), `overrides must be restored after scan: ${issueIds(restored.report)}`);
    } finally { if (!win.isDestroyed()) win.destroy(); }
  });

  await runTest(results, '增量-爬虫：robots Disallow/Allow/通配与 sitemap 过滤', async () => {
    const parsed = crawler.parseRobots(`User-agent: *\nDisallow: /private\nAllow: /private/public\nDisallow: /*.pdf$\nSitemap: ${baseRobots}/sitemap.xml\n`);
    assert(parsed.disallow.length === 2 && parsed.allow.length === 1 && parsed.sitemaps.length === 1, `parseRobots mismatch ${JSON.stringify(parsed)}`);
    assert(crawler.isDisallowed(`${baseRobots}/private/secret`, parsed) === true, 'private should be disallowed');
    assert(crawler.isDisallowed(`${baseRobots}/private/public/open`, parsed) === false, 'allow override should be allowed');
    assert(crawler.isDisallowed(`${baseRobots}/file.pdf`, parsed) === true, 'wildcard suffix should be disallowed');
    assert(crawler.isDisallowed(`${baseRobots}/ok`, parsed) === false, '/ok should be allowed');
    const d = await crawler.discoverSiteUrls(`${baseRobots}/`, 10);
    assert(d.source === 'sitemap' && d.disallowedSkipped === 2, `discovery filter mismatch source=${d.source} skipped=${d.disallowedSkipped}`);
    assert(d.urls.includes(`${baseRobots}/ok`) && d.urls.includes(`${baseRobots}/private/public/open`), `allowed URLs missing: ${d.urls}`);
    assert(!d.urls.some((u) => u.includes('/private/secret') || u.endsWith('.pdf')), `disallowed URLs leaked: ${d.urls}`);
  });

  await runTest(results, '增量-爬虫：SPA 无静态链接时用渲染回退发现链接', async () => {
    const d = await crawler.discoverSiteUrls(`${baseSpa}/`, 5);
    assert(d.source === 'links', `source ${d.source}`);
    assert(d.urls.includes(`${baseSpa}/`) && d.urls.includes(`${baseSpa}/spa-next`), `rendered link not discovered: ${d.urls}`);
    assert((d.notes || []).includes('rendered fallback used'), `rendered note missing: ${JSON.stringify(d.notes)}`);
  });

  await runTest(results, '增量-历史：多快照存储、snapshotCount 与趋势', async () => {
    const histDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-extra-hist-'));
    cleanups.push(() => { try { fs.rmSync(histDir, { recursive: true, force: true }); } catch (e) {} });
    const first = await batch.runBatchScan([`${baseHist}/dyn`], { settleMs: 20, loadTimeoutMs: 15000, scanTimeoutMs: 15000 });
    batch.enrichWithHistory(first, histDir);
    assert(first[0].ok && first[0].delta === null, 'first run should have null delta');
    const second = await batch.runBatchScan([`${baseHist}/dyn`], { settleMs: 20, loadTimeoutMs: 15000, scanTimeoutMs: 15000 });
    batch.enrichWithHistory(second, histDir);
    const d = second[0].delta;
    assert(d && d.snapshotCount === 2 && Array.isArray(d.trend) && d.trend.length === 2 && d.trend[0] === first[0].report.score, `delta snapshots/trend mismatch: ${JSON.stringify(d)}`);
    const hist = JSON.parse(fs.readFileSync(path.join(histDir, 'history.json'), 'utf8'));
    const entry = hist[`${baseHist}/dyn`];
    assert(entry && Array.isArray(entry.snapshots) && entry.snapshots.length === 2, `history snapshots mismatch: ${JSON.stringify(entry && entry.snapshots)}`);
    assert(entry.snapshots[0].score === first[0].report.score && entry.snapshots[1].score === second[0].report.score, 'snapshot scores mismatch');
  });

  await runTest(results, '增量-报告：品牌模板 HTML/MD/JSON 与清理旧报告', async () => {
    const brand = { brandName: 'Acme SEO', reportTitle: '客户月报', logoUrl: 'https://example.com/logo.png', color: '#123456', footer: '内部使用，请勿外传' };
    const report = {
      schema: 'indexguard.batch-report/v1', generatedAt: '2026-12-31T01:02:03.000Z', startUrl: null, source: 'urls',
      summary: { total: 0, ok: 0, failed: 0, avgScore: 0, grades: { A: 0, B: 0, C: 0, D: 0 }, totalIssues: 0, fixed: 0, added: 0 },
      siteEvaluation: null, pages: [],
    };
    const brandDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-extra-brand-'));
    cleanups.push(() => { try { fs.rmSync(brandDir, { recursive: true, force: true }); } catch (e) {} });
    const out = await batch.exportBatchReport(report, brandDir, ['html', 'md', 'json'], brand);
    const html = fs.readFileSync(out.files.html, 'utf8');
    assert(html.includes('Acme SEO') && html.includes('客户月报') && html.includes('https://example.com/logo.png') && html.includes('--brand:#123456') && html.includes('内部使用，请勿外传'), 'branded HTML content missing');
    const md = fs.readFileSync(out.files.md, 'utf8');
    assert(md.includes('# Acme SEO · 客户月报') && md.includes('内部使用，请勿外传'), 'branded Markdown content missing');
    const json = JSON.parse(fs.readFileSync(out.files.json, 'utf8'));
    assert(json.branding && json.branding.brandName === 'Acme SEO' && json.branding.color === '#123456', `branding JSON mismatch: ${JSON.stringify(json.branding)}`);
    const bad = batch.normalizeBranding({ logoUrl: 'javascript:alert(1)', color: 'red' });
    assert(bad.logoUrl === '' && bad.color === '#0f172a', `unsafe branding should fallback: ${JSON.stringify(bad)}`);
    const pruneDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-extra-prune-'));
    cleanups.push(() => { try { fs.rmSync(pruneDir, { recursive: true, force: true }); } catch (e) {} });
    for (const name of ['indexguard-batch-old.html', 'indexguard-batch-old.json', 'indexguard-batch-new.html', 'keep.txt']) fs.writeFileSync(path.join(pruneDir, name), 'x', 'utf8');
    const oldTime = new Date(Date.now() - 60000);
    fs.utimesSync(path.join(pruneDir, 'indexguard-batch-old.html'), oldTime, oldTime);
    fs.utimesSync(path.join(pruneDir, 'indexguard-batch-old.json'), oldTime, oldTime);
    const pruned = batch.pruneReports(pruneDir, 1);
    assert(pruned.kept === 1 && pruned.deleted === 2, `prune result mismatch: ${JSON.stringify(pruned)}`);
    assert(fs.existsSync(path.join(pruneDir, 'indexguard-batch-new.html')) && fs.existsSync(path.join(pruneDir, 'keep.txt')), 'newest report or unrelated file should remain');
    assert(!fs.existsSync(path.join(pruneDir, 'indexguard-batch-old.html')) && !fs.existsSync(path.join(pruneDir, 'indexguard-batch-old.json')), 'old report files should be deleted');
  });

  await runTest(results, '增量-调度：pageThresholdOverrides 保留与 partial/error 状态', async () => {
    const task = scheduler.normalizeTask({ kind: 'batch', urls: 'https://example.test/a', intervalMinutes: 15, pageThresholdOverrides: { 'seo.thinWordsLatin': 50, 'seo.h1Expected': 1 } });
    assert(task.pageThresholdOverrides['seo.thinWordsLatin'] === 50 && task.pageThresholdOverrides['seo.h1Expected'] === 1, `pageThresholdOverrides lost: ${JSON.stringify(task.pageThresholdOverrides)}`);
    const partial = scheduler.markRun(task, { ok: true, status: 'partial', error: '1/3 页面失败', reportBase: 'base-x' }, 1000);
    assert(partial.lastStatus === 'partial' && partial.lastError.includes('1/3') && partial.lastReportBase === 'base-x', `partial markRun mismatch: ${JSON.stringify(partial)}`);
    const err = scheduler.markRun(partial, { ok: false, error: 'boom' }, 2000);
    assert(err.lastStatus === 'error' && err.lastError === 'boom' && err.lastReportBase === 'base-x', `error markRun mismatch: ${JSON.stringify(err)}`);
    const ok = scheduler.markRun(err, { ok: true, status: 'ok', reportBase: 'base-y' }, 3000);
    assert(ok.lastStatus === 'ok' && ok.lastError === '' && ok.lastReportBase === 'base-y', 'ok markRun mismatch');
  });

  await runTest(results, '增量-批量：失败自动重试、进度 retry 与取消中断', async () => {
    const progress = [];
    const retried = await batch.runBatchScan([`${baseFlaky}/flaky`], { retries: 1, settleMs: 20, loadTimeoutMs: 6000, scanTimeoutMs: 15000, onProgress: (p) => progress.push(p) });
    assert(retried.length === 1 && retried[0].ok === true && retried[0].attempts === 2, `retry result mismatch hits=${flakyHits} ${JSON.stringify({ ok: retried[0].ok, attempts: retried[0].attempts, error: retried[0].error })}`);
    assert(progress.some((p) => p.phase === 'retry' && p.attempt === 2), `retry progress missing: ${JSON.stringify(progress.map((p) => p.phase))}`);
    slowHits.n = 0;
    const started = executeDashboard(`(function(){
      window.__cancelPromise = window.indexguardDesktop.runBatch({ urls: ${JSON.stringify(`${baseSlow}/slow1\n${baseSlow}/slow2\n${baseSlow}/slow3`)}, pageType: 'website', retries: 0 });
      return true;
    })()`);
    await started;
    await poll(() => slowHits.n > 0, 5000, 'slow server first request');
    await executeDashboard(`window.indexguardDesktop.cancelBatch()`);
    const cancelResult = await Promise.race([
      dashboard.webContents.executeJavaScript(`(async () => { const r = await window.__cancelPromise; return { ok: r && r.ok, cancelled: r && r.cancelled, total: r && r.report && r.report.summary && r.report.summary.total, error: r && r.error }; })()`, true),
      sleep(20000).then(() => { throw new Error('cancel promise timeout'); }),
    ]);
    assert(cancelResult.ok === true && cancelResult.cancelled === true, `cancel result mismatch: ${JSON.stringify(cancelResult)}`);
    assert(cancelResult.total === 1, `cancelled batch should stop after in-flight page (expected 1, got ${cancelResult.total})`);
  });

  await runTest(results, '增量-IPC：页面级阈值经主进程透传到批量扫描', async () => {
    const relaxed = await executeDashboard(`window.indexguardDesktop.runBatch({ urls: ${JSON.stringify(`${baseThin}/thin`)}, pageType: 'website', pageThresholdOverrides: { 'seo.thinWordsLatin': 50 } })`);
    assert(relaxed && relaxed.ok && relaxed.report && relaxed.report.pages.length === 1 && relaxed.report.pages[0].ok, `IPC relaxed batch failed: ${JSON.stringify(relaxed && relaxed.error)}`);
    assert(!issueIds(relaxed.report.pages[0]).includes('R-SEO-013'), `page override should clear R-SEO-013: ${issueIds(relaxed.report.pages[0])}`);
    const def = await executeDashboard(`window.indexguardDesktop.runBatch({ urls: ${JSON.stringify(`${baseThin}/thin`)}, pageType: 'website' })`);
    assert(def && def.ok && def.report.pages[0].ok, `IPC default batch failed: ${JSON.stringify(def && def.error)}`);
    assert(issueIds(def.report.pages[0]).includes('R-SEO-013'), `default batch should trigger R-SEO-013: ${issueIds(def.report.pages[0])}`);
  });

  await runTest(results, '增量-定时任务：部分失败标 partial、全部失败标 error 并落盘', async () => {
    const tmp = await startServer((req, res) => send(res, 200, 'text/plain', 'x'));
    const deadPort = tmp.address().port;
    await new Promise((r) => tmp.close(() => r()));
    const partialTask = await executeDashboard(`window.indexguardDesktop.scheduleAdd({ kind:'batch', urls:${JSON.stringify(`${baseThin}/thin\nhttp://127.0.0.1:${deadPort}/dead`)}, intervalMinutes:30, pageType:'website' })`);
    assert(partialTask && partialTask.ok, `partial schedule add failed: ${JSON.stringify(partialTask)}`);
    const partialRun = await executeDashboard(`window.indexguardDesktop.scheduleRunNow(${JSON.stringify(partialTask.task.id)})`);
    assert(partialRun && partialRun.ok === true && partialRun.partial === true, `partial run expected ok+partial: ${JSON.stringify(partialRun)}`);
    assert(partialRun.summary && partialRun.summary.total === 2 && partialRun.summary.ok === 1 && partialRun.summary.failed === 1, `partial summary mismatch: ${JSON.stringify(partialRun.summary)}`);
    const afterPartial = await executeDashboard(`window.indexguardDesktop.scheduleList()`);
    const pt = afterPartial.find((t) => t.id === partialTask.task.id);
    assert(pt && pt.lastStatus === 'partial' && /1\/2/.test(pt.lastError) && !!pt.lastReportBase, `partial task state mismatch: ${JSON.stringify(pt)}`);

    const errorTask = await executeDashboard(`window.indexguardDesktop.scheduleAdd({ kind:'batch', urls:${JSON.stringify(`http://127.0.0.1:${deadPort}/dead`)}, intervalMinutes:30, pageType:'website' })`);
    assert(errorTask && errorTask.ok, `error schedule add failed: ${JSON.stringify(errorTask)}`);
    const errorRun = await executeDashboard(`window.indexguardDesktop.scheduleRunNow(${JSON.stringify(errorTask.task.id)})`);
    assert(errorRun && errorRun.ok === false && String(errorRun.error).includes('全部页面扫描失败'), `error run mismatch: ${JSON.stringify(errorRun)}`);
    const afterError = await executeDashboard(`window.indexguardDesktop.scheduleList()`);
    const et = afterError.find((t) => t.id === errorTask.task.id);
    assert(et && et.lastStatus === 'error' && String(et.lastError).includes('全部页面扫描失败'), `error task state mismatch: ${JSON.stringify(et)}`);
    for (const id of [partialTask.task.id, errorTask.task.id]) await executeDashboard(`window.indexguardDesktop.scheduleRemove(${JSON.stringify(id)})`);
  });

  await runTest(results, '增量-授权：默认免费、未启用门禁与非法授权码格式校验', async () => {
    const lic = await executeDashboard(`window.indexguardDesktop.licenseGet()`);
    assert(lic && lic.plan === 'free' && lic.pro === false && lic.enforcement === false && lic.planName === 'Community', `default license mismatch: ${JSON.stringify(lic)}`);
    const bad = await executeDashboard(`window.indexguardDesktop.licenseActivate('NOT-A-KEY')`);
    assert(bad && bad.ok === false && String(bad.error).includes('格式'), `invalid key format should be rejected: ${JSON.stringify(bad)}`);
    const bad2 = await executeDashboard(`window.indexguardDesktop.licenseActivate('IG1-1234-ABCD')`);
    assert(bad2 && bad2.ok === false && String(bad2.error).includes('格式'), `short key should be rejected: ${JSON.stringify(bad2)}`);
  });

  await runTest(results, '增量-UI：页面阈值/品牌/授权面板与任务编辑启停', async () => {
    const count = await poll(() => executeDashboard(`document.querySelectorAll('[data-page-threshold]').length`).then((n) => n >= 40 ? n : null), 8000, 'page threshold schema render');
    assert(count >= 40 && count <= 60, `page threshold field count unexpected: ${count}`);
    const uiInit = await executeDashboard(`(function(){ return { cancelExists: !!document.getElementById('cancelBatchBtn'), cancelDisabled: document.getElementById('cancelBatchBtn').disabled, licenseText: document.getElementById('licenseStatus').textContent, thinKind: (document.querySelector('[data-page-threshold="seo.thinWordsLatin"]') || {}).getAttribute ? document.querySelector('[data-page-threshold="seo.thinWordsLatin"]').getAttribute('data-page-kind') : '' }; })()`);
    assert(uiInit.cancelExists && uiInit.cancelDisabled === true, `cancel button init mismatch: ${JSON.stringify(uiInit)}`);
    assert(uiInit.licenseText.includes('Community'), `license panel text ${uiInit.licenseText}`);
    assert(uiInit.thinKind === 'number', `thin threshold control kind ${uiInit.thinKind}`);

    await executeDashboard(`(function(){
      document.getElementById('brandName').value='Acme SEO';
      document.getElementById('brandTitle').value='客户月报';
      document.getElementById('brandLogo').value='https://example.com/logo.png';
      document.getElementById('brandColor').value='#123456';
      document.getElementById('brandFooter').value='内部使用';
      document.getElementById('saveBrandingBtn').click();
      return true;
    })()`);
    await poll(() => executeDashboard(`document.getElementById('brandingStatus').textContent`).then((t) => t.includes('已保存品牌') ? t : null), 5000, 'branding save');
    const savedBrand = await executeDashboard(`window.indexguardDesktop.brandingGet()`);
    assert(savedBrand.brandName === 'Acme SEO' && savedBrand.reportTitle === '客户月报' && savedBrand.color === '#123456', `saved branding mismatch: ${JSON.stringify(savedBrand)}`);

    await executeDashboard(`(function(){ document.getElementById('licenseKey').value='NOT-A-KEY'; document.getElementById('activateLicenseBtn').click(); return true; })()`);
    const licErr = await poll(() => executeDashboard(`document.getElementById('licenseStatus').textContent`).then((t) => t.includes('激活失败') ? t : null), 5000, 'license invalid ui');
    assert(licErr.includes('格式'), `license UI error should mention format: ${licErr}`);

    const added = await executeDashboard(`window.indexguardDesktop.scheduleAdd({ kind:'batch', urls:${JSON.stringify(`${baseThin}/thin`)}, intervalMinutes:10, pageType:'website', pageThresholdOverrides:{ 'seo.thinWordsLatin': 50 } })`);
    assert(added && added.ok, `schedule add failed: ${JSON.stringify(added)}`);
    await poll(() => executeDashboard(`document.getElementById('scheduleList').textContent`).then((t) => t.includes('每 10 分钟') ? t : null), 5000, 'schedule card render');
    await executeDashboard(`(function(){
      var input=document.querySelector('#scheduleList input[type=number]'); input.value='25';
      var b=Array.from(document.querySelectorAll('#scheduleList button')).find((x)=>x.textContent==='保存间隔'); b.click(); return true;
    })()`);
    await poll(() => executeDashboard(`document.getElementById('scheduleList').textContent`).then((t) => t.includes('每 25 分钟') ? t : null), 5000, 'schedule interval update');
    await executeDashboard(`(function(){ var b=Array.from(document.querySelectorAll('#scheduleList button')).find((x)=>x.textContent==='停用'); if(!b) throw new Error('toggle missing'); b.click(); return true; })()`);
    await poll(() => executeDashboard(`(function(){ var text=document.getElementById('scheduleList').textContent; var hasEnable=Array.from(document.querySelectorAll('#scheduleList button')).some(function(x){return x.textContent==='启用';}); return text.includes('已停用') && hasEnable ? text : null; })()`), 5000, 'schedule toggle');
    const updatedTask = await executeDashboard(`window.indexguardDesktop.scheduleList().then((items) => items[0])`);
    assert(updatedTask.intervalMinutes === 25 && updatedTask.enabled === false && updatedTask.pageThresholdOverrides['seo.thinWordsLatin'] === 50, `updated task mismatch: ${JSON.stringify(updatedTask)}`);
    await executeDashboard(`(function(){ var b=Array.from(document.querySelectorAll('#scheduleList button')).find((x)=>x.textContent==='删除'); b.click(); return true; })()`);
    await poll(() => executeDashboard(`document.getElementById('scheduleList').textContent`).then((t) => t.includes('暂无定时任务') ? t : null), 5000, 'schedule cleanup delete');
  });

  const failed = results.filter((r) => !r.ok);
  console.log('EXTRA_ACCEPTANCE=' + JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, failures: failed.map((f) => ({ name: f.name, error: String(f.error).split('\n')[0] })) }));
  for (const cleanup of cleanups.reverse()) { try { await cleanup(); } catch (e) {} }
  try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch (e) {}
  await app.quit();
  process.exit(failed.length ? 1 : 0);
});
