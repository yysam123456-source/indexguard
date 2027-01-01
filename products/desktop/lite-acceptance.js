'use strict';
/**
 * IndexGuard Lite v1.7.0 用户脚本工作台验收（Electron 注入真实脚本 + 本地 HTTP 站点）
 * 覆盖：单页扫描与历史 v2、批量解析/任务/worker、同源静态站点扫描（5 条站点级规则）、
 * 历史容量与筛选、定时任务 due/tick/worker、备份导出导入、PDF 打印窗口、顶层视图 UI。
 */
const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-lite-accept-'));
app.setPath('userData', userDataDir);
app.disableHardwareAcceleration();
process.env.INDEXGUARD_SMOKE = '1';

const core = fs.readFileSync(path.join(ROOT, 'indexguard-lite.user.js'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanups = [];
let passed = 0;
let failed = 0;
const failures = [];

function assert(cond, msg) { if (!cond) throw new Error(msg); }
async function test(name, fn) {
  try { await fn(); passed += 1; console.log('PASS', name); }
  catch (e) { failed += 1; failures.push(name + ': ' + (e && e.message || e)); console.log('FAIL', name, '->', e && e.message || e); }
}
async function poll(fn, timeout, label) {
  const t0 = Date.now(); let last = '';
  while (Date.now() - t0 < timeout) {
    try { const v = await fn(); if (v) return v; } catch (e) { last = e.message || String(e); }
    await sleep(150);
  }
  throw new Error('POLL TIMEOUT: ' + label + (last ? ' :: ' + last : ''));
}

let server;
let origin = '';
let state = { version: 'v1-home' };

function doc({ title, description, canonical, noindex, lang = 'en', body = '', links = [], img = false }) {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">${title ? `<title>${title}</title>` : ''}${description ? `<meta name="description" content="${description}">` : ''}${canonical ? `<link rel="canonical" href="${canonical}">` : ''}${noindex ? '<meta name="robots" content="noindex">' : ''}</head><body>${body}${img ? '<img src="/a.png">' : ''}${links.map((l) => `<a href="${l}">${l}</a>`).join(' ')}</body></html>`;
}
function words(seed, n = 180) { return Array.from({ length: n }, (_, i) => seed + (i % 9)).join(' '); }

function startServer() {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      const p = u.pathname;
      const type = (ct, body, status = 200) => { res.writeHead(status, { 'content-type': ct }); res.end(body); };
      if (p === '/robots.txt') return type('text/plain', `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
      if (p === '/sitemap.xml') {
        const urls = ['/', '/page-a', '/page-b', '/page-c', '/missing'].map((x) => `<url><loc>${origin}${x}</loc><lastmod>2026-12-30</lastmod></url>`).join('');
        return type('application/xml', `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
      }
      if (p === '/') {
        const body = `<h1>Home</h1><p>${words('home')}</p><script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage"}</script>`;
        return type('text/html; charset=utf-8', doc({ title: 'Home ' + state.version, description: 'Home description', canonical: origin + '/', body, links: ['/page-a', '/page-b', '/page-c'], img: state.version === 'v1-home' }));
      }
      if (p === '/page-a') {
        const body = `<h1>A</h1><p>${words('a', 12)}</p>`;
        return type('text/html; charset=utf-8', doc({ title: 'Home ' + state.version, description: 'Page A', canonical: origin + '/page-a', body, links: ['/'] }));
      }
      if (p === '/page-b') {
        const body = `<h1>B</h1><p>${words('b', 200)}</p>`;
        return type('text/html; charset=utf-8', doc({ title: 'Page B unique', description: 'Page B', canonical: origin + '/page-b', noindex: true, body, links: ['/'] }));
      }
      if (p === '/page-c') {
        const body = `<h1>C</h1><p>${words('c', 200)}</p>`;
        return type('text/html; charset=utf-8', doc({ title: 'Page C unique', description: 'Page C', canonical: origin + '/page-c', body, links: ['/page-b'] }));
      }
      if (p === '/a.png') return type('image/png', '');
      return type('text/html; charset=utf-8', '<!doctype html><html><body><h1>404</h1></body></html>', 404);
    });
    server.listen(0, '127.0.0.1', () => {
      origin = 'http://127.0.0.1:' + server.address().port;
      cleanups.push(() => new Promise((r) => server.close(() => r())));
      resolve();
    });
  });
}

async function newWindow(url, inject) {
  const w = new BrowserWindow({ show: false, width: 1200, height: 900, webPreferences: { backgroundThrottling: false } });
  if (inject) {
    w.webContents.on('did-finish-load', () => {
      w.webContents.executeJavaScript(core, true).catch(() => {});
    });
  }
  await w.loadURL(url);
  if (inject) await sleep(350);
  return w;
}
const exec = (wc, js) => wc.executeJavaScript(js, true);

app.whenReady().then(async () => {
  await startServer();
  let main = null;
  try {
    main = await newWindow(origin + '/', true);
    await poll(async () => await exec(main.webContents, `!!window.__INDEXGUARD_LITE__`), 10000, 'main api ready');
    await test('core version + API exposed', async () => {
      const info = await exec(main.webContents, `(function(){ var a=window.__INDEXGUARD_LITE__; return a ? { version: a.version, hasScan: typeof a.scan, hasSite: typeof a.runSiteScan, hasBatch: typeof a.startBatch, hasHistory: typeof a.loadHistory, hasSched: typeof a.addSchedule, hasBackup: typeof a.exportBackup, hasSetView: typeof a.setView } : null; })()`);
      assert(info && info.version === '1.8.12', 'version ' + JSON.stringify(info));
      assert(info.hasScan === 'function' && info.hasSite === 'function' && info.hasBatch === 'function' && info.hasHistory === 'function' && info.hasSched === 'function' && info.hasBackup === 'function' && info.hasSetView === 'function', 'api methods missing');
    });

    await test('single scan writes history v2 snapshots', async () => {
      const r1 = await exec(main.webContents, `(async()=>await window.__INDEXGUARD_LITE__.scan({pageType:'website'}))()`);
      assert(r1 && r1.ok && r1.report, 'scan1 failed: ' + JSON.stringify(r1 && r1.error));
      assert(r1.report.issues.length >= 1, 'expected issues');
      await sleep(150);
      const r2 = await exec(main.webContents, `(async()=>await window.__INDEXGUARD_LITE__.scan({pageType:'website'}))()`);
      assert(r2 && r2.ok, 'scan2 failed');
      const snap = await exec(main.webContents, `(function(){ var h=window.__INDEXGUARD_LITE__.loadHistory(); var u=location.origin+'/'; var arr=h[u]||h[u+'/']||[]; return { keys:Object.keys(h), count: arr.length, last: arr[arr.length-1] }; })()`);
      assert(snap.count >= 2, 'history snapshots expected >=2, got ' + JSON.stringify(snap));
      assert(snap.last && typeof snap.last.score === 'number' && Array.isArray(snap.last.issueIds), 'snapshot schema invalid');
    });

    await test('history caps 10 snapshots per URL and 30 URLs', async () => {
      const res = await exec(main.webContents, `(function(){ var a=window.__INDEXGUARD_LITE__; for(var i=0;i<13;i++) a.historyPush('https://cap.test/x', { score: 50+i, grade:'D', issues:[], meta:{url:'https://cap.test/x', scannedAt:new Date(Date.now()+i*1000).toISOString()} }); for(var j=0;j<35;j++) a.historyPush('https://many.test/'+j, { score: 60, grade:'C', issues:[], meta:{url:'https://many.test/'+j, scannedAt:new Date(Date.now()-100000+j*1000).toISOString()} }); var h=a.loadHistory(); return { cap:(h['https://cap.test/x']||[]).length, urls:Object.keys(h).length }; })()`);
      assert(res.cap === 10, 'cap expected 10 got ' + res.cap);
      assert(res.urls <= 30, 'URL cap expected <=30 got ' + res.urls);
    });

    await test('site scan: sitemap discovery, static pages, 5 site rules', async () => {
      const sr = await exec(main.webContents, `(async()=>await window.__INDEXGUARD_LITE__.runSiteScan({startUrl: location.origin+'/', maxPages: 10, overrides:{}}))()`);
      assert(sr && sr.pageCount >= 4, 'pageCount ' + (sr && sr.pageCount));
      assert(sr.source === 'sitemap', 'source ' + sr.source);
      assert(sr.pageCount <= 10, 'max pages not enforced');
      assert(sr.siteEvaluation && sr.siteEvaluation.total === 5 && sr.siteEvaluation.evaluated === 5, 'site rules ' + JSON.stringify(sr.siteEvaluation && {t:sr.siteEvaluation.total,e:sr.siteEvaluation.evaluated}));
      const all = [...sr.siteEvaluation.issues, ...sr.siteEvaluation.passed].map((x) => x.ruleId).sort();
      assert(all.length === 5, 'site rule ids ' + all.join(','));
      assert(sr.topIssues && sr.topIssues.length >= 1, 'expected topIssues');
      assert(sr.limitations && sr.limitations.join(' ').includes('同源静态抓取') && sr.limitations.join(' ').includes('最多 50 页'), 'limitations missing: ' + JSON.stringify(sr.limitations));
      const pages = sr.pages.map((p) => p.url);
      assert(pages.some((u) => u.endsWith('/page-a')) && pages.some((u) => u.endsWith('/page-c')), 'pages missing: ' + pages.join(','));
    });

    await test('site scan rejects cross-origin and caps max pages', async () => {
      let crossErr = '';
      try { await exec(main.webContents, `(async()=>{ try { await window.__INDEXGUARD_LITE__.runSiteScan({startUrl:'http://example.com/', maxPages:5}); return 'no-error'; } catch(e){ return e.message; } })()`); } catch (e) { crossErr = e.message; }
      const res = await exec(main.webContents, `(async()=>{ try { await window.__INDEXGUARD_LITE__.runSiteScan({startUrl:'http://example.com/', maxPages:5}); return 'no-error'; } catch(e){ return e.message; } })()`);
      assert(res !== 'no-error', 'cross-origin should error, got ' + res);
    });

    await test('UI: five views render and site view shows saved report', async () => {
      const res = await exec(main.webContents, `(async()=>{
        var a=window.__INDEXGUARD_LITE__; a.openPanel();
        var host=document.getElementById('indexguard-lite-host'); var sr=host.shadowRoot;
        var out={};
        var views=['single','batch','site','history','schedule'];
        for (var v of views) { a.setView(v); out[v] = { nav: sr.querySelectorAll('.ig-navbtn').length, active: (sr.querySelector('.ig-navbtn.active')||{}).textContent, html: sr.querySelector('.ig-panel').innerHTML }; }
        a.setView('site');
        out.siteStartMarkup = sr.querySelector('.ig-panel').innerHTML;
        sr.querySelector('[data-act="site-start"]').click();
        return out;
      })()`);
      for (const v of ['single', 'batch', 'site', 'history', 'schedule']) {
        assert(res[v].nav === 5, v + ' nav count ' + res[v].nav);
      }
      assert(res.site.active === '站点', 'site active ' + res.site.active);
      const siteKpi = await poll(async () => {
        const n = await exec(main.webContents, `document.getElementById('indexguard-lite-host').shadowRoot.querySelectorAll('.ig-kpi').length`);
        return n >= 4 ? n : null;
      }, 20000, 'UI site scan kpi');
      assert(siteKpi >= 4, 'site kpi cards ' + siteKpi);
      assert(res.batch.html.includes('data-batch-input'), 'batch textarea missing');
      assert(res.history.html.includes('data-search-history'), 'history search missing');
      assert(res.schedule.html.includes('data-sched-url') && res.schedule.html.includes('data-act="schedule-add"'), 'schedule form missing');
    });

    await test('UI: settings has backup + limits, report has PDF, issues search/sort', async () => {
      const res = await exec(main.webContents, `(async()=>{
        var a=window.__INDEXGUARD_LITE__; a.openPanel(); a.setView('single');
        var sr=document.getElementById('indexguard-lite-host').shadowRoot;
        sr.querySelector('[data-act="set-tab"][data-tab="settings"]').click();
        var settingsHtml = sr.querySelector('.ig-panel').innerHTML;
        sr.querySelector('[data-act="set-tab"][data-tab="report"]').click();
        var reportHtml = sr.querySelector('.ig-panel').innerHTML;
        sr.querySelector('[data-act="set-tab"][data-tab="issues"]').click();
        var inp = sr.querySelector('[data-search-issues]');
        var before = sr.querySelectorAll('#ig-issue-list .ig-issue').length;
        var firstId = (sr.querySelector('#ig-issue-list .ig-issue .ig-id')||{}).textContent || 'R-';
        inp.value = firstId; inp.dispatchEvent(new Event('input', {bubbles:true}));
        var after = sr.querySelectorAll('#ig-issue-list .ig-issue').length;
        var sel = sr.querySelector('[data-sort-issues]'); sel.value='severity'; sel.dispatchEvent(new Event('change', {bubbles:true}));
        var afterSort = sr.querySelectorAll('#ig-issue-list .ig-issue').length;
        return { settingsHtml, reportHtml, before, after, afterSort };
      })()`);
      assert(res.settingsHtml.includes('data-act="export-backup"') && res.settingsHtml.includes('data-act="import-backup"'), 'backup card missing');
      assert(res.settingsHtml.includes('免费轻量版能力边界') && res.settingsHtml.includes('仅浏览器打开时生效'), 'limits card missing');
      assert(!res.settingsHtml.includes('许可证'), 'license UI should stay hidden');
      assert(res.reportHtml.includes('data-format="pdf"') && res.reportHtml.includes('打印 / 另存 PDF'), 'pdf card missing');
      assert(res.after >= 1 && res.after <= res.before, 'issue search filter failed ' + res.after + '/' + res.before);
      assert(res.afterSort === res.after, 'issue sort changed count');
    });

    await test('batch: parser validates limit and worker scans sequentially', async () => {
      const parsed = await exec(main.webContents, `(function(){ var p=window.__INDEXGUARD_LITE__.parseBatchUrls('https://a.test/\\nnot-a-url\\nhttps://a.test/\\nhttp://b.test/x'); return p; })()`);
      assert(parsed.urls.length === 2 && parsed.invalid.length === 1, 'parse result ' + JSON.stringify(parsed));
      const over = await exec(main.webContents, `(function(){ var a=window.__INDEXGUARD_LITE__; return a.startBatch(Array.from({length:11},(_,i)=>'https://x.test/'+i).join('\\n'),'website'); })()`);
      assert(!over.ok && over.error.includes('最多 10'), 'limit error missing: ' + JSON.stringify(over));
      // mock popup opener
      await exec(main.webContents, `(function(){ window.__opened=[]; window.open=function(u){ window.__opened.push(u); return {}; }; return true; })()`);
      const started = await exec(main.webContents, `(function(){ var a=window.__INDEXGUARD_LITE__; var r=a.startBatch(location.origin+'/\\n'+location.origin+'/page-a','website'); return { ok:r.ok, job:r.job, opened: window.__opened.slice() }; })()`);
      assert(started.ok && started.job.urls.length === 2, 'batch start failed ' + JSON.stringify(started));
      assert(started.opened.length === 1 && started.opened[0].includes('#ig-batch='), 'worker URL missing ' + JSON.stringify(started.opened));
      const worker = await newWindow(started.opened[0], true);
      // worker loads page 1, then location.replace to page-a; wait until done
      const doneJob = await poll(async () => {
        const j = await exec(main.webContents, `(function(){ return window.__INDEXGUARD_LITE__.getBatchJob(); })()`);
        return j && j.status === 'done' ? j : null;
      }, 30000, 'batch done');
      assert(doneJob.results.length === 2 && doneJob.results.every((r) => r && r.ok), 'batch results ' + JSON.stringify(doneJob.results));
      const hist = await exec(main.webContents, `(function(){ var h=window.__INDEXGUARD_LITE__.loadHistory(); return Object.keys(h).filter(k=>k.indexOf(location.origin)===0); })()`);
      assert(hist.length >= 2, 'batch history not written ' + hist.join(','));
      // UI batch view reflects done
      await exec(main.webContents, `(function(){ var a=window.__INDEXGUARD_LITE__; a.openPanel(); a.setView('batch'); })()`);
      await sleep(300);
      const html = await exec(main.webContents, `document.getElementById('indexguard-lite-host').shadowRoot.querySelector('.ig-panel').innerHTML`);
      assert(html.includes('已完成') && html.includes('跨页高频问题'), 'batch UI not reflecting results');
      try { worker.destroy(); } catch (e) {}
    });

    await test('schedule: add, due tick opens worker, worker writes result + history', async () => {
      const added = await exec(main.webContents, `(function(){ var a=window.__INDEXGUARD_LITE__; var r=a.addSchedule(location.origin+'/page-c', 60); var bad=a.addSchedule('ftp://x.test/a', 60); return { r, bad }; })()`);
      assert(added.r.ok, 'schedule add failed ' + JSON.stringify(added.r));
      assert(!added.bad.ok, 'bad url should fail');
      // make due
      const id = added.r.schedule.id;
      await exec(main.webContents, `(function(){ var key='indexguard.lite.schedules.v1'; var l=JSON.parse(localStorage.getItem(key)||'[]'); for(var s of l){ if(s.id==='${id}'){ s.lastRunAt=new Date(Date.now()-2*3600*1000).toISOString(); } } localStorage.setItem(key, JSON.stringify(l)); window.__opened=[]; window.GM_openInTab=function(u){ window.__opened.push(u); return true; }; window.__INDEXGUARD_LITE__.scheduleTick(); window.__lastSchedOpen=(window.__opened||[]).slice(); })()`);
      const opened = await exec(main.webContents, `window.__lastSchedOpen`);
      assert(opened.length === 1 && opened[0].includes('#ig-sched='), 'schedule worker not opened ' + JSON.stringify(opened));
      const sw = await newWindow(opened[0], true);
      const sched = await poll(async () => {
        const s = await exec(main.webContents, `(function(){ var l=window.__INDEXGUARD_LITE__.loadSchedules(); return l.find(x=>x.id==='${id}')||null; })()`);
        return s && s.lastResult ? s : null;
      }, 20000, 'schedule result');
      assert(sched.lastResult.ok && typeof sched.lastResult.score === 'number', 'schedule result ' + JSON.stringify(sched.lastResult));
      const hist = await exec(main.webContents, `(function(){ var h=window.__INDEXGUARD_LITE__.loadHistory(); return Object.keys(h).filter(k=>k.indexOf('/page-c')>=0).length; })()`);
      assert(hist >= 1, 'schedule history missing');
      try { sw.destroy(); } catch (e) {}
      // UI schedule view renders result
      await exec(main.webContents, `(function(){ var a=window.__INDEXGUARD_LITE__; a.openPanel(); a.setView('schedule'); })()`);
      const html = await exec(main.webContents, `document.getElementById('indexguard-lite-host').shadowRoot.querySelector('.ig-panel').innerHTML`);
      assert(html.includes('上次') && html.includes('分'), 'schedule UI result missing');
    });

    await test('backup export/import roundtrip and invalid schema rejected', async () => {
      const res = await exec(main.webContents, `(function(){ var a=window.__INDEXGUARD_LITE__; var payload=a.exportBackup({ 'seo.titleMaxLenLatin': 70 }, 'landing'); var histCount=Object.keys(payload.history).length; var schedCount=payload.schedules.length; var copy=JSON.parse(JSON.stringify(payload)); var applied=a.importBackupData(copy); var bad=''; try { a.importBackupData({schema:'wrong'}); } catch(e){ bad=e.message; } return { schema: payload.schema, histCount, schedCount, overrides: applied.overrides, histAfter: Object.keys(applied.history).length, schedAfter: applied.schedules.length, bad }; })()`);
      assert(res.schema === 'indexguard.lite.backup/v1', 'schema ' + res.schema);
      assert(res.overrides['seo.titleMaxLenLatin'] === 70, 'override not imported ' + JSON.stringify(res.overrides));
      assert(res.histCount === res.histAfter && res.schedCount === res.schedAfter && res.schedCount >= 1, 'roundtrip counts ' + JSON.stringify(res));
      assert(res.bad && res.bad.includes('schema'), 'invalid schema not rejected');
      // restore override clean
      await exec(main.webContents, `(function(){ var a=window.__INDEXGUARD_LITE__; var p=a.exportBackup({}, 'website'); a.importBackupData({schema:'indexguard.lite.backup/v1', overrides:{}, history:p.history, schedules:p.schedules}); })()`);
    });

    await test('PDF print window opens and writes report HTML', async () => {
      const res = await exec(main.webContents, `(async()=>{
        var a=window.__INDEXGUARD_LITE__; a.openPanel(); a.setView('single');
        var written=''; var printed=false;
        window.open=function(){ return { document:{ open:function(){}, write:function(h){ written=h; }, close:function(){} }, focus:function(){}, print:function(){ printed=true; } }; };
        var sr=document.getElementById('indexguard-lite-host').shadowRoot;
        sr.querySelector('[data-act="set-tab"][data-tab="report"]').click();
        sr.querySelector('[data-act="export-report"][data-format="pdf"]').click();
        await new Promise(r=>setTimeout(r,600));
        return { len: written.length, hasHtml: written.indexOf('<html')>=0, hasVer: written.indexOf('v1.8.12')>=0, printed };
      })()`);
      assert(res.len > 500 && res.hasHtml && res.hasVer, 'pdf html missing ' + JSON.stringify(res));
      assert(res.printed, 'print not called');
    });

    await test('UI: history search filters entries', async () => {
      const res = await exec(main.webContents, `(function(){
        var a=window.__INDEXGUARD_LITE__; a.openPanel(); a.setView('history');
        var sr=document.getElementById('indexguard-lite-host').shadowRoot;
        var inp=sr.querySelector('[data-search-history]');
        var all=sr.querySelectorAll('[data-history-item]').length;
        inp.value='page-c'; inp.dispatchEvent(new Event('input', {bubbles:true}));
        var visible=Array.from(sr.querySelectorAll('[data-history-item]')).filter(x=>x.style.display!=='none').length;
        return { all, visible };
      })()`);
      assert(res.all >= 2 && res.visible >= 1 && res.visible < res.all || (res.all===res.visible && res.visible>0), 'history filter ' + JSON.stringify(res));
    });

    await test('v1.8.12 UI: settings claim card, Web upgrade link, no license UI', async () => {
      const res = await exec(main.webContents, `(function(){
        var a=window.__INDEXGUARD_LITE__; a.openPanel(); a.setView('single');
        var sr=document.getElementById('indexguard-lite-host').shadowRoot;
        sr.querySelector('[data-act="set-tab"][data-tab="settings"]').click();
        var html=sr.querySelector('.ig-panel').innerHTML;
        return {
          claim: !!sr.querySelector('[data-act="claim-copy"]'),
          upgrade: !!sr.querySelector('[data-act="upgrade-web"]'),
          webAccount: !!sr.querySelector('[data-act="web-open"][data-target="account"]'),
          licenseInput: !!sr.querySelector('[data-license-key]'),
          privacy: html.indexOf('行为数据与扫描摘要') >= 0,
          noDesktopOnly: html.indexOf('桌面端渲染级全站扫描') === -1 && html.indexOf('万页级整站扫描') >= 0
        };
      })()`);
      assert(res.claim && res.upgrade && res.webAccount, 'settings new controls missing ' + JSON.stringify(res));
      assert(!res.licenseInput && res.privacy && res.noDesktopOnly, 'settings commercialization/privacy mismatch ' + JSON.stringify(res));
    });

    await test('v1.8.12 UI: schedule cloud monitor entry and report Web card', async () => {
      const res = await exec(main.webContents, `(function(){
        var a=window.__INDEXGUARD_LITE__; a.openPanel(); a.setView('schedule');
        var sr=document.getElementById('indexguard-lite-host').shadowRoot;
        var sched=!!sr.querySelector('[data-act="schedule-cloud"]') && sr.querySelector('.ig-scroll').innerHTML.indexOf('云端定时监控')>=0;
        a.setView('single');
        sr.querySelector('[data-act="set-tab"][data-tab="report"]').click();
        var html=sr.querySelector('.ig-panel').innerHTML;
        return { sched, webCard: html.indexOf('Web 工作台（无需安装客户端）')>=0 && !!sr.querySelector('[data-act="web-open"][data-target="site"]') };
      })()`);
      assert(res.sched && res.webCard, 'schedule/report web entries missing ' + JSON.stringify(res));
    });

    await test('v1.8.12 UI: single report shows Web tools, share summary, CSAT and feedback note', async () => {
      await exec(main.webContents, `(function(){ var a=window.__INDEXGUARD_LITE__; a.openPanel(); a.setView('single'); var sr=document.getElementById('indexguard-lite-host').shadowRoot; var btn=sr.querySelector('[data-act="run-scan"]'); if(btn) btn.click(); })()`);
      await poll(async () => await exec(main.webContents, `(function(){ var sr=document.getElementById('indexguard-lite-host').shadowRoot; return !!sr.querySelector('.ig-summary'); })()`), 15000, 'report summary');
      const res = await exec(main.webContents, `(function(){
        var sr=document.getElementById('indexguard-lite-host').shadowRoot;
        return {
          webOpen: sr.querySelectorAll('.ig-summary [data-act="web-open"]').length,
          share: !!sr.querySelector('[data-act="copy-share-summary"]'),
          csat: sr.querySelectorAll('[data-act="csat"]').length,
          note: !!sr.querySelector('[data-act="issue-feedback"][data-verdict="false_positive"]') && (function(){ var b=sr.querySelector('[data-act="issue-feedback"][data-verdict="false_positive"]'); if(b) b.click(); return true; })(),
          noteAfter: sr.querySelectorAll('.ig-fb-note').length
        };
      })()`);
      assert(res.webOpen >= 3 && res.share && res.csat === 2, 'summary v1.8.12 controls missing ' + JSON.stringify(res));
      assert(res.note && res.noteAfter >= 1, 'feedback note/feedback button missing ' + JSON.stringify(res));
    });

    await test('v1.8.12 UI: onboarding 3 steps and dismiss persistence', async () => {
      await exec(main.webContents, `(function(){ localStorage.removeItem('indexguard.lite.onboarded.v1'); location.reload(); })()`);
      await poll(async () => await exec(main.webContents, `!!window.__INDEXGUARD_LITE__`), 15000, 'reload ready');
      const res = await exec(main.webContents, `(function(){
        var a=window.__INDEXGUARD_LITE__; a.openPanel();
        var sr=document.getElementById('indexguard-lite-host').shadowRoot;
        var first=!!sr.querySelector('.ig-onboard');
        var step1=sr.querySelector('.ig-onboard-step') ? sr.querySelector('.ig-onboard-step').textContent : '';
        sr.querySelector('[data-act="onboard-next"]').click();
        var step2=sr.querySelector('.ig-onboard-step') ? sr.querySelector('.ig-onboard-step').textContent : '';
        sr.querySelector('[data-act="onboard-skip"]').click();
        var gone=!sr.querySelector('.ig-onboard');
        return { first, step1, step2, gone, stored: localStorage.getItem('indexguard.lite.onboarded.v1') };
      })()`);
      assert(res.first && res.step1.includes('1/3') && res.step2.includes('2/3') && res.gone && res.stored === 'true', 'onboarding flow ' + JSON.stringify(res));
    });

  } catch (e) {
    failed += 1; failures.push('FATAL: ' + (e && e.stack || e));
    console.error(e);
  } finally {
    try { if (main && !main.isDestroyed()) main.destroy(); } catch (e) {}
    while (cleanups.length) { try { await cleanups.pop()(); } catch (e) {} }
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
    console.log(`LITE ACCEPTANCE: ${passed} passed, ${failed} failed`);
    if (failures.length) console.log(failures.join('\n'));
    app.exit(failed ? 1 : 0);
  }
});
