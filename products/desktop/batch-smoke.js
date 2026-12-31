'use strict';

const { app } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const batch = require('./lib/batch');
const { discoverSiteUrls } = require('./lib/site-crawler');
const scheduler = require('./lib/scheduler');

app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

function page(title, description, body, links = []) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="__SELF__"></head><body><h1>${title}</h1>${body}${links.map((l) => `<a href="${l}">${l}</a>`).join(' ')}</body></html>`;
}

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const base = `http://127.0.0.1:${server.address().port}`;
      const send = (status, type, body) => { res.writeHead(status, { 'content-type': type }); res.end(body); };
      const html = (status, title, description, body, links) => send(status, 'text/html; charset=utf-8', page(title, description, body, links).replace('__SELF__', base + req.url));
      if (req.url === '/robots.txt') return send(200, 'text/plain', `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`);
      if (req.url === '/sitemap.xml') return send(200, 'application/xml', `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${base}/</loc><lastmod>2026-12-30</lastmod></url><url><loc>${base}/about</loc><lastmod>2026-12-30</lastmod></url><url><loc>${base}/guide</loc><lastmod>2026-12-30</lastmod></url></urlset>`);
      if (req.url === '/') {
        const longBody = 'IndexGuard local audit test page with enough words for thin page detection. '.repeat(16) + '<p>This page links to the about page and contains a real canonical URL.</p>';
        return html(200, 'IndexGuard Test Home', 'Homepage description for the IndexGuard batch smoke test.', longBody, [`${base}/about`]);
      }
      if (req.url === '/about') return html(200, 'Duplicate Page Title', 'About description for the IndexGuard batch smoke test.', '<p>Short duplicate title page.</p>');
      if (req.url === '/guide') return html(200, 'Duplicate Page Title', 'Guide description for the IndexGuard batch smoke test.', '<p>Another short page with the same title.</p>');
      if (req.url === '/links-only') return html(200, 'Links Only Home', 'Links-only fallback page.', 'A short fallback page with a link.', [`${base}/links-child`]);
      if (req.url === '/links-child') return html(200, 'Links Only Child', 'Child page for links-only fallback.', '<p>Child page.</p>');
      return send(404, 'text/plain', 'not found');
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function startLinksServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const base = `http://127.0.0.1:${server.address().port}`;
      if (req.url === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(page('Links Only Home', 'Links only fallback home page.', '<p>Fallback page.</p>', [`${base}/child`]).replace('__SELF__', `${base}/`));
        return;
      }
      if (req.url === '/child') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(page('Links Only Child', 'Links only fallback child page.', '<p>Child page.</p>').replace('__SELF__', `${base}/child`));
        return;
      }
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

app.whenReady().then(async () => {
  const server = await startServer();
  const linksServer = await startLinksServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  const linksBase = `http://127.0.0.1:${linksServer.address().port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-batch-smoke-'));
  try {
    const discovery = await discoverSiteUrls(base + '/', 10);
    assert(discovery.source === 'sitemap', `expected sitemap source, got ${discovery.source}`);
    assert(discovery.urls.length === 3, `expected 3 urls, got ${discovery.urls.length}`);
    assert(discovery.sitemapUrlCount === 3 && discovery.sitemapLastmodCount === 3, 'sitemap counters mismatch');

    const linksOnly = await discoverSiteUrls(linksBase + '/', 10);
    assert(linksOnly.source === 'links', `expected links fallback, got ${linksOnly.source}`);
    assert(linksOnly.urls.length >= 2, `expected >=2 links-only urls, got ${linksOnly.urls.length}`);

    const results = await batch.runBatchScan(discovery.urls, { pageType: 'website', settleMs: 80, loadTimeoutMs: 15000, scanTimeoutMs: 15000 });
    assert(results.length === 3 && results.every((r) => r.ok), 'all 3 pages should scan successfully');

    const siteMetrics = batch.computeSiteMetrics(discovery.startUrl, results, discovery);
    assert(siteMetrics.site.maxDupTitlePages >= 2, `expected duplicate titles, got ${JSON.stringify(siteMetrics.site)}`);
    assert(siteMetrics.site.orphanShare > 0.1, `expected orphan share > 0.1, got ${JSON.stringify(siteMetrics.site)}`);
    assert(siteMetrics.site.thinShare > 0.1, `expected thin share > 0.1, got ${JSON.stringify(siteMetrics.site)}`);

    const siteEvaluation = await batch.evaluateSiteInWindow(siteMetrics);
    assert(siteEvaluation && !siteEvaluation.error, `site evaluation error: ${JSON.stringify(siteEvaluation)}`);
    const issueIds = (siteEvaluation.issues || []).map((i) => i.ruleId);
    assert(issueIds.includes('R-SEO-022'), `expected orphan rule, got ${issueIds.join(',')}`);
    assert(issueIds.includes('R-SEO-024'), `expected duplicate title rule, got ${issueIds.join(',')}`);
    assert(issueIds.includes('R-SEO-025'), `expected thin share rule, got ${issueIds.join(',')}`);
    assert(siteEvaluation.evaluated === 5, `expected 5 batch rules evaluated, got ${siteEvaluation.evaluated}`);

    batch.enrichWithHistory(results, dir);
    const report = batch.buildBatchReport({ startUrl: discovery.startUrl, source: discovery.source, discovery, results });
    report.siteEvaluation = siteEvaluation;
    assert(report.summary.ok === 3 && report.summary.total === 3, 'summary counts mismatch');
    assert(report.summary.totalIssues > 0, 'expected issues in batch report');

    const exported = await batch.exportBatchReport(report, dir, ['html', 'md', 'json', 'pdf']);
    for (const fmt of ['html', 'md', 'json', 'pdf']) {
      assert(exported.files[fmt] && fs.existsSync(exported.files[fmt]), `missing ${fmt} export`);
      assert(fs.statSync(exported.files[fmt]).size > 100, `${fmt} export too small`);
    }
    assert(fs.readFileSync(exported.files.pdf).subarray(0, 4).toString() === '%PDF', 'PDF magic header missing');
    assert(fs.readFileSync(exported.files.html, 'utf8').includes('批量站点体检报告'), 'HTML report title missing');
    assert(fs.readFileSync(exported.files.json, 'utf8').includes('R-SEO-024'), 'JSON report should contain site issue');

    // Second pass against the saved history should produce deltas rather than first-scan state.
    batch.enrichWithHistory(results, dir);
    const report2 = batch.buildBatchReport({ startUrl: discovery.startUrl, source: discovery.source, discovery, results });
    assert(report2.pages.every((p) => p.delta && typeof p.delta.scoreDelta === 'number'), 'second pass should have delta against history');

    const task = scheduler.normalizeTask({ kind: 'site', startUrl: discovery.startUrl, intervalMinutes: 60 }, 1000);
    assert(task.intervalMinutes === 60 && task.nextRunAt === new Date(1000 + 60 * 60 * 1000).toISOString(), 'schedule normalize failed');
    assert(!scheduler.isDue(task, 2000), 'task should not be due before nextRunAt');
    assert(scheduler.isDue(task, 1000 + 60 * 60 * 1000 + 1), 'task should be due after nextRunAt');
    const ran = scheduler.markRun(task, { ok: true, reportBase: 'base-1' }, 5000);
    assert(ran.lastStatus === 'ok' && ran.lastReportBase === 'base-1' && ran.lastRunAt === new Date(5000).toISOString(), 'schedule markRun failed');

    console.log('BATCH_SMOKE=' + JSON.stringify({
      ok: true,
      pages: report.summary.ok,
      avgScore: report.summary.avgScore,
      issues: report.summary.totalIssues,
      siteIssues: issueIds,
      exports: Object.fromEntries(Object.entries(exported.files).map(([k, v]) => [k, fs.statSync(v).size])),
      deltas: report2.pages.map((p) => ({ url: p.url, delta: p.delta.scoreDelta })),
    }));
    server.close();
    linksServer.close();
    fs.rmSync(dir, { recursive: true, force: true });
    await app.quit();
    process.exit(0);
  } catch (error) {
    console.error('BATCH_SMOKE_ERR=' + (error && error.stack || error));
    try { server.close(); } catch (e) {}
    try { linksServer.close(); } catch (e) {}
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
    await app.quit();
    process.exit(1);
  }
});
