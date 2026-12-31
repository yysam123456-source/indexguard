'use strict';

/**
 * IndexGuard Studio 版式与交互验收
 * 检查隐藏状态、元素间距/重叠、文字截断与换行、横向溢出、模式布局与全站扫描来源切换。
 */

const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const reportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-layout-'));
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-layout-userdata-'));
app.setPath('userData', userDataDir);
process.env.INDEXGUARD_SMOKE = '1';
process.env.INDEXGUARD_REPORT_DIR = reportDir;
process.env.INDEXGUARD_SCHEDULE_TICK_MS = '600000';
process.env.INDEXGUARD_SCHEDULE_FIRST_TICK_MS = '600000';
app.disableHardwareAcceleration();

require('./main.js');
app.on('window-all-closed', () => {});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  try { await fn(); results.push({ name, ok: true }); console.log(`PASS ${name}`); }
  catch (error) { results.push({ name, ok: false, error: String(error && error.stack || error) }); console.error(`FAIL ${name}: ${error && error.message || error}`); }
}

const auditScript = `(function(){
  const visible = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const rect = (el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) }; };
  const clippedLabels = [];
  document.querySelectorAll('label, button, .section-sub, .scan-card-desc, .tag, .scenario-chip b').forEach((el) => {
    if (!visible(el)) return;
    const cs = getComputedStyle(el);
    const isCheck = el.classList.contains('check-line') || el.closest('.export-bar');
    if (isCheck) return;
    if (cs.whiteSpace === 'nowrap' || cs.overflow === 'hidden') {
      if (el.scrollWidth > el.clientWidth + 1) clippedLabels.push({ text: (el.textContent || '').trim().slice(0, 40), tag: el.tagName, id: el.id, cls: el.className, sw: el.scrollWidth, cw: el.clientWidth, whiteSpace: cs.whiteSpace });
    }
  });
  const wrappedButtons = [];
  document.querySelectorAll('button').forEach((el) => {
    if (!visible(el)) return;
    const cs = getComputedStyle(el);
    if (cs.whiteSpace !== 'nowrap') wrappedButtons.push({ id: el.id, text: (el.textContent || '').trim().slice(0, 30), whiteSpace: cs.whiteSpace });
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) wrappedButtons.push({ id: el.id, text: (el.textContent || '').trim().slice(0, 30), overflow: true, sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight });
  });
  // Check visible blocks in main column: no overlap and reasonable vertical rhythm.
  const blocks = [...document.querySelectorAll('#workflowPanel > .section-head, #workflowPanel > .mode-block, #workflowPanel > .scan-card, #workflowPanel > details, #workflowPanel > .action-bar, #workflowPanel > .table-wrap, #workflowPanel > .export-bar, #workflowPanel > .hint, #workflowPanel > .summary.show, #workflowPanel > .rule-agg, #workflowPanel > .results-controls, #workflowPanel > #batchStatus, #workflowPanel > #progressWrap, #workflowPanel > #discoveryCard')].filter(visible);
  const tightGaps = [];
  for (let i = 1; i < blocks.length; i += 1) {
    const gap = blocks[i].getBoundingClientRect().top - blocks[i - 1].getBoundingClientRect().bottom;
    if (gap < 8) tightGaps.push({ prev: blocks[i - 1].id || blocks[i - 1].className, next: blocks[i].id || blocks[i].className, gap: Math.round(gap) });
  }
  const horizontalOverflow = [...document.querySelectorAll('main.wrap *')].filter((el) => {
    if (!visible(el)) return false;
    const r = el.getBoundingClientRect();
    return r.right > window.innerWidth + 1 || r.left < -1;
  }).slice(0, 10).map((el) => ({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 40), right: Math.round(el.getBoundingClientRect().right), vw: window.innerWidth }));
  return {
    vw: window.innerWidth, vh: window.innerHeight,
    docScrollW: document.documentElement.scrollWidth, docScrollH: document.documentElement.scrollHeight,
    clippedLabels, wrappedButtons, tightGaps, horizontalOverflow,
    hiddenBars: {
      discovery: visible(document.getElementById('discoveryCard')),
      resultsControls: visible(document.getElementById('resultsControls')),
      exportBar: visible(document.getElementById('exportBar')),
      reportDirHint: visible(document.getElementById('reportDirHint')),
      progress: visible(document.getElementById('progressWrap')),
    },
    singleBottom: Math.round(document.getElementById('singlePanel').getBoundingClientRect().bottom),
  };
})()`;

app.whenReady().then(async () => {
  const results = [];
  const cleanups = [
    () => { try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {} },
    () => { try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch (e) {} },
  ];

  dashboard = await poll(() => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.getTitle() === 'IndexGuard Studio'), 10000, 'dashboard window');
  await poll(() => dashboard.webContents.executeJavaScript(`!!window.indexguardDesktop && document.getElementById('version') && document.getElementById('version').textContent !== 'loading…'`, true).catch(() => false), 10000, 'dashboard ready');
  await executeDashboard(`localStorage.setItem('indexguard.onboarding.v1','1'); location.reload(); true`);
  await sleep(1200);
  await poll(() => executeDashboard(`!!document.getElementById('singlePanel') && document.getElementById('reportDir').textContent !== '加载中…'`), 10000, 'dashboard reload');

  await runTest(results, '初始/批量/整站模式：无隐藏空条、无横向溢出、标签不截断、按钮不换行、块间距合理', async () => {
    await executeDashboard(`document.querySelector('.mode-tab[data-mode="single"]').click(); true`);
    await sleep(200);
    const single = await executeDashboard(auditScript);
    assert(single.hiddenBars.discovery === false && single.hiddenBars.resultsControls === false && single.hiddenBars.exportBar === false && single.hiddenBars.reportDirHint === false && single.hiddenBars.progress === false, `single mode hidden bars leaked: ${JSON.stringify(single.hiddenBars)}`);
    assert(single.horizontalOverflow.length === 0 && single.docScrollW <= single.vw + 1, `single mode horizontal overflow: ${JSON.stringify(single.horizontalOverflow)} vw=${single.vw} scrollW=${single.docScrollW}`);
    assert(single.singleBottom <= 720, `single panel should fit in first 720px window, bottom=${single.singleBottom}`);

    await executeDashboard(`document.querySelector('.mode-tab[data-mode="batch"]').click(); true`);
    await sleep(250);
    const batch = await executeDashboard(auditScript);
    const batchState = await executeDashboard(`(function(){ var pt=document.getElementById('pageTypeBlock'); return { parent: pt.parentElement.id, standardHidden: getComputedStyle(document.getElementById('siteStandardCard')).display === 'none', batchVisible: getComputedStyle(document.getElementById('batchInputBlock')).display !== 'none', fullHidden: document.getElementById('fullScanBox').offsetParent === null, scheduleFullHidden: document.getElementById('scheduleFullLabel').hidden, hiddenBars: { discovery: document.getElementById('discoveryCard').offsetParent !== null, controls: document.getElementById('resultsControls').offsetParent !== null, exportBar: document.getElementById('exportBar').offsetParent !== null } }; })()`);
    assert(batchState.parent === 'batchOptions' && batchState.standardHidden && batchState.batchVisible && batchState.fullHidden && batchState.scheduleFullHidden, `batch mode layout state mismatch: ${JSON.stringify(batchState)}`);
    assert(batch.hiddenBars.discovery === false && batch.hiddenBars.resultsControls === false && batch.hiddenBars.exportBar === false && batch.hiddenBars.reportDirHint === false && batch.hiddenBars.progress === false, `batch hidden bars leaked: ${JSON.stringify(batch.hiddenBars)}`);
    assert(batch.clippedLabels.length === 0, `batch clipped labels: ${JSON.stringify(batch.clippedLabels)}`);
    assert(batch.wrappedButtons.length === 0, `batch button wrap/overflow: ${JSON.stringify(batch.wrappedButtons)}`);
    assert(batch.tightGaps.length === 0, `batch tight gaps: ${JSON.stringify(batch.tightGaps)}`);
    assert(batch.horizontalOverflow.length === 0 && batch.docScrollW <= batch.vw + 1, `batch horizontal overflow: ${JSON.stringify(batch.horizontalOverflow)}`);
    assert(batch.docScrollH <= 1300, `batch page too tall: ${batch.docScrollH}`);

    await executeDashboard(`document.querySelector('.mode-tab[data-mode="site"]').click(); true`);
    await sleep(250);
    const site = await executeDashboard(auditScript);
    const siteState = await executeDashboard(`(function(){ var pt=document.getElementById('pageTypeBlock'); var oc=document.querySelector('.option-checks'); var checks=[...document.querySelectorAll('.option-checks .check-line')].map(e=>{var r=e.getBoundingClientRect(); var pr=oc.getBoundingClientRect(); return { text: e.textContent.trim().slice(0,24), inside: r.right <= pr.right + 1 && r.left >= pr.left - 1 }; }); return { parent: pt.parentElement.id, standardVisible: getComputedStyle(document.getElementById('siteStandardCard')).display !== 'none', fullVisible: document.getElementById('fullScanBox').offsetParent !== null, listHidden: document.getElementById('fullUrlListBlock').hidden, loginVisible: document.getElementById('openLoginBtn').offsetParent !== null, scheduleFullVisible: !document.getElementById('scheduleFullLabel').hidden, dedupeChecked: document.getElementById('fullDedupeParams').checked, changeMode: document.getElementById('fullChangeMode').value, optionOverflow: oc.scrollWidth > oc.clientWidth + 1 || checks.some(c => !c.inside), checks, labels: [...document.querySelectorAll('#siteThresholdPanel label, #fullScanBox label')].filter(e => e.offsetParent !== null).map(e => (e.textContent||'').trim()) }; })()`);
    assert(siteState.parent === 'siteFormRow' && siteState.standardVisible && siteState.fullVisible && siteState.listHidden && siteState.loginVisible && siteState.scheduleFullVisible, `site mode layout state mismatch: ${JSON.stringify(siteState)}`);
    assert(siteState.dedupeChecked === true && siteState.changeMode === 'off' && siteState.optionOverflow === false, `site option checks state/overflow mismatch: ${JSON.stringify(siteState)}`);
    assert(site.hiddenBars.discovery === false && site.hiddenBars.resultsControls === false && site.hiddenBars.exportBar === false && site.hiddenBars.reportDirHint === false && site.hiddenBars.progress === false, `site hidden bars leaked: ${JSON.stringify(site.hiddenBars)}`);
    assert(site.clippedLabels.length === 0, `site clipped labels: ${JSON.stringify(site.clippedLabels)}`);
    assert(site.wrappedButtons.length === 0, `site button wrap/overflow: ${JSON.stringify(site.wrappedButtons)}`);
    assert(site.tightGaps.length === 0, `site tight gaps: ${JSON.stringify(site.tightGaps)}`);
    assert(site.horizontalOverflow.length === 0 && site.docScrollW <= site.vw + 1, `site horizontal overflow: ${JSON.stringify(site.horizontalOverflow)}`);
  });

  await runTest(results, '整站扫描来源切换：清单区显示/隐藏、字段可用性、清单提示与阈值面板展开检查', async () => {
    await executeDashboard(`(function(){
      const src=document.getElementById('fullSource'); src.value='list'; src.dispatchEvent(new Event('change',{bubbles:true}));
      const list=document.getElementById('fullUrlList'); list.value='https://example.com/a\\nhttps://example.com/b'; list.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('siteThresholdPanel').open=true;
      return true;
    })()`);
    await sleep(200);
    const listState = await executeDashboard(`(function(){ return {
      listHidden: document.getElementById('fullUrlListBlock').hidden,
      depthDisabled: document.getElementById('fullMaxDepth').disabled,
      lastmodDisabled: document.getElementById('fullLastmodDays').disabled,
      hint: document.getElementById('fullListHint').textContent,
    }; })()`);
    assert(listState.listHidden === false && listState.depthDisabled === true && listState.lastmodDisabled === true && listState.hint.includes('2 条 URL'), `list source state mismatch: ${JSON.stringify(listState)}`);
    const openAudit = await executeDashboard(auditScript);
    assert(openAudit.clippedLabels.length === 0, `threshold/open clipped labels: ${JSON.stringify(openAudit.clippedLabels)}`);
    assert(openAudit.horizontalOverflow.length === 0, `threshold open overflow: ${JSON.stringify(openAudit.horizontalOverflow)}`);
    await executeDashboard(`(function(){ const src=document.getElementById('fullSource'); src.value='links'; src.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    const linksState = await executeDashboard(`(function(){ return { listHidden: document.getElementById('fullUrlListBlock').hidden, depthDisabled: document.getElementById('fullMaxDepth').disabled, lastmodDisabled: document.getElementById('fullLastmodDays').disabled }; })()`);
    assert(linksState.listHidden === true && linksState.depthDisabled === false && linksState.lastmodDisabled === true, `links source state mismatch: ${JSON.stringify(linksState)}`);
    await executeDashboard(`(function(){ const src=document.getElementById('fullSource'); src.value='auto'; src.dispatchEvent(new Event('change',{bubbles:true})); document.getElementById('siteThresholdPanel').open=false; return true; })()`);
  });

  await runTest(results, '窄窗口 900×720 响应式：无横向溢出，按钮与标签仍不截断', async () => {
    dashboard.setContentSize(900, 720);
    await sleep(400);
    const audit = await executeDashboard(auditScript);
    assert(audit.horizontalOverflow.length === 0 && audit.docScrollW <= audit.vw + 1, `900px horizontal overflow: ${JSON.stringify(audit.horizontalOverflow)} vw=${audit.vw} sw=${audit.docScrollW}`);
    assert(audit.clippedLabels.length === 0, `900px clipped labels: ${JSON.stringify(audit.clippedLabels)}`);
    assert(audit.wrappedButtons.length === 0, `900px button wrap: ${JSON.stringify(audit.wrappedButtons)}`);
    dashboard.setContentSize(980, 720);
    await sleep(300);
  });

  const failed = results.filter((r) => !r.ok);
  console.log('LAYOUT_ACCEPTANCE=' + JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, failures: failed.map((f) => ({ name: f.name, error: String(f.error).split('\n')[0] })) }));
  for (const cleanup of cleanups) { try { cleanup(); } catch (e) {} }
  await app.quit();
  process.exit(failed.length ? 1 : 0);
});
