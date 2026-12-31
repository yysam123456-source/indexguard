'use strict';

/**
 * IndexGuard Studio UX 全量验收（P0/P1/P2）
 * - 新用户引导 / 模式页签 / 阈值分组搜索自动保存 / 批量解析与 txt-csv 导入
 * - 批量进度条 ETA、结果筛选排序展开、跨页高频问题、导出格式选择与可点开报告
 * - 失败页重试与报告合并
 * - 定时任务卡片倒计时、运行历史、编辑 URL/页数/阈值
 * - 品牌实时预览与重置
 * - 配置与历史备份导出/导入
 * - 单页自动注入并自动扫描、快捷键
 */

const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const reportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-ux-'));
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-ux-userdata-'));
app.setPath('userData', userDataDir);
process.env.INDEXGUARD_SMOKE = '1';
process.env.INDEXGUARD_REPORT_DIR = reportDir;
process.env.INDEXGUARD_SCHEDULE_TICK_MS = '600000';
process.env.INDEXGUARD_SCHEDULE_FIRST_TICK_MS = '600000';
app.disableHardwareAcceleration();

const batch = require('./lib/batch');
require('./main.js');
app.on('window-all-closed', () => {});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanups = [];
let dashboard = null;

function assert(cond, msg) { if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`); }
function wordy(seed, n = 80) { return Array.from({ length: n }, (_, i) => `${seed}${i % 9}`).join(' '); }
function pageHtml({ title = 'UX Page', desc = 'A page used by UX tests.', canonical = '', body = '' } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><meta name="description" content="${desc}">${canonical ? `<link rel="canonical" href="${canonical}">` : ''}</head><body><h1>UX</h1>${body}</body></html>`;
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
    await sleep(120);
  }
  throw new Error(`POLL TIMEOUT: ${label}${lastError ? ` (${lastError.message || lastError})` : ''}`);
}
async function executeDashboard(js) { return dashboard.webContents.executeJavaScript(js, true); }
async function runTest(results, name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log(`PASS ${name}`); }
  catch (error) { results.push({ name, ok: false, error: String(error && error.stack || error) }); console.error(`FAIL ${name}: ${error && error.message || error}`); }
}

app.whenReady().then(async () => {
  const results = [];
  cleanups.push(() => { try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {} });
  cleanups.push(() => { try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch (e) {} });

  // Main content server: short pages => recurring R-SEO-013 across pages.
  const server = await startServer((req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    const pathname = new URL(req.url, base).pathname;
    if (pathname === '/robots.txt' || pathname === '/sitemap.xml') return send(res, 404, 'text/plain', 'missing');
    if (pathname === '/') return send(res, 200, 'text/html; charset=utf-8', pageHtml({ title: 'Home UX', canonical: `${base}/`, body: '<p>short home page</p>' }));
    if (pathname === '/a') return send(res, 200, 'text/html; charset=utf-8', pageHtml({ title: 'Alpha UX', canonical: `${base}/a`, body: '<p>short alpha page</p>' }));
    if (pathname === '/b') return send(res, 200, 'text/html; charset=utf-8', pageHtml({ title: 'Beta UX', canonical: `${base}/b`, body: '<p>short beta page</p>' }));
    return send(res, 404, 'text/plain', 'not found');
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  // Flaky recovery: first two requests drop, third succeeds.
  let recoverHits = 0;
  const serverRecover = await startServer((req, res) => {
    const b = `http://127.0.0.1:${serverRecover.address().port}`;
    if (new URL(req.url, b).pathname !== '/recover') return send(res, 404, 'text/plain', 'not found');
    recoverHits += 1;
    if (recoverHits <= 2) { res.destroy(); return; }
    send(res, 200, 'text/html; charset=utf-8', pageHtml({ title: 'Recovered', canonical: `${b}/recover`, body: '<p>recovered after manual retry</p>' }));
  });
  const baseRecover = `http://127.0.0.1:${serverRecover.address().port}`;

  // Slow server for Esc cancel
  const slowHits = { n: 0 };
  const serverSlow = await startServer((req, res) => {
    const b = `http://127.0.0.1:${serverSlow.address().port}`;
    const pathname = new URL(req.url, b).pathname;
    slowHits.n += 1;
    setTimeout(() => send(res, 200, 'text/html; charset=utf-8', pageHtml({ title: `Slow ${pathname}`, desc: 'slow.', canonical: `${b}${pathname}`, body: `<p>${wordy('slow', 190)}</p>` })), 1400);
  });
  const baseSlow = `http://127.0.0.1:${serverSlow.address().port}`;

  dashboard = await poll(() => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.getTitle() === 'IndexGuard Studio'), 10000, 'dashboard window');
  await poll(() => dashboard.webContents.executeJavaScript(`!!window.indexguardDesktop && document.getElementById('version') && document.getElementById('version').textContent !== 'loading…'`, true).catch(() => false), 10000, 'dashboard ready');
  await poll(() => executeDashboard(`document.querySelectorAll('[data-page-threshold]').length >= 40`), 10000, 'threshold fields ready');

  await runTest(results, 'UX-引导与模式页签：首次引导可关闭、三种模式切换显示正确', async () => {
    const init = await executeDashboard(`(function(){
      var ob = document.getElementById('onboarding');
      var tabs = Array.from(document.querySelectorAll('.mode-tab')).map(function(t){return t.textContent;});
      return { onboardingVisible: getComputedStyle(ob).display !== 'none', tabs: tabs, singleVisible: document.getElementById('singlePanel').style.display !== 'none', workflowHidden: document.getElementById('workflowPanel').style.display === 'none' };
    })()`);
    assert(init.onboardingVisible, 'onboarding should be visible on first launch');
    assert(init.tabs.length === 3 && init.tabs.join('|').includes('单页体检') && init.tabs.join('|').includes('批量 URL') && init.tabs.join('|').includes('整站扫描'), `mode tabs mismatch: ${init.tabs}`);
    assert(init.singleVisible && init.workflowHidden, 'single mode default visibility mismatch');
    await executeDashboard(`(function(){ document.getElementById('sampleSiteBtn').click(); return true; })()`);
    const afterSample = await executeDashboard(`(function(){ return { url: document.getElementById('url').value, obHidden: getComputedStyle(document.getElementById('onboarding')).display === 'none', stored: localStorage.getItem('indexguard.onboarding.v1'), active: document.querySelector('.mode-tab.active').getAttribute('data-mode') }; })()`);
    assert(afterSample.url === 'https://example.com/' && afterSample.obHidden && afterSample.stored && afterSample.active === 'single', `sample button mismatch: ${JSON.stringify(afterSample)}`);
    const batchView = await executeDashboard(`(function(){
      document.querySelector('.mode-tab[data-mode="batch"]').click();
      return { single: document.getElementById('singlePanel').style.display, workflow: document.getElementById('workflowPanel').style.display, batchBlock: document.getElementById('batchInputBlock').style.display, siteBlock: document.getElementById('siteInputBlock').style.display, batchBtn: document.getElementById('batchBtn').style.display === '', siteBtn: document.getElementById('siteBtn').style.display === 'none' };
    })()`);
    assert(batchView.single === 'none' && batchView.workflow === '' && batchView.batchBlock === '' && batchView.siteBlock === 'none' && batchView.batchBtn && batchView.siteBtn, `batch mode visibility mismatch: ${JSON.stringify(batchView)}`);
    const siteView = await executeDashboard(`(function(){
      document.querySelector('.mode-tab[data-mode="site"]').click();
      return { batchBlock: document.getElementById('batchInputBlock').style.display === 'none', siteBlock: document.getElementById('siteInputBlock').style.display === '', siteBtn: document.getElementById('siteBtn').style.display === '', batchBtn: document.getElementById('batchBtn').style.display === 'none' };
    })()`);
    assert(siteView.batchBlock && siteView.siteBlock && siteView.siteBtn && siteView.batchBtn, `site mode visibility mismatch: ${JSON.stringify(siteView)}`);
    await executeDashboard(`document.querySelector('.mode-tab[data-mode="single"]').click(); true`);
  });

  await runTest(results, 'UX-页面阈值：按组渲染、搜索过滤、自动保存与恢复默认', async () => {
    const init = await executeDashboard(`(function(){ return { total: document.querySelectorAll('[data-page-threshold]').length, groups: document.querySelectorAll('#pageThresholdFields .th-group').length, pill: document.getElementById('pageThresholdModified').textContent }; })()`);
    assert(init.groups >= 5 && init.total >= 40, `threshold groups mismatch: ${JSON.stringify(init)}`);
    assert(init.pill.includes('已修改 0 项') && init.pill.includes('自动保存'), `threshold pill mismatch: ${init.pill}`);
    await executeDashboard(`(function(){ var s=document.getElementById('pageThresholdSearch'); s.value='seo.'; s.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    const filtered = await executeDashboard(`(function(){ var items=Array.from(document.querySelectorAll('#pageThresholdFields .th-item')); return { shown: items.filter(function(x){return !x.classList.contains('hidden');}).length, hidden: items.filter(function(x){return x.classList.contains('hidden');}).length, visibleGroups: Array.from(document.querySelectorAll('#pageThresholdFields .th-group')).filter(function(g){return !g.classList.contains('hidden');}).length }; })()`);
    assert(filtered.shown > 0 && filtered.hidden > 0 && filtered.visibleGroups >= 1, `threshold search mismatch: ${JSON.stringify(filtered)}`);
    await executeDashboard(`(function(){ var s=document.getElementById('pageThresholdSearch'); s.value='zzzz-no-such-threshold'; s.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    const none = await executeDashboard(`(function(){ return Array.from(document.querySelectorAll('#pageThresholdFields .th-group')).filter(function(g){return !g.classList.contains('hidden');}).length; })()`);
    assert(none === 0, `no-match search should hide all groups: ${none}`);
    await executeDashboard(`(function(){ var s=document.getElementById('pageThresholdSearch'); s.value=''; s.dispatchEvent(new Event('input',{bubbles:true})); var el=document.querySelector('[data-page-threshold="seo.thinWordsLatin"]'); el.value='123'; el.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    const mod = await executeDashboard(`(function(){ return { modified: document.querySelector('[data-page-threshold="seo.thinWordsLatin"]').closest('.th-item').classList.contains('modified'), pill: document.getElementById('pageThresholdModified').textContent }; })()`);
    assert(mod.modified && mod.pill.includes('已修改 1 项'), `threshold modified state mismatch: ${JSON.stringify(mod)}`);
    await poll(() => executeDashboard(`(function(){ var stored=localStorage.getItem('indexguard.pageThresholds.v1')||''; return stored.includes('123') && document.getElementById('pageThresholdStatus').textContent.includes('已自动保存'); })()`), 4000, 'page threshold autosave');
    await executeDashboard(`document.getElementById('resetPageThresholdsBtn').click(); true`);
    const reset = await executeDashboard(`(function(){ return { val: document.querySelector('[data-page-threshold="seo.thinWordsLatin"]').value, stored: localStorage.getItem('indexguard.pageThresholds.v1'), pill: document.getElementById('pageThresholdModified').textContent, status: document.getElementById('pageThresholdStatus').textContent }; })()`);
    assert(reset.val === '' && reset.stored === null && reset.pill.includes('已修改 0 项') && reset.status.includes('已恢复默认'), `page threshold reset mismatch: ${JSON.stringify(reset)}`);
  });

  await runTest(results, 'UX-站点阈值自动保存与手动清空', async () => {
    await executeDashboard(`(function(){ var el=document.querySelector('[data-site-threshold]'); el.value='77'; el.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    const saved = await executeDashboard(`(function(){ return { stored: localStorage.getItem('indexguard.siteThresholds.v1')||'', text: document.getElementById('siteThresholdModified').textContent }; })()`);
    assert(saved.stored.includes('77') && saved.text.includes('已修改 1 项'), `site threshold autosave mismatch: ${JSON.stringify(saved)}`);
    await executeDashboard(`document.getElementById('resetSiteThresholdsBtn').click(); true`);
    const cleared = await executeDashboard(`(function(){ return { val: document.querySelector('[data-site-threshold]').value, stored: localStorage.getItem('indexguard.siteThresholds.v1'), text: document.getElementById('siteThresholdModified').textContent }; })()`);
    assert(cleared.val === '' && cleared.stored === null && cleared.text.includes('默认值'), `site threshold reset mismatch: ${JSON.stringify(cleared)}`);
  });

  await runTest(results, 'UX-批量输入：实时校验统计与 txt/csv 文件导入', async () => {
    await executeDashboard(`document.querySelector('.mode-tab[data-mode="batch"]').click(); true`);
    await executeDashboard(`(function(){
      var t=document.getElementById('batchUrls');
      t.value=${JSON.stringify(`${base}/\n${base}/a\n${base}/\nnot a url at all\n`)};
      t.dispatchEvent(new Event('input',{bubbles:true}));
      return true;
    })()`);
    const hint = await executeDashboard(`document.getElementById('batchParseHint').textContent`);
    assert(hint.includes('有效 2 条') && hint.includes('重复 1 条') && hint.includes('无效 1 条'), `batch parse hint mismatch: ${hint}`);
    const imported = await executeDashboard(`(function(){
      try {
        var dt = new DataTransfer();
        dt.items.add(new File(['url,note\\n${base}/b,beta\\n' + '${base}/b,dup\\n'], 'sites.csv', { type:'text/csv' }));
        var input=document.getElementById('batchFileInput');
        input.files = dt.files;
        input.dispatchEvent(new Event('change',{bubbles:true}));
        return true;
      } catch(e) { return String(e && e.message || e); }
    })()`);
    assert(imported === true, `file import dispatch failed: ${imported}`);
    await poll(() => executeDashboard(`document.getElementById('batchUrls').value.includes(${JSON.stringify(`${base}/b`)})`), 3000, 'batch csv import appended');
    const hint2 = await executeDashboard(`document.getElementById('batchParseHint').textContent`);
    assert(hint2.includes('重复 2 条'), `imported duplicate count mismatch: ${hint2}`);
  });

  await runTest(results, 'UX-批量进度：进度条/ETA 完成态、结果筛选排序展开与跨页高频问题', async () => {
    await executeDashboard(`(function(){ var t=document.getElementById('batchUrls'); t.value=${JSON.stringify(`${base}/\n${base}/a`)}; t.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('batchBtn').click(); return true; })()`);
    await poll(() => executeDashboard(`(function(){ var s=document.getElementById('batchStatus').textContent; return s.includes('批量扫描完成') && document.getElementById('statPages').textContent === '2/2' && !document.getElementById('batchBtn').disabled; })()`), 30000, 'batch complete');
    const progress = await executeDashboard(`(function(){ var wrap=document.getElementById('progressWrap'); var bar=document.getElementById('progressBar'); return { hidden: wrap.hidden, now: bar.getAttribute('aria-valuenow'), meta: document.getElementById('progressMeta').textContent }; })()`);
    assert(progress.hidden === false && progress.now === '100' && (progress.meta.includes('已完成 2/2') || progress.meta.includes('已用')), `progress state mismatch: ${JSON.stringify(progress)}`);
    const agg = await executeDashboard(`(function(){ var box=document.getElementById('ruleAgg'); return { hidden: box.hidden, text: box.textContent }; })()`);
    assert(agg.hidden === false && agg.text.includes('跨页高频问题') && agg.text.includes('R-SEO-013'), `rule aggregation mismatch: ${JSON.stringify(agg)}`);
    const controls = await executeDashboard(`(function(){ return { hidden: document.getElementById('resultsControls').hidden, rows: document.querySelectorAll('#resultsBody tr').length, count: document.getElementById('resultCount').textContent }; })()`);
    assert(controls.hidden === false && controls.rows === 2 && controls.count.includes('2 / 2'), `results controls mismatch: ${JSON.stringify(controls)}`);
    // search no match -> empty message row; restore
    await executeDashboard(`(function(){ var s=document.getElementById('resultSearch'); s.value='zzzz-no-match'; s.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    const empty = await executeDashboard(`(function(){ return { rows: document.querySelectorAll('#resultsBody tr').length, text: document.getElementById('resultsBody').textContent }; })()`);
    assert(empty.rows === 1 && empty.text.includes('没有符合筛选条件'), `search empty mismatch: ${JSON.stringify(empty)}`);
    await executeDashboard(`(function(){ var s=document.getElementById('resultSearch'); s.value=''; s.dispatchEvent(new Event('input',{bubbles:true})); var f=document.getElementById('resultFilter'); f.value='failed'; f.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    const failedFilter = await executeDashboard(`document.querySelectorAll('#resultsBody tr').length`);
    assert(failedFilter === 1, `failed filter should show empty row: ${failedFilter}`);
    await executeDashboard(`(function(){ var f=document.getElementById('resultFilter'); f.value='all'; f.dispatchEvent(new Event('change',{bubbles:true})); var s=document.getElementById('resultSort'); s.value='url'; s.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    const sorted = await executeDashboard(`(function(){ var rows=Array.from(document.querySelectorAll('#resultsBody tr')); return rows.map(function(r){return r.querySelector('td.url').textContent;}); })()`);
    assert(sorted.length === 2 && sorted[0].endsWith('/') && sorted[1].endsWith('/a'), `sort by url mismatch: ${JSON.stringify(sorted)}`);
    // expand / collapse
    await executeDashboard(`(function(){ var b=Array.from(document.querySelectorAll('#resultsBody button')).find(function(x){return x.textContent==='展开';}); b.click(); return true; })()`);
    const expanded = await executeDashboard(`(function(){ return { rows: document.querySelectorAll('#resultsBody tr').length, detail: (document.querySelector('.detail-row')||{}).textContent||'' }; })()`);
    assert(expanded.rows === 3 && expanded.detail.includes('证据：'), `expand detail mismatch: ${JSON.stringify(expanded)}`);
    await executeDashboard(`(function(){ var b=Array.from(document.querySelectorAll('#resultsBody button')).find(function(x){return x.textContent==='收起';}); b.click(); return true; })()`);
    const collapsed = await executeDashboard(`document.querySelectorAll('#resultsBody tr').length`);
    assert(collapsed === 2, `collapse rows mismatch: ${collapsed}`);
  });

  await runTest(results, 'UX-导出：格式勾选、可点开报告入口与 JSON topIssues', async () => {
    await executeDashboard(`(function(){ document.getElementById('exportFmtMd').checked=false; document.getElementById('exportFmtPdf').checked=false; document.getElementById('exportAllBtn').click(); return true; })()`);
    await poll(() => executeDashboard(`(function(){ var t=document.getElementById('exportFiles').textContent; return t.includes('已导出') && document.getElementById('batchStatus').textContent.includes('报告导出完成'); })()`), 15000, 'export selected formats');
    const filesText = await executeDashboard(`document.getElementById('exportFiles').textContent`);
    assert(filesText.includes('打开 HTML') && filesText.includes('打开 JSON') && !filesText.includes('打开 MD') && !filesText.includes('打开 PDF'), `export format selection mismatch: ${filesText}`);
    const jsonFiles = fs.readdirSync(reportDir).filter((f) => /^indexguard-batch-.*\.json$/.test(f)).map((f) => ({ f, m: fs.statSync(path.join(reportDir, f)).mtimeMs })).sort((a, b) => b.m - a.m);
    assert(jsonFiles.length > 0, 'json report not found in reportDir');
    const report = JSON.parse(fs.readFileSync(path.join(reportDir, jsonFiles[0].f), 'utf8'));
    assert(Array.isArray(report.topIssues) && report.topIssues.length > 0 && report.topIssues.some((i) => i.ruleId === 'R-SEO-013' && i.count === 2), `json topIssues mismatch: ${JSON.stringify(report.topIssues)}`);
    const htmlFiles = fs.readdirSync(reportDir).filter((f) => /^indexguard-batch-.*\.html$/.test(f));
    assert(htmlFiles.length > 0, 'html report not found');
    const latestHtml = htmlFiles.map((f) => ({ f, m: fs.statSync(path.join(reportDir, f)).mtimeMs })).sort((a, b) => b.m - a.m)[0].f;
    const html = fs.readFileSync(path.join(reportDir, latestHtml), 'utf8');
    assert(html.includes('跨页高频问题') && html.includes('R-SEO-013'), 'HTML report missing recurring issues section');
    const mdDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-ux-md-'));
    cleanups.push(() => { try { fs.rmSync(mdDir, { recursive: true, force: true }); } catch (e) {} });
    const mdOut = await batch.exportBatchReport(report, mdDir, ['md']);
    const md = fs.readFileSync(mdOut.files.md, 'utf8');
    assert(md.includes('跨页高频问题') && md.includes('R-SEO-013'), 'Markdown report missing recurring issues section');
    const badOpen = await executeDashboard(`window.indexguardDesktop.openReport('../evil','html')`);
    assert(badOpen && badOpen.ok === false, `openReport path traversal should fail: ${JSON.stringify(badOpen)}`);
    const missingOpen = await executeDashboard(`window.indexguardDesktop.openReport('indexguard-batch-does-not-exist','html')`);
    assert(missingOpen && missingOpen.ok === false && String(missingOpen.error).includes('不存在'), `openReport missing should fail: ${JSON.stringify(missingOpen)}`);
  });

  await runTest(results, 'UX-失败重试：仅重试失败页并与原报告合并', async () => {
    await executeDashboard(`(function(){ var t=document.getElementById('batchUrls'); t.value=${JSON.stringify(`${base}/a\n${baseRecover}/recover`)}; t.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('batchBtn').click(); return true; })()`);
    await poll(() => executeDashboard(`(function(){ return document.getElementById('statPages').textContent === '1/2' && !document.getElementById('batchBtn').disabled && document.getElementById('statFailed').textContent === '1'; })()`), 40000, 'batch with one failed page');
    const retryState = await executeDashboard(`(function(){ var b=document.getElementById('retryFailedBtn'); return { disabled: b.disabled, text: b.textContent }; })()`);
    assert(retryState.disabled === false && retryState.text.includes('1'), `retry button state mismatch: ${JSON.stringify(retryState)}`);
    await executeDashboard(`document.getElementById('retryFailedBtn').click(); true`);
    await poll(() => executeDashboard(`(function(){ var s=document.getElementById('batchStatus').textContent; return s.includes('失败重试完成') && document.getElementById('statPages').textContent === '2/2' && document.getElementById('retryFailedBtn').disabled === true; })()`), 40000, 'retry failed merge');
    const after = await executeDashboard(`(function(){ return { pages: document.getElementById('statPages').textContent, failed: document.getElementById('statFailed').textContent, rows: document.querySelectorAll('#resultsBody tr').length, retryDisabled: document.getElementById('retryFailedBtn').disabled, status: document.getElementById('batchStatus').textContent }; })()`);
    assert(after.pages === '2/2' && after.failed === '0' && after.rows === 2 && after.retryDisabled === true, `retry merge mismatch: ${JSON.stringify(after)}`);
  });

  await runTest(results, 'UX-品牌：实时预览、非法提示、保存与恢复默认', async () => {
    await executeDashboard(`(function(){
      var set=function(id,v){ var el=document.getElementById(id); el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); };
      set('brandName','PreviewCo'); set('brandTitle','预览标题'); set('brandColor','#abcdef'); set('brandLogo','ftp://bad-logo'); set('brandFooter','预览页脚');
      return true;
    })()`);
    const preview = await executeDashboard(`(function(){ return { name: document.getElementById('brandPreviewName').textContent, title: document.getElementById('brandPreviewTitle').textContent, footer: document.getElementById('brandPreviewFooter').textContent, hint: document.getElementById('brandPreviewHint').textContent, color: document.getElementById('brandPreview').style.borderColor }; })()`);
    assert(preview.name === 'PreviewCo' && preview.title === '预览标题' && preview.footer === '预览页脚' && preview.hint.includes('Logo URL'), `brand preview mismatch: ${JSON.stringify(preview)}`);
    await executeDashboard(`(function(){ var el=document.getElementById('brandLogo'); el.value='https://example.com/logo.png'; el.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('saveBrandingBtn').click(); return true; })()`);
    await poll(() => executeDashboard(`document.getElementById('brandingStatus').textContent.includes('已保存品牌')`), 5000, 'branding save preview');
    const saved = await executeDashboard(`window.indexguardDesktop.brandingGet()`);
    assert(saved.brandName === 'PreviewCo' && saved.color === '#abcdef' && saved.logoUrl === 'https://example.com/logo.png', `brand save mismatch: ${JSON.stringify(saved)}`);
    await executeDashboard(`document.getElementById('resetBrandingBtn').click(); true`);
    await poll(() => executeDashboard(`document.getElementById('brandingStatus').textContent.includes('已恢复默认')`), 5000, 'branding reset');
    const reset = await executeDashboard(`(function(){ return { name: document.getElementById('brandName').value, preview: document.getElementById('brandPreviewName').textContent }; })()`);
    const brandAfter = await executeDashboard(`window.indexguardDesktop.brandingGet()`);
    assert(reset.name === 'IndexGuard Studio' && reset.preview === 'IndexGuard Studio' && brandAfter.brandName === 'IndexGuard Studio' && brandAfter.color === '#0f172a', `brand reset mismatch: ${JSON.stringify({ reset, brandAfter })}`);
  });

  await runTest(results, 'UX-定时任务：倒计时/历史/编辑 URL 页数阈值/最近报告', async () => {
    const added = await executeDashboard(`window.indexguardDesktop.scheduleAdd({ kind:'site', startUrl:${JSON.stringify(`${base}/`)}, intervalMinutes:30, maxPages:10, pageType:'website' })`);
    assert(added && added.ok, `schedule add failed: ${JSON.stringify(added)}`);
    await poll(() => executeDashboard(`document.getElementById('scheduleList').textContent.includes('每 30 分钟')`), 5000, 'schedule card rendered');
    const card = await executeDashboard(`(function(){
      var list=document.getElementById('scheduleList');
      var firstBtn=list.querySelector('button');
      var cd=list.querySelector('[data-countdown]');
      var edit=list.querySelector('details.task-edit');
      return { text: list.textContent, countdown: cd ? cd.textContent : '', firstBtn: firstBtn ? firstBtn.textContent : '', hasEdit: !!edit, editBeforeActions: edit ? !!(list.querySelector('.schedule-actions').compareDocumentPosition(edit) & Node.DOCUMENT_POSITION_FOLLOWING) : false };
    })()`);
    assert(card.text.includes('已启用') && card.countdown.includes('分钟') && card.firstBtn === '立即运行' && card.hasEdit, `schedule card mismatch: ${JSON.stringify(card)}`);
    // edit URL / maxPages / threshold + sync page thresholds
    await executeDashboard(`(function(){
      var edit=document.querySelector('#scheduleList details.task-edit'); edit.open=true;
      var url=edit.querySelector('[data-task-url]'); url.value=${JSON.stringify(`${base}/a`)};
      var max=edit.querySelector('[data-task-max]'); max.value='7';
      var th=edit.querySelector('[data-task-site-th]'); th.value='3';
      var use=edit.querySelector('[data-task-use-page]'); use.checked=true;
      var save=Array.from(edit.querySelectorAll('button')).find(function(b){return b.textContent==='保存任务配置';}); save.click();
      return true;
    })()`);
    await poll(() => executeDashboard(`window.indexguardDesktop.scheduleList().then(function(items){ var t=items.find(function(x){return x.kind==='site';}); return t && t.maxPages===7 && t.startUrl===${JSON.stringify(`${base}/a`)} && t.thresholdOverrides && t.thresholdOverrides['seo.sitemapMinUrlsForLastmod']===3; })`), 5000, 'schedule edit persisted');
    const edited = await executeDashboard(`window.indexguardDesktop.scheduleList().then(function(items){ return items.find(function(x){return x.kind==='site';}); })`);
    const badUpdate = await executeDashboard(`window.indexguardDesktop.scheduleUpdate({ id:${JSON.stringify(added.task.id)}, startUrl:'   ' })`);
    assert(badUpdate && badUpdate.ok === false, `empty startUrl update should fail: ${JSON.stringify(badUpdate)}`);
    // run now via UI button and check history + open report button
    await executeDashboard(`(function(){ var b=Array.from(document.querySelectorAll('#scheduleList button')).find(function(x){return x.textContent==='立即运行';}); b.click(); return true; })()`);
    await poll(() => executeDashboard(`document.getElementById('scheduleStatus').textContent.includes('运行完成')`), 40000, 'schedule run now');
    await poll(() => executeDashboard(`document.getElementById('scheduleList').textContent.includes('最近运行')`), 5000, 'schedule history rendered');
    const afterRun = await executeDashboard(`(function(){ var list=document.getElementById('scheduleList'); return { text: list.textContent, openBtn: Array.from(list.querySelectorAll('button')).some(function(x){return x.textContent==='打开最近报告';}) }; })()`);
    assert(afterRun.text.includes('最近运行') && afterRun.openBtn && afterRun.text.includes('状态：成功'), `schedule run card mismatch: ${JSON.stringify(afterRun)}`);
    const listAfter = await executeDashboard(`window.indexguardDesktop.scheduleList()`);
    const task = listAfter.find((t) => t.id === added.task.id);
    assert(task.lastReportBase && Array.isArray(task.runHistory) && task.runHistory.length >= 1 && task.runHistory[task.runHistory.length - 1].status === 'ok', `task run history mismatch: ${JSON.stringify({ base: task.lastReportBase, history: task.runHistory })}`);
    assert(fs.existsSync(path.join(reportDir, `${task.lastReportBase}.html`)), 'last report html missing on disk');
  });

  await runTest(results, 'UX-备份：导出配置/历史并导入往返', async () => {
    const backupFile = path.join(os.tmpdir(), `ig-ux-backup-${Date.now()}.json`);
    cleanups.push(() => { try { fs.rmSync(backupFile, { force: true }); } catch (e) {} });
    const exported = await executeDashboard(`window.indexguardDesktop.backupExport({ filePath:${JSON.stringify(backupFile)}, localSettings:{ siteThresholds:{ 'seo.crawlDepthMax':2 }, pageThresholds:{ 'seo.thinWordsLatin':88 } } })`);
    assert(exported && exported.ok && exported.filePath === backupFile, `backup export failed: ${JSON.stringify(exported)}`);
    assert(exported.summary.schedules >= 1 && exported.summary.siteThresholds === 1 && exported.summary.pageThresholds === 1 && exported.summary.historyUrls >= 1, `backup summary mismatch: ${JSON.stringify(exported.summary)}`);
    const data = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
    assert(data.schema === 'indexguard.desktop-backup/v1' && data.settings.siteThresholds['seo.crawlDepthMax'] === 2 && data.settings.pageThresholds['seo.thinWordsLatin'] === 88 && Array.isArray(data.schedules) && data.schedules.length >= 1 && data.history && typeof data.history === 'object', 'backup file content mismatch');
    await executeDashboard(`(function(){ localStorage.setItem('indexguard.siteThresholds.v1', JSON.stringify({ 'seo.crawlDepthMax': 9 })); localStorage.setItem('indexguard.pageThresholds.v1', JSON.stringify({ 'seo.thinWordsLatin': 999 })); return true; })()`);
    const imported = await executeDashboard(`window.indexguardDesktop.backupImport({ filePath:${JSON.stringify(backupFile)} })`);
    assert(imported && imported.ok && imported.branding.brandName === 'IndexGuard Studio' && imported.localSettings.siteThresholds['seo.crawlDepthMax'] === 2 && imported.schedules.length >= 1 && imported.historyUrls >= 1, `backup import mismatch: ${JSON.stringify(imported)}`);
    const badFile = path.join(os.tmpdir(), `ig-ux-badbackup-${Date.now()}.json`);
    cleanups.push(() => { try { fs.rmSync(badFile, { force: true }); } catch (e) {} });
    fs.writeFileSync(badFile, JSON.stringify({ schema: 'wrong/v0' }), 'utf8');
    const badImport = await executeDashboard(`window.indexguardDesktop.backupImport({ filePath:${JSON.stringify(badFile)} })`);
    assert(badImport && badImport.ok === false && String(badImport.error).includes('不是有效的'), `bad backup schema should fail: ${JSON.stringify(badImport)}`);
  });

  await runTest(results, 'UX-单页自动扫描：openAudit 自动打开面板并完成扫描，Ctrl/Cmd+Enter 触发', async () => {
    await executeDashboard(`document.querySelector('.mode-tab[data-mode="single"]').click(); true`);
    await executeDashboard(`(function(){ var el=document.getElementById('url'); el.value=${JSON.stringify(`${base}/`)}; el.focus(); el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',metaKey:true,bubbles:true})); return true; })()`);
    const auditWin = await poll(() => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w !== dashboard && w.getTitle().startsWith('IndexGuard ·')), 10000, 'audit window');
    try {
      await poll(() => auditWin.webContents.executeJavaScript(`(function(){ try { var s=window.__INDEXGUARD_LITE__ && window.__INDEXGUARD_LITE__.getState(); return !!(s && s.report && Array.isArray(s.report.issues)); } catch(e){ return false; } })()`, true).catch(() => false), 15000, 'auto scan finished');
      const state = await auditWin.webContents.executeJavaScript(`(function(){ var s=window.__INDEXGUARD_LITE__.getState(); return { issues: s.report.issues.length, score: s.report.score }; })()`, true);
      assert(typeof state.score === 'number' && state.issues >= 1, `auto scan report mismatch: ${JSON.stringify(state)}`);
      const status = await poll(() => executeDashboard(`document.getElementById('status').textContent`).then((t) => t.includes('已打开') && t.includes('自动') ? t : null), 5000, 'dashboard opened status');
      assert(status.includes('已自动打开面板并开始扫描'), `open status mismatch: ${status}`);
    } finally { if (!auditWin.isDestroyed()) auditWin.destroy(); }
  });

  await runTest(results, 'UX-取消与快捷键：Esc 触发取消当前批量扫描', async () => {
    await executeDashboard(`document.querySelector('.mode-tab[data-mode="batch"]').click(); true`);
    await executeDashboard(`(function(){ var t=document.getElementById('batchUrls'); t.value=${JSON.stringify(`${baseSlow}/s1\n${baseSlow}/s2`)}; t.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('batchBtn').click(); return true; })()`);
    await poll(() => executeDashboard(`document.getElementById('progressWrap').hidden === false && document.getElementById('batchStatus').textContent.includes('正在扫描')`), 10000, 'slow batch started');
    await executeDashboard(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); true`);
    await poll(() => executeDashboard(`(function(){ return document.getElementById('batchStatus').textContent.includes('取消') || document.getElementById('batchStatus').textContent.includes('已取消'); })()`), 15000, 'esc cancels batch');
    const afterCancel = await poll(() => executeDashboard(`(function(){ return document.getElementById('batchBtn').disabled ? null : { cancelDisabled: document.getElementById('cancelBatchBtn').disabled, status: document.getElementById('batchStatus').textContent }; })()`), 15000, 'batch busy cleared after cancel');
    assert(afterCancel.cancelDisabled === true && afterCancel.status.includes('取消'), `cancel state mismatch: ${JSON.stringify(afterCancel)}`);
    await executeDashboard(`window.indexguardDesktop.scheduleList().then(function(items){ return Promise.all(items.map(function(t){ return window.indexguardDesktop.scheduleRemove(t.id); })); })`);
    await poll(() => executeDashboard(`document.getElementById('scheduleList').textContent.includes('暂无定时任务')`), 5000, 'schedule cleanup');
  });

  const failed = results.filter((r) => !r.ok);
  console.log('UX_ACCEPTANCE=' + JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, failures: failed.map((f) => ({ name: f.name, error: String(f.error).split('\n')[0] })) }));
  for (const cleanup of cleanups.reverse()) { try { await cleanup(); } catch (e) {} }
  try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch (e) {}
  await app.quit();
  process.exit(failed.length ? 1 : 0);
});
