'use strict';

/**
 * IndexGuard Studio M3 全量功能验收
 * - 覆盖核心 API、5 条站点级规则、阈值可配置、URL 规范化、站点发现、
 *   批量队列/去重/上限/部分失败、历史快照 fixed/added、报告 4 种导出、
 *   桌面 UI 批量/站点/导出/单页审计、定时任务创建/立即运行/删除/自动触发、
 *   任务磁盘持久化与跨进程重启恢复。
 */

const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const reportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-accept-'));
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-accept-userdata-'));
app.setPath('userData', userDataDir);
process.env.INDEXGUARD_SMOKE = '1';
process.env.INDEXGUARD_REPORT_DIR = reportDir;
process.env.INDEXGUARD_SCHEDULE_TICK_MS = '300';
process.env.INDEXGUARD_SCHEDULE_FIRST_TICK_MS = '150';

app.disableHardwareAcceleration();

const batch = require('./lib/batch');
const crawler = require('./lib/site-crawler');
const scheduler = require('./lib/scheduler');
require('./main.js');
app.on('window-all-closed', () => {});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const cleanups = [];
let dashboard = null;

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

function wordy(seed, times = 190) {
  return Array.from({ length: times }, (_, i) => `${seed}${i % 7}`).join(' ');
}

function doc({ title, description, canonical, lang = 'en', body = '', links = [] }) {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">${title ? `<title>${title}</title>` : ''}${description ? `<meta name="description" content="${description}">` : ''}${canonical ? `<link rel="canonical" href="${canonical}">` : ''}</head><body>${body}${links.map((l) => `<a href="${l}">${l}</a>`).join(' ')}</body></html>`;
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

function send(res, status, type, body) {
  res.writeHead(status, { 'content-type': type });
  res.end(body);
}

async function poll(fn, timeoutMs, label) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeoutMs) {
    try { const value = await fn(); if (value) return value; } catch (e) { lastError = e; }
    await sleep(150);
  }
  throw new Error(`POLL TIMEOUT: ${label}${lastError ? ` (${lastError.message || lastError})` : ''}`);
}

function listFiles(dir, ext) {
  try { return fs.readdirSync(dir).filter((f) => f.endsWith(ext)); } catch (e) { return []; }
}

function latestFile(dir, ext, prefix = '') {
  const files = listFiles(dir, ext).filter((f) => !prefix || f.startsWith(prefix)).map((f) => path.join(dir, f));
  files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return files[0] || '';
}

async function executeDashboard(js) {
  return dashboard.webContents.executeJavaScript(js, true);
}

async function clickAndWaitIdle(buttonId, predicate, timeoutMs, label) {
  await executeDashboard(`(function(){ var b=document.getElementById(${JSON.stringify(buttonId)}); if(!b) throw new Error('button missing'); b.click(); return true; })()`);
  return poll(async () => {
    const state = await executeDashboard(`(function(){ var b=document.getElementById(${JSON.stringify(buttonId)}); return { disabled: !!(b && b.disabled), ok: !!(${predicate}) }; })()`);
    return state.disabled ? null : (state.ok ? true : null);
  }, timeoutMs, label);
}

async function runTest(results, name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: String(error && error.stack || error) });
    console.error(`FAIL ${name}: ${error && error.message || error}`);
  }
}

async function makeCoreWindow(url) {
  const win = new BrowserWindow({
    show: false,
    width: 1000,
    height: 800,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  await win.loadURL(url);
  await win.webContents.executeJavaScript(fs.readFileSync(path.join(ROOT, 'indexguard-lite.user.js'), 'utf8'), true);
  return win;
}

async function evalSite(win, metrics, overrides = undefined) {
  const args = overrides ? `${JSON.stringify(metrics)}, ${JSON.stringify({ overrides })}` : `${JSON.stringify(metrics)}`;
  return win.webContents.executeJavaScript(`window.__INDEXGUARD_LITE__.evaluateSite(${args})`, true);
}

function issueIds(result) {
  return (result.issues || []).map((i) => i.ruleId);
}

app.whenReady().then(async () => {
  const results = [];
  const servers = {};
  const state = { dynamicGood: false };
  const histDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-accept-hist-'));
  cleanups.push(() => { try { fs.rmSync(histDir, { recursive: true, force: true }); } catch (e) {} });
  cleanups.push(() => { try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {} });

  // ---------- Test servers ----------
  const serverA = await startServer((req, res) => {
    const base = `http://127.0.0.1:${serverA.address().port}`;
    const pathname = new URL(req.url, base).pathname;
    const html = (status, body) => send(res, status, 'text/html; charset=utf-8', body);
    if (pathname === '/robots.txt') return send(res, 200, 'text/plain', `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`);
    if (pathname === '/sitemap.xml') return send(res, 200, 'application/xml', `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${base}/</loc><lastmod>2026-12-30</lastmod></url><url><loc>${base}/about</loc><lastmod>2026-12-30</lastmod></url><url><loc>${base}/guide</loc><lastmod>2026-12-30</lastmod></url></urlset>`);
    if (pathname === '/') return html(200, doc({ title: 'Site A Home', description: 'Site A home description.', canonical: `${base}/`, body: `<h1>Site A</h1><p>${wordy('home')}</p>`, links: [`${base}/about`] }));
    if (pathname === '/about') return html(200, doc({ title: 'Duplicate Site A Title', description: 'About page.', canonical: `${base}/about`, body: '<h1>About</h1><p>Short page.</p>' }));
    if (pathname === '/guide') return html(200, doc({ title: 'Duplicate Site A Title', description: 'Guide page.', canonical: `${base}/guide`, body: '<h1>Guide</h1><p>Short page.</p>' }));
    return send(res, 404, 'text/plain', 'not found');
  });
  servers.A = serverA;

  // Site B: no robots / sitemap, link chain depth 4
  const serverB = await startServer((req, res) => {
    const base = `http://127.0.0.1:${serverB.address().port}`;
    const pathname = new URL(req.url, base).pathname;
    if (pathname === '/robots.txt' || pathname === '/sitemap.xml') return send(res, 404, 'text/plain', 'missing');
    const levels = ['/', '/d1', '/d2', '/d3', '/d4'];
    const idx = levels.indexOf(pathname);
    if (idx >= 0) {
      const next = idx < levels.length - 1 ? [`${base}/d${idx + 1}`] : [];
      return send(res, 200, 'text/html; charset=utf-8', doc({ title: `Chain Page ${idx}`, description: `Unique chain page ${idx}.`, canonical: `${base}${pathname}`, body: `<h1>Chain ${idx}</h1><p>${wordy(`chain${idx}`)}</p>`, links: next }));
    }
    return send(res, 404, 'text/plain', 'not found');
  });
  servers.B = serverB;

  // Site C: sitemapindex with two child maps, no lastmod, one cross-host URL
  const serverC = await startServer((req, res) => {
    const base = `http://127.0.0.1:${serverC.address().port}`;
    const pathname = new URL(req.url, base).pathname;
    if (pathname === '/robots.txt') return send(res, 200, 'text/plain', `User-agent: *\nSitemap: ${base}/sitemap-index.xml\n`);
    if (pathname === '/sitemap-index.xml') return send(res, 200, 'application/xml', `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${base}/sm-1.xml</loc></sitemap><sitemap><loc>${base}/sm-2.xml</loc></sitemap></sitemapindex>`);
    if (pathname === '/sm-1.xml') return send(res, 200, 'application/xml', `<?xml version="1.0"?><urlset><url><loc>${base}/</loc></url><url><loc>${base}/p1</loc></url><url><loc>https://example.invalid/out</loc></url></urlset>`);
    if (pathname === '/sm-2.xml') return send(res, 200, 'application/xml', `<?xml version="1.0"?><urlset><url><loc>${base}/p2</loc></url></urlset>`);
    const pages = {
      '/': ['Site C Home', 'home', '/p1'],
      '/p1': ['Site C Page One', 'p1', '/p2'],
      '/p2': ['Site C Page Two', 'p2', ''],
    };
    if (pages[pathname]) {
      const [title, slug, next] = pages[pathname];
      return send(res, 200, 'text/html; charset=utf-8', doc({ title, description: `${title} description.`, canonical: `${base}${pathname}`, body: `<h1>${title}</h1><p>${wordy(slug)}</p>`, links: next ? [`${base}${next}`] : [] }));
    }
    return send(res, 404, 'text/plain', 'not found');
  });
  servers.C = serverC;

  const serverDyn = await startServer((req, res) => {
    const base = `http://127.0.0.1:${serverDyn.address().port}`;
    const pathname = new URL(req.url, base).pathname;
    if (pathname === '/dynamic') {
      const body = `<h1>Dynamic</h1><p>${wordy('dynamic')}</p>`;
      if (!state.dynamicGood) return send(res, 200, 'text/html; charset=utf-8', doc({ body }));
      return send(res, 200, 'text/html; charset=utf-8', doc({ title: 'Dynamic Good Page', description: 'Dynamic page now has full metadata.', canonical: `${base}/dynamic`, body }));
    }
    return send(res, 404, 'text/plain', 'not found');
  });
  servers.Dyn = serverDyn;

  const baseA = `http://127.0.0.1:${serverA.address().port}`;
  const baseB = `http://127.0.0.1:${serverB.address().port}`;
  const baseC = `http://127.0.0.1:${serverC.address().port}`;
  const baseDyn = `http://127.0.0.1:${serverDyn.address().port}`;

  dashboard = await poll(() => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.getTitle() === 'IndexGuard Studio'), 10000, 'dashboard window');
  await poll(async () => {
    const ready = await dashboard.webContents.executeJavaScript(`!!window.indexguardDesktop && document.getElementById('version') && document.getElementById('version').textContent !== 'loading…'`, true).catch(() => false);
    return ready;
  }, 10000, 'dashboard ready');

  let coreWin = null;

  // ---------- A. 产品同步与核心 ----------
  await runTest(results, '产品版本与共享核心同步', async () => {
    const core = fs.readFileSync(path.join(ROOT, 'indexguard-lite.user.js'), 'utf8');
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'products/chrome-extension/manifest.json'), 'utf8'));
    const content = fs.readFileSync(path.join(ROOT, 'products/chrome-extension/content.js'), 'utf8');
    const desktopPkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
    assert(core.includes('const LITE_COMMERCIAL_UI = false;'), 'LITE_COMMERCIAL_UI should be false');
    assert(core.includes("const LITE_VERSION = '1.6.0';"), 'core version should be 1.6.0');
    assert(manifest.version === '1.6.0', `manifest version ${manifest.version}`);
    assert(content.includes("const LITE_VERSION = '1.6.0';"), 'chrome content.js should sync core');
    assert(desktopPkg.version === '0.2.0', `desktop version ${desktopPkg.version}`);
  });

  await runTest(results, '核心 API、商业化入口隐藏与单页扫描', async () => {
    coreWin = await makeCoreWindow('data:text/html;charset=utf-8,' + encodeURIComponent(doc({ title: 'Core Window', description: 'Core test page.', canonical: 'https://example.test/', body: `<h1>Core</h1><p>${wordy('core')}</p>` })));
    const info = await coreWin.webContents.executeJavaScript(`(function(){
      var api = window.__INDEXGUARD_LITE__;
      api.openPanel();
      var host = document.getElementById('indexguard-lite-host');
      var text = host && host.shadowRoot ? host.shadowRoot.textContent : '';
      return { version: api.version, keys: Object.keys(api).sort(), text: text };
    })()`, true);
    assert(info.version === '1.6.0', `api version ${info.version}`);
    for (const key of ['version', 'openPanel', 'closePanel', 'scan', 'evaluateSite', 'getState']) assert(info.keys.includes(key), `missing api key ${key}`);
    assert(!/许可证|授权码|套餐|Pricing|License/i.test(info.text), 'userscript panel should hide commercial UI');
    assert(info.text.includes('阈值'), 'threshold tab should remain visible');
    const scan = await coreWin.webContents.executeJavaScript(`window.__INDEXGUARD_LITE__.scan({ pageType: 'website' })`, true);
    assert(scan.ok && scan.report && typeof scan.report.score === 'number', 'single page scan should return report');
    assert(Array.isArray(scan.report.issues) && scan.report.meta.url.includes('example.test'), 'scan issues/meta missing');
  });

  await runTest(results, '5 条站点级规则逐一命中与阈值覆盖', async () => {
    const safe = { url: 'https://site.test', seo: { sitemapUrlCount: 10, sitemapLastmodCount: 10 }, site: { orphanShare: 0.05, maxDepth: 2, maxDupTitlePages: 1, thinShare: 0.05 } };
    const baseline = await evalSite(coreWin, safe);
    assert(baseline.total === 5 && baseline.evaluated === 5, `expected 5/5 evaluated, got ${JSON.stringify(baseline)}`);
    assert(issueIds(baseline).length === 0, `safe metrics should have no batch issues: ${issueIds(baseline)}`);

    const cases = [
      { id: 'R-SEO-021', metrics: { ...safe, seo: { sitemapUrlCount: 60, sitemapLastmodCount: 0 } }, key: 'seo.sitemapMinUrlsForLastmod', override: 100 },
      { id: 'R-SEO-022', metrics: { ...safe, site: { ...safe.site, orphanShare: 0.5 } }, key: 'seo.orphanShareMax', override: 0.8 },
      { id: 'R-SEO-023', metrics: { ...safe, site: { ...safe.site, maxDepth: 4 } }, key: 'seo.crawlDepthMax', override: 5 },
      { id: 'R-SEO-024', metrics: { ...safe, site: { ...safe.site, maxDupTitlePages: 3 } }, key: 'seo.dupTitleMinCount', override: 5 },
      { id: 'R-SEO-025', metrics: { ...safe, site: { ...safe.site, thinShare: 0.5 } }, key: 'seo.thinShareMax', override: 0.8 },
    ];
    for (const c of cases) {
      const hit = await evalSite(coreWin, c.metrics);
      assert(issueIds(hit).includes(c.id), `${c.id} should be triggered by default: ${issueIds(hit)}`);
      const relaxed = await evalSite(coreWin, c.metrics, { [c.key]: c.override });
      assert(!issueIds(relaxed).includes(c.id), `${c.id} should be cleared by override ${c.key}=${c.override}`);
      assert(relaxed.isDefaultThresholds === false && (relaxed.thresholdDiff || []).length === 1, `${c.id} override metadata missing`);
    }
    const invalid = await batch.evaluateSiteInWindow(safe, { 'seo.crawlDepthMax': 99 });
    assert(invalid && invalid.error, `invalid threshold should return error: ${JSON.stringify(invalid)}`);
    const unknown = await batch.evaluateSiteInWindow(safe, { 'seo.nope': 1 });
    assert(unknown && unknown.error, `unknown threshold should return error: ${JSON.stringify(unknown)}`);
  });

  // ---------- B. URL 规范化与站点发现 ----------
  await runTest(results, 'URL 规范化', async () => {
    assert(crawler.normalizeUrl('example.com/a#frag') === 'https://example.com/a', 'should add https and strip hash');
    assert(crawler.normalizeUrl(' HTTP://Example.com/x ') === 'http://example.com/x', 'should trim and normalize host');
    assert(crawler.normalizeUrl('https://example.com/a?x=1') === 'https://example.com/a?x=1', 'query should remain');
    for (const bad of ['', '   ', 'http://', 'ftp://example.com/']) {
      let threw = false;
      try { crawler.normalizeUrl(bad); } catch (e) { threw = true; }
      assert(threw, `invalid url should throw: ${JSON.stringify(bad)}`);
    }
  });

  await runTest(results, '站点发现：robots + sitemap', async () => {
    const d = await crawler.discoverSiteUrls(baseA + '/', 20);
    assert(d.source === 'sitemap', `source ${d.source}`);
    assert(d.robotsStatus === 200 && d.sitemapStatus === 200, `statuses ${d.robotsStatus}/${d.sitemapStatus}`);
    assert(d.sitemapUrlCount === 3 && d.sitemapLastmodCount === 3, `counters ${d.sitemapUrlCount}/${d.sitemapLastmodCount}`);
    assert(d.urls.length === 3 && d.urls[0] === baseA + '/', `urls ${d.urls}`);
    assert(d.depths[baseA + '/'] === 0 && d.depths[baseA + '/about'] === 1, 'depths should start at 0 and map sitemap pages to 1');
    const limited = await crawler.discoverSiteUrls(baseA + '/', 2);
    assert(limited.urls.length === 2, `maxPages limit should return 2, got ${limited.urls.length}`);
  });

  await runTest(results, '站点发现：sitemapindex、跨站过滤与页数上限', async () => {
    const d = await crawler.discoverSiteUrls(baseC + '/', 50);
    assert(d.source === 'sitemap' && d.robotsStatus === 200 && d.sitemapStatus === 200, `status/source ${d.source}`);
    assert(d.sitemapUrlCount === 3 && d.sitemapLastmodCount === 0, `counters ${d.sitemapUrlCount}/${d.sitemapLastmodCount}`);
    assert(d.urls.length === 3 && d.urls.every((u) => u.startsWith(baseC)), `urls ${d.urls}`);
    assert(!d.urls.some((u) => u.includes('example.invalid')), 'cross-host URL should be filtered');
    const capped = await crawler.discoverSiteUrls(baseC + '/', 999);
    assert(capped.urls.length <= 50, 'maxPages should clamp to 50');
  });

  await runTest(results, '站点发现：无 sitemap 时回退同站链接 BFS 与深度', async () => {
    const d = await crawler.discoverSiteUrls(baseB + '/', 20);
    assert(d.source === 'links', `source ${d.source}`);
    assert(d.robotsStatus === 404 && d.sitemapStatus === 404, `statuses ${d.robotsStatus}/${d.sitemapStatus}`);
    assert(d.urls.length === 5, `expected 5 chain pages, got ${d.urls.length}`);
    assert(d.depths[baseB + '/'] === 0 && d.depths[baseB + '/d4'] === 4, `depths ${JSON.stringify(d.depths)}`);
    const limited = await crawler.discoverSiteUrls(baseB + '/', 3);
    assert(limited.urls.length === 3 && Object.keys(limited.depths).length === 3, `BFS limit failed: ${JSON.stringify(limited.urls)}`);
  });

  // ---------- C. 调度模型 ----------
  await runTest(results, '调度模型：归一化、到期、标记与边界', async () => {
    const task = scheduler.normalizeTask({ kind: 'batch', urls: 'a1\na2', intervalMinutes: 1, maxPages: 999, pageType: 'bad', thresholdOverrides: { 'seo.crawlDepthMax': 2 } }, 1000);
    assert(task.kind === 'batch' && task.intervalMinutes === 5, 'interval should clamp to 5 and keep batch kind');
    assert(task.maxPages === 50, `maxPages clamp unexpected ${task.maxPages}`);
    assert(task.pageType === 'website', `invalid pageType should fallback, got ${task.pageType}`);
    assert(task.urls.length === 2 && task.thresholdOverrides['seo.crawlDepthMax'] === 2, 'urls / thresholdOverrides lost');
    const big = scheduler.normalizeTask({ kind: 'site', startUrl: 'https://x.test', intervalMinutes: 999999, maxPages: 0 }, 1000);
    assert(big.intervalMinutes === 10080, `interval should clamp to 10080, got ${big.intervalMinutes}`);
    assert(big.maxPages === 1, `maxPages 0 should clamp to 1, got ${big.maxPages}`);
    assert(big.nextRunAt === new Date(1000 + 10080 * 60 * 1000).toISOString(), 'nextRunAt mismatch');
    let threw = false;
    try { scheduler.normalizeTask({}, 1000); } catch (e) { threw = true; }
    assert(threw, 'empty schedule should throw');
    assert(!scheduler.isDue({ ...big, enabled: false, nextRunAt: new Date(0).toISOString() }, 5000), 'disabled task should not be due');
    assert(scheduler.isDue({ ...big, nextRunAt: new Date(5000).toISOString() }, 5000), 'task should be due at boundary');
    assert(scheduler.isDue({ ...big, nextRunAt: 'bad' }, 5000), 'bad nextRunAt should be due');
    const due = scheduler.dueTasks([{ ...big, nextRunAt: new Date(0).toISOString() }, { ...big, enabled: false, nextRunAt: new Date(0).toISOString() }], 5000);
    assert(due.length === 1, `dueTasks should return 1, got ${due.length}`);
    const okRun = scheduler.markRun(task, { ok: true, reportBase: 'base-1' }, 5000);
    assert(okRun.lastStatus === 'ok' && okRun.lastError === '' && okRun.lastReportBase === 'base-1' && okRun.lastRunAt === new Date(5000).toISOString(), 'markRun ok failed');
    assert(okRun.nextRunAt === new Date(5000 + 5 * 60 * 1000).toISOString(), 'markRun nextRunAt failed');
    const failRun = scheduler.markRun(task, { ok: false, error: 'boom' }, 6000);
    assert(failRun.lastStatus === 'error' && failRun.lastError === 'boom', 'markRun error failed');
  });

  // ---------- D. 批量扫描引擎 ----------
  await runTest(results, '批量队列：空输入、去重、非法跳过、maxPages 上限', async () => {
    let threw = false;
    try { await batch.runBatchScan('', {}); } catch (e) { threw = true; }
    assert(threw, 'empty URL list should throw');
    const input = `\nhttp://\n${baseA}/\n${baseA}/#frag\n${baseA}/about\n${baseA}/guide`;
    const out = await batch.runBatchScan(input, { maxPages: 2, settleMs: 20, loadTimeoutMs: 15000, scanTimeoutMs: 15000 });
    assert(out.length === 2, `maxPages 2 should scan 2 pages, got ${out.length}`);
    assert(out[0].url === baseA + '/' && out[1].url === baseA + '/about', `dedupe/cap order wrong: ${out.map((r) => r.url)}`);
    assert(out.every((r) => r.ok), `pages should scan ok: ${out.map((r) => r.error).filter(Boolean)}`);
  });

  await runTest(results, '批量队列：部分页面失败仍返回结果', async () => {
    const temp = await startServer((req, res) => send(res, 200, 'text/plain', 'x'));
    const deadPort = temp.address().port;
    await new Promise((r) => temp.close(() => r()));
    const out = await batch.runBatchScan([`http://127.0.0.1:${deadPort}/`, `${baseA}/about`], { settleMs: 20, loadTimeoutMs: 1200, scanTimeoutMs: 5000 });
    assert(out.length === 2, `expected 2 results, got ${out.length}`);
    assert(out[0].ok === false && !!out[0].error, `dead port should fail: ${JSON.stringify(out[0])}`);
    assert(out[1].ok === true, `good page should pass: ${JSON.stringify(out[1])}`);
  });

  await runTest(results, '历史快照：首次为空，二次生成 fixed/added/scoreDelta', async () => {
    state.dynamicGood = false;
    const first = await batch.runBatchScan([baseDyn + '/dynamic'], { settleMs: 20, loadTimeoutMs: 15000, scanTimeoutMs: 15000 });
    batch.enrichWithHistory(first, histDir);
    assert(first[0].ok && first[0].delta === null, 'first scan delta should be null');
    const firstScore = first[0].report.score;
    state.dynamicGood = true;
    const second = await batch.runBatchScan([baseDyn + '/dynamic'], { settleMs: 20, loadTimeoutMs: 15000, scanTimeoutMs: 15000 });
    batch.enrichWithHistory(second, histDir);
    const d = second[0].delta;
    assert(d && typeof d.prevScore === 'number' && d.prevScore === firstScore, `prevScore mismatch ${JSON.stringify(d)}`);
    assert(Array.isArray(d.fixed) && d.fixed.includes('R-SEO-004') && d.fixed.includes('R-SEO-005'), `fixed missing metadata rules: ${JSON.stringify(d && d.fixed)}`);
    assert(Array.isArray(d.added) && d.scoreDelta > 0, `should improve score: ${JSON.stringify(d)}`);
    const report = batch.buildBatchReport({ results: second });
    assert(report.summary.fixed >= 2, `summary fixed should count delta: ${report.summary.fixed}`);
  });

  await runTest(results, '站点聚合与 R-SEO-023 点击深度（链接链 5 页）', async () => {
    const discovery = await crawler.discoverSiteUrls(baseB + '/', 20);
    const pages = await batch.runBatchScan(discovery.urls, { maxPages: 20, settleMs: 20, loadTimeoutMs: 15000, scanTimeoutMs: 15000 });
    assert(pages.every((p) => p.ok), `chain pages failed: ${pages.map((p) => p.error).filter(Boolean)}`);
    const metrics = batch.computeSiteMetrics(discovery.startUrl, pages, discovery);
    assert(metrics.site.maxDepth === 4, `maxDepth expected 4, got ${metrics.site.maxDepth}`);
    assert(metrics.site.orphanShare <= 0.1, `chain should have no orphans, got ${metrics.site.orphanShare}`);
    const ev = await batch.evaluateSiteInWindow(metrics);
    assert(issueIds(ev).includes('R-SEO-023'), `R-SEO-023 should hit: ${issueIds(ev)}`);
    assert(!issueIds(ev).includes('R-SEO-024') && !issueIds(ev).includes('R-SEO-025'), `unexpected duplicate/thin hits: ${issueIds(ev)}`);
    const relaxed = await batch.evaluateSiteInWindow(metrics, { 'seo.crawlDepthMax': 5 });
    assert(!issueIds(relaxed).includes('R-SEO-023'), `override should clear 023: ${issueIds(relaxed)}`);
  });

  await runTest(results, '站点聚合与 R-SEO-021 阈值 / sitemapindex', async () => {
    const discovery = await crawler.discoverSiteUrls(baseC + '/', 50);
    const pages = await batch.runBatchScan(discovery.urls, { maxPages: 50, settleMs: 20, loadTimeoutMs: 15000, scanTimeoutMs: 15000 });
    assert(pages.every((p) => p.ok) && pages.length === 3, `site C pages failed`);
    const metrics = batch.computeSiteMetrics(discovery.startUrl, pages, discovery);
    const def = await batch.evaluateSiteInWindow(metrics);
    assert(!issueIds(def).includes('R-SEO-021'), `3 urls under default 50 should not hit 021: ${issueIds(def)}`);
    const hit = await batch.evaluateSiteInWindow(metrics, { 'seo.sitemapMinUrlsForLastmod': 2 });
    assert(issueIds(hit).includes('R-SEO-021'), `override should trigger 021: ${issueIds(hit)}`);
  });

  await runTest(results, '报告渲染与导出：HTML / Markdown / JSON / PDF / 子集', async () => {
    const discovery = await crawler.discoverSiteUrls(baseC + '/', 50);
    const pages = await batch.runBatchScan(discovery.urls, { maxPages: 50, settleMs: 20, loadTimeoutMs: 15000, scanTimeoutMs: 15000 });
    batch.enrichWithHistory(pages, reportDir);
    const report = batch.buildBatchReport({ startUrl: discovery.startUrl, source: discovery.source, discovery, results: pages });
    const metrics = batch.computeSiteMetrics(discovery.startUrl, pages, discovery);
    report.siteMetrics = metrics;
    report.siteEvaluation = await batch.evaluateSiteInWindow(metrics, { 'seo.sitemapMinUrlsForLastmod': 2 });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-accept-export-'));
    cleanups.push(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} });
    const out = await batch.exportBatchReport(report, dir, ['html', 'md', 'json', 'pdf']);
    for (const fmt of ['html', 'md', 'json', 'pdf']) {
      assert(out.files[fmt] && fs.existsSync(out.files[fmt]) && fs.statSync(out.files[fmt]).size > 100, `missing ${fmt} export`);
    }
    const html = fs.readFileSync(out.files.html, 'utf8');
    assert(html.includes('批量站点体检报告') && html.includes('R-SEO-021') && html.includes('站点级规则'), 'HTML report content missing');
    const md = fs.readFileSync(out.files.md, 'utf8');
    assert(md.includes('批量站点体检报告') && md.includes('## 页面总览') && md.includes('## 问题明细') && md.includes('R-SEO-021'), 'Markdown report content missing');
    const json = JSON.parse(fs.readFileSync(out.files.json, 'utf8'));
    assert(json.schema === 'indexguard.batch-report/v1' && json.pages.length === 3, 'JSON report schema/pages mismatch');
    assert(json.siteEvaluation.issues.some((i) => i.ruleId === 'R-SEO-021'), 'JSON siteEvaluation missing 021');
    const pdf = fs.readFileSync(out.files.pdf);
    assert(pdf.subarray(0, 4).toString() === '%PDF', 'PDF header missing');
    assert(pdf.length > 5000 && pdf.toString('latin1').includes('/Type /Page'), 'PDF looks too small / no page objects');
    const subsetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-accept-subset-'));
    cleanups.push(() => { try { fs.rmSync(subsetDir, { recursive: true, force: true }); } catch (e) {} });
    const subset = await batch.exportBatchReport(report, subsetDir, ['md']);
    assert(subset.files.md && !subset.files.html && !subset.files.pdf && !subset.files.json, 'subset export should only write md');
    assert(listFiles(subsetDir, '.html').length === 0 && listFiles(subsetDir, '.pdf').length === 0, 'subset export left extra files');
  });

  // ---------- E. 桌面端 UI / IPC 全链路 ----------
  await runTest(results, 'UI 初始状态与阈值输入默认值', async () => {
    const info = await executeDashboard(`(function(){
      return {
        version: document.getElementById('version').textContent,
        reportDir: document.getElementById('reportDir').textContent,
        thresholdInputs: Array.from(document.querySelectorAll('[data-site-threshold]')).map((i) => i.value),
        scheduleList: document.getElementById('scheduleList').textContent,
        externalLinks: { github: !!document.getElementById('github'), homepage: !!document.getElementById('homepage') }
      };
    })()`);
    assert(info.version === 'v1.6.0', `version text ${info.version}`);
    assert(info.reportDir === reportDir, `reportDir mismatch ${info.reportDir}`);
    assert(info.thresholdInputs.length === 5 && info.thresholdInputs.every((v) => v === ''), `threshold defaults should be empty: ${JSON.stringify(info.thresholdInputs)}`);
    assert(info.scheduleList.includes('暂无定时任务'), `initial schedule list ${info.scheduleList}`);
    assert(info.externalLinks.github && info.externalLinks.homepage, 'footer links missing');
  });

  await runTest(results, 'UI 批量输入校验：空输入与无有效 URL', async () => {
    await executeDashboard(`(function(){ document.getElementById('batchUrls').value=''; document.getElementById('batchBtn').click(); return true; })()`);
    const emptyMsg = await poll(() => executeDashboard(`document.getElementById('batchStatus').textContent`).then((t) => t.includes('请先输入') ? t : null), 3000, 'empty batch message');
    assert(emptyMsg.includes('请先输入至少一个 URL'), emptyMsg);
    await executeDashboard(`(function(){ document.getElementById('batchUrls').value='http://'; document.getElementById('batchBtn').click(); return true; })()`);
    const invalidMsg = await poll(() => executeDashboard(`document.getElementById('batchStatus').textContent`).then((t) => t.includes('批量扫描失败') ? t : null), 8000, 'invalid batch message');
    assert(invalidMsg.includes('没有可扫描的有效 URL'), invalidMsg);
  });

  await runTest(results, 'UI 批量 URL 扫描、二次历史对比与导出按钮', async () => {
    state.dynamicGood = false;
    await executeDashboard(`(function(){
      document.getElementById('siteUrl').value='';
      document.getElementById('batchUrls').value=${JSON.stringify(`${baseDyn}/dynamic\n${baseA}/about`)};
      document.getElementById('pageType').value='website';
      document.getElementById('batchBtn').click();
      return true;
    })()`);
    await poll(() => executeDashboard(`(function(){ var b=document.getElementById('batchBtn'); var s=document.getElementById('batchStatus').textContent; return !b.disabled && s.includes('批量扫描完成') ? s : null; })()`), 25000, 'ui batch scan 1');
    const first = await executeDashboard(`(function(){
      return { pages: document.getElementById('statPages').textContent, rows: document.querySelectorAll('#resultsBody tr').length, delta: document.getElementById('statDelta').textContent, exportDisabled: document.getElementById('exportAllBtn').disabled };
    })()`);
    assert(first.pages === '2/2' && first.rows === 2, `batch summary mismatch ${JSON.stringify(first)}`);
    assert(first.delta === '0 / 0', `first scan delta should be 0 / 0: ${first.delta}`);
    assert(first.exportDisabled === false, 'export button should enable after scan');

    state.dynamicGood = true;
    await executeDashboard(`(function(){ document.getElementById('batchBtn').click(); return true; })()`);
    await poll(() => executeDashboard(`(function(){ var b=document.getElementById('batchBtn'); var d=document.getElementById('statDelta').textContent; var s=document.getElementById('batchStatus').textContent; return !b.disabled && s.includes('批量扫描完成') && d !== '0 / 0' ? d : null; })()`), 25000, 'ui batch scan 2 delta');
    const second = await executeDashboard(`(function(){
      return { delta: document.getElementById('statDelta').textContent, rows: document.getElementById('resultsBody').textContent };
    })()`);
    assert(parseInt(second.delta, 10) > 0, `second scan fixed count should be >0: ${second.delta}`);
    assert(second.rows.includes('修复'), 'row delta text missing 修复');
  });

  await runTest(results, 'UI 站点扫描、阈值手填生效、非法阈值报错与恢复默认', async () => {
    await executeDashboard(`(function(){
      document.getElementById('batchUrls').value='';
      document.getElementById('siteUrl').value=${JSON.stringify(baseC + '/')};
      document.getElementById('maxPages').value='10';
      document.getElementById('thSitemapMin').value='2';
      document.getElementById('siteBtn').click();
      return true;
    })()`);
    const ev1 = await poll(() => executeDashboard(`(function(){
      var b=document.getElementById('siteBtn'); var s=document.getElementById('batchStatus').textContent; var e=document.getElementById('siteEval').textContent;
      return !b.disabled && s.includes('站点扫描完成') && e.includes('站点级规则：5/5') ? { status: s, site: e, saved: localStorage.getItem('indexguard.siteThresholds.v1') } : null;
    })()`), 30000, 'ui site scan override');
    assert(ev1.site.includes('R-SEO-021'), `threshold override should surface R-SEO-021: ${ev1.site}`);
    assert(ev1.saved && ev1.saved.includes('seo.sitemapMinUrlsForLastmod'), `override should persist to localStorage: ${ev1.saved}`);
    const pagesSummary = await executeDashboard(`document.getElementById('statPages').textContent`);
    assert(pagesSummary === '3/3', `site pages summary ${pagesSummary}`);

    // Invalid threshold should be rejected by core and displayed in UI.
    await executeDashboard(`(function(){ document.getElementById('thCrawlDepth').value='99'; document.getElementById('siteBtn').click(); return true; })()`);
    const evErr = await poll(() => executeDashboard(`(function(){
      var b=document.getElementById('siteBtn'); var e=document.getElementById('siteEval').textContent;
      return !b.disabled && e.includes('站点级规则计算失败') ? e : null;
    })()`), 30000, 'ui site scan invalid threshold');
    assert(/crawlDepthMax|Invalid thresholds/i.test(evErr), `error text should mention invalid threshold: ${evErr}`);

    await executeDashboard(`(function(){ document.getElementById('resetSiteThresholdsBtn').click(); return true; })()`);
    const reset = await executeDashboard(`(function(){
      return { values: Array.from(document.querySelectorAll('[data-site-threshold]')).map((i) => i.value), status: document.getElementById('batchStatus').textContent, storage: localStorage.getItem('indexguard.siteThresholds.v1') };
    })()`);
    assert(reset.values.every((v) => v === '') && reset.status.includes('恢复默认'), `reset failed ${JSON.stringify(reset)}`);
    assert(reset.storage === null, `localStorage should clear after reset: ${reset.storage}`);
  });

  await runTest(results, 'UI 报告导出四格式与内容落盘', async () => {
    const before = listFiles(reportDir, '.pdf').length;
    await executeDashboard(`(function(){ document.getElementById('siteUrl').value=${JSON.stringify(baseC + '/')}; document.getElementById('maxPages').value='10'; document.getElementById('siteBtn').click(); return true; })()`);
    await poll(() => executeDashboard(`(function(){ var b=document.getElementById('siteBtn'); var s=document.getElementById('batchStatus').textContent; return !b.disabled && s.includes('站点扫描完成') ? s : null; })()`), 30000, 'ui site scan for export');
    await executeDashboard(`(function(){ document.getElementById('exportAllBtn').click(); return true; })()`);
    const exported = await poll(() => executeDashboard(`(function(){ var b=document.getElementById('exportAllBtn'); var f=document.getElementById('exportFiles').textContent; var s=document.getElementById('batchStatus').textContent; return !b.disabled && f.includes('已导出') && s.includes('报告导出完成') ? f : null; })()`), 30000, 'ui export');
    assert(exported.includes('HTML') && exported.includes('MD') && exported.includes('JSON') && exported.includes('PDF'), `export text missing formats: ${exported}`);
    for (const ext of ['.html', '.md', '.json', '.pdf']) assert(listFiles(reportDir, ext).length > 0, `no ${ext} in reportDir`);
    assert(listFiles(reportDir, '.pdf').length > before, 'export should create a new PDF');
    const latestJson = JSON.parse(fs.readFileSync(latestFile(reportDir, '.json', 'indexguard-batch-'), 'utf8'));
    assert(latestJson.schema === 'indexguard.batch-report/v1' && latestJson.pages.length === 3, 'latest JSON report invalid');
  });

  await runTest(results, 'UI 单页审计打开与非法 URL 错误提示', async () => {
    await executeDashboard(`(function(){ document.getElementById('url').value=${JSON.stringify(baseA + '/')}; document.getElementById('open').click(); return true; })()`);
    const auditWin = await poll(() => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w !== dashboard && w.getTitle().includes('IndexGuard ·')), 8000, 'audit window');
    const injected = await poll(() => auditWin.webContents.executeJavaScript(`!!window.__INDEXGUARD_LITE__`, true).catch(() => false), 8000, 'audit core injection');
    assert(injected, 'audit window should inject core');
    auditWin.destroy();
    await executeDashboard(`(function(){ document.getElementById('url').value='http://'; document.getElementById('open').click(); return true; })()`);
    const err = await poll(() => executeDashboard(`document.getElementById('status').textContent`).then((t) => t.includes('打开失败') ? t : null), 5000, 'invalid audit url');
    assert(err.includes('打开失败'), err);
  });

  await runTest(results, 'UI 定时巡检：创建（阈值透传）、立即运行、生成报告、删除', async () => {
    const pdfBefore = listFiles(reportDir, '.pdf').length;
    await executeDashboard(`(function(){
      document.getElementById('batchUrls').value='';
      document.getElementById('siteUrl').value=${JSON.stringify(baseC + '/')};
      document.getElementById('maxPages').value='10';
      document.getElementById('pageType').value='website';
      document.getElementById('intervalMinutes').value='5';
      document.getElementById('thSitemapMin').value='2';
      document.getElementById('scheduleAddBtn').click();
      return true;
    })()`);
    await poll(() => executeDashboard(`document.getElementById('scheduleStatus').textContent`).then((t) => t.includes('已创建') ? t : null), 5000, 'schedule create');
    const tasks = await executeDashboard(`window.indexguardDesktop.scheduleList()`);
    assert(tasks.length === 1 && tasks[0].kind === 'site' && tasks[0].thresholdOverrides['seo.sitemapMinUrlsForLastmod'] === 2, `schedule task mismatch ${JSON.stringify(tasks[0])}`);
    assert(fs.existsSync(path.join(reportDir, 'schedules.json')), 'schedules.json should be written');

    await executeDashboard(`(function(){ var b=Array.from(document.querySelectorAll('#scheduleList button')).find((x) => x.textContent==='立即运行'); if(!b) throw new Error('run-now missing'); b.click(); return true; })()`);
    const runText = await poll(() => executeDashboard(`document.getElementById('scheduleStatus').textContent`).then((t) => t.includes('运行完成') || t.includes('运行失败') ? t : null), 30000, 'schedule run now');
    assert(runText.includes('运行完成'), `schedule run failed: ${runText}`);
    const after = await executeDashboard(`window.indexguardDesktop.scheduleList()`);
    assert(after[0].lastStatus === 'ok' && !!after[0].lastReportBase, `task not marked ok: ${JSON.stringify(after[0])}`);
    assert(listFiles(reportDir, '.pdf').length > pdfBefore, 'schedule run should create new PDF');
    const latestJson = JSON.parse(fs.readFileSync(latestFile(reportDir, '.json', 'indexguard-batch-'), 'utf8'));
    assert(latestJson.siteEvaluation && latestJson.siteEvaluation.issues.some((i) => i.ruleId === 'R-SEO-021'), 'scheduled run should carry threshold override and produce 021');

    await executeDashboard(`(function(){ var b=Array.from(document.querySelectorAll('#scheduleList button')).find((x) => x.textContent==='删除'); if(!b) throw new Error('delete missing'); b.click(); return true; })()`);
    const empty = await poll(() => executeDashboard(`document.getElementById('scheduleList').textContent`).then((t) => t.includes('暂无定时任务') ? t : null), 5000, 'schedule delete');
    assert(empty.includes('暂无定时任务'), empty);
    const afterDelete = await executeDashboard(`window.indexguardDesktop.scheduleList()`);
    assert(Array.isArray(afterDelete) && afterDelete.length === 0, 'schedule should be deleted from disk');
    await executeDashboard(`(function(){ document.getElementById('resetSiteThresholdsBtn').click(); return true; })()`);
  });

  await runTest(results, '调度 IPC 校验：空任务与间隔/页数边界', async () => {
    const bad = await executeDashboard(`window.indexguardDesktop.scheduleAdd({})`);
    assert(bad && bad.ok === false && String(bad.error).includes('定时任务需要'), `empty schedule should be rejected: ${JSON.stringify(bad)}`);
    const clamped = await executeDashboard(`window.indexguardDesktop.scheduleAdd({ kind:'batch', urls:'${baseA}/', intervalMinutes:1, maxPages:999, pageType:'bad' })`);
    assert(clamped.ok && clamped.task.intervalMinutes === 5 && clamped.task.maxPages === 50 && clamped.task.pageType === 'website', `IPC clamp mismatch ${JSON.stringify(clamped.task)}`);
    const removed = await executeDashboard(`window.indexguardDesktop.scheduleRemove(${JSON.stringify(clamped.task.id)})`);
    assert(removed.ok && removed.tasks.length === 0, 'cleanup schedule remove failed');
  });

  let persistedTaskId = '';
  await runTest(results, '定时巡检 30 秒 tick 自动触发（测试间隔 300ms）', async () => {
    state.dynamicGood = true;
    await executeDashboard(`(function(){
      document.getElementById('siteUrl').value='';
      document.getElementById('batchUrls').value=${JSON.stringify(`${baseDyn}/dynamic`)};
      document.getElementById('intervalMinutes').value='5';
      document.getElementById('pageType').value='website';
      document.getElementById('scheduleAddBtn').click();
      return true;
    })()`);
    await poll(() => executeDashboard(`window.indexguardDesktop.scheduleList()`).then((t) => t.length === 1 ? t : null), 5000, 'auto schedule add');
    const beforePdf = listFiles(reportDir, '.pdf').length;
    const sp = path.join(reportDir, 'schedules.json');
    const list = JSON.parse(fs.readFileSync(sp, 'utf8'));
    persistedTaskId = list[0].id;
    list[0].nextRunAt = new Date(Date.now() - 1000).toISOString();
    fs.writeFileSync(sp, JSON.stringify(list, null, 2), 'utf8');
    const done = await poll(() => executeDashboard(`window.indexguardDesktop.scheduleList()`).then((items) => items[0] && items[0].lastStatus === 'ok' && items[0].lastReportBase ? items[0] : null), 20000, 'auto tick run');
    assert(done.id === persistedTaskId && done.lastStatus === 'ok', `auto tick status mismatch ${JSON.stringify(done)}`);
    assert(listFiles(reportDir, '.pdf').length > beforePdf, 'auto tick should export PDF');
  });

  await runTest(results, '跨进程重启后定时任务从磁盘恢复', async () => {
    assert(!!persistedTaskId, 'need persisted task from previous test');
    const probe = spawnSync(process.execPath, [path.join(__dirname, 'restart-probe.js')], {
      env: {
        ...process.env,
        INDEXGUARD_REPORT_DIR: reportDir,
        INDEXGUARD_SMOKE: '1',
        INDEXGUARD_SCHEDULE_TICK_MS: '600000',
        INDEXGUARD_SCHEDULE_FIRST_TICK_MS: '600000',
      },
      encoding: 'utf8',
      timeout: 30000,
    });
    const stdout = String(probe.stdout || '');
    assert(probe.status === 0, `restart probe exit ${probe.status}: ${probe.stderr || stdout}`);
    const line = stdout.split(/\r?\n/).find((x) => x.startsWith('RESTART_PROBE='));
    assert(!!line, `restart probe output missing: ${stdout}`);
    const data = JSON.parse(line.slice('RESTART_PROBE='.length));
    assert(data.ok && data.tasks === 1 && data.ids.includes(persistedTaskId) && data.status.includes('ok'), `restart data mismatch ${JSON.stringify(data)}`);
  });

  // ---------- Summary ----------
  const failed = results.filter((r) => !r.ok);
  console.log('ACCEPTANCE=' + JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, failures: failed.map((f) => ({ name: f.name, error: String(f.error).split('\n')[0] })) }));
  for (const cleanup of cleanups.reverse()) {
    try { await cleanup(); } catch (e) {}
  }
  try { if (coreWin && !coreWin.isDestroyed()) coreWin.destroy(); } catch (e) {}
  try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch (e) {}
  await app.quit();
  process.exit(failed.length ? 1 : 0);
});
