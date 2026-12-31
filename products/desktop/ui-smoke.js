'use strict';

const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const reportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-ui-smoke-'));
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-ui-smoke-user-'));
app.setPath('userData', userDataDir);
process.env.INDEXGUARD_SMOKE = '1';
process.env.INDEXGUARD_REPORT_DIR = reportDir;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function assert(condition, message) { if (!condition) throw new Error(`ASSERTION FAILED: ${message}`); }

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
      if (req.url === '/') return html(200, 'UI Smoke Home', 'UI smoke homepage.', 'Enough words for the home page to render a stable audit result in the desktop workflow. '.repeat(12), [`${base}/about`]);
      if (req.url === '/about') return html(200, 'Duplicate UI Title', 'UI smoke about page.', '<p>Short page.</p>');
      if (req.url === '/guide') return html(200, 'Duplicate UI Title', 'UI smoke guide page.', '<p>Short page.</p>');
      return send(404, 'text/plain', 'not found');
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function poll(fn, timeoutMs, label) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try { const value = await fn(); if (value) return value; } catch (e) {}
    await sleep(300);
  }
  throw new Error(`POLL TIMEOUT: ${label}`);
}

require('./main.js');
app.on('window-all-closed', () => {});

app.whenReady().then(async () => {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const dash = await poll(() => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed()), 8000, 'dashboard window');
    await poll(async () => {
      const ready = await dash.webContents.executeJavaScript(`!!window.indexguardDesktop && document.getElementById('version').textContent !== 'loading…'`, true);
      return ready;
    }, 8000, 'dashboard ready');

    // Site scan through the real renderer + preload + IPC path.
    await dash.webContents.executeJavaScript(`(function(){
      document.getElementById('siteUrl').value = ${JSON.stringify(base + '/')};
      document.getElementById('maxPages').value = '10';
      document.getElementById('siteBtn').click();
      return true;
    })()`, true);
    const afterSite = await poll(() => dash.webContents.executeJavaScript(`(function(){
      var t = document.getElementById('batchStatus').textContent;
      if (!t.includes('站点扫描完成') && !t.includes('失败')) return null;
      return { status: t, pages: document.getElementById('statPages').textContent, rows: document.getElementById('resultsBody').children.length, site: document.getElementById('siteEval').textContent };
    })()`, true), 30000, 'site scan UI');
    assert(afterSite.status.includes('站点扫描完成'), `site scan failed: ${afterSite.status}`);
    assert(afterSite.pages === '3/3' && afterSite.rows === 3, `unexpected page summary: ${JSON.stringify(afterSite)}`);
    assert(afterSite.site.includes('站点级规则：5/5'), `site evaluation row missing: ${afterSite.site}`);

    // Export HTML / MD / JSON / PDF through UI.
    await dash.webContents.executeJavaScript(`document.getElementById('exportAllBtn').click(); true`, true);
    const afterExport = await poll(() => dash.webContents.executeJavaScript(`(function(){
      var t = document.getElementById('batchStatus').textContent;
      var files = document.getElementById('exportFiles').textContent;
      if (!t.includes('报告导出完成') && !t.includes('导出失败')) return null;
      return { status: t, files: files };
    })()`, true), 30000, 'export UI');
    assert(afterExport.status.includes('报告导出完成'), `export failed: ${afterExport.status}`);
    for (const ext of ['.html', '.md', '.json', '.pdf']) {
      assert(fs.readdirSync(reportDir).some((f) => f.endsWith(ext)), `missing ${ext} in reportDir`);
    }

    // Create a schedule and run it immediately.
    await dash.webContents.executeJavaScript(`(function(){
      document.getElementById('intervalMinutes').value = '5';
      document.getElementById('scheduleAddBtn').click();
      return true;
    })()`, true);
    const tasks = await poll(() => dash.webContents.executeJavaScript(`(async function(){
      var list = await window.indexguardDesktop.scheduleList();
      return list.length === 1 ? list : null;
    })()`, true), 8000, 'schedule add');
    assert(tasks[0].kind === 'site' && tasks[0].intervalMinutes === 5, `unexpected task: ${JSON.stringify(tasks[0])}`);
    const beforeCount = fs.readdirSync(reportDir).filter((f) => f.endsWith('.pdf')).length;
    await dash.webContents.executeJavaScript(`(function(){
      var btn = Array.from(document.querySelectorAll('#scheduleList button')).find((b) => b.textContent === '立即运行');
      if (!btn) throw new Error('run-now button missing');
      btn.click();
      return true;
    })()`, true);
    const runResult = await poll(() => dash.webContents.executeJavaScript(`(function(){
      var t = document.getElementById('scheduleStatus').textContent;
      if (!t.includes('运行完成') && !t.includes('运行失败')) return null;
      return t;
    })()`, true), 30000, 'schedule run now');
    assert(runResult.includes('运行完成'), `schedule run failed: ${runResult}`);
    const afterTasks = await dash.webContents.executeJavaScript(`window.indexguardDesktop.scheduleList()`, true);
    assert(afterTasks[0].lastStatus === 'ok' && afterTasks[0].lastReportBase, `task not marked ok: ${JSON.stringify(afterTasks[0])}`);
    const afterCount = fs.readdirSync(reportDir).filter((f) => f.endsWith('.pdf')).length;
    assert(afterCount > beforeCount, 'schedule run should export a new PDF report');

    console.log('UI_SMOKE=' + JSON.stringify({ ok: true, pages: afterSite.pages, site: afterSite.site, scheduleStatus: afterTasks[0].lastStatus, reports: fs.readdirSync(reportDir).length }));
    server.close();
    fs.rmSync(reportDir, { recursive: true, force: true });
    fs.rmSync(userDataDir, { recursive: true, force: true });
    await app.quit();
    process.exit(0);
  } catch (error) {
    console.error('UI_SMOKE_ERR=' + (error && error.stack || error));
    try { server.close(); } catch (e) {}
    try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch (e) {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
    await app.quit();
    process.exit(1);
  }
});
