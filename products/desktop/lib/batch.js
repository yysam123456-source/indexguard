'use strict';

const { BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { normalizeUrl } = require('./site-crawler');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const CORE_PATH = path.join(ROOT, 'indexguard-lite.user.js');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function withTimeout(promise, ms, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message || '操作超时 / Timed out')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function round1(n) { return Math.round(Number(n || 0) * 10) / 10; }

function readCore() {
  return fs.readFileSync(CORE_PATH, 'utf8');
}

async function scanOne(url, options = {}) {
  const dbg = (...a) => { if (process.env.IG_DEBUG) console.log('[scanOne]', ...a); };
  const pageType = options.pageType || 'website';
  const overrides = options.pageThresholdOverrides && typeof options.pageThresholdOverrides === 'object' ? options.pageThresholdOverrides : {};
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  const startedAt = Date.now();
  try {
    dbg('load start', url);
    await withTimeout(win.loadURL(url), options.loadTimeoutMs || 30000, `页面加载超时：${url}`);
    dbg('loaded');
    await sleep(options.settleMs == null ? 300 : options.settleMs);
    dbg('inject');
    await win.webContents.executeJavaScript(readCore(), true);
    dbg('injected');
    dbg('scan');
    const result = await withTimeout(
      win.webContents.executeJavaScript(`(async () => {
        const api = window.__INDEXGUARD_LITE__;
        if (!api || typeof api.scan !== 'function') return { ok: false, error: 'core api unavailable' };
        return await api.scan({ pageType: ${JSON.stringify(pageType)}, overrides: ${JSON.stringify(overrides)} });
      })()`, true),
      options.scanTimeoutMs || 25000,
      `扫描超时：${url}`,
    );
    dbg('scanned', result && result.ok);
    let links = [];
    try {
      links = await win.webContents.executeJavaScript(`(function(){
        const out = Array.from(document.querySelectorAll('a[href]')).map((a) => a.href);
        for (const form of document.querySelectorAll('form[action]')) {
          const method = String(form.getAttribute('method') || 'get').toLowerCase();
          if (method !== 'get') continue;
          try {
            const action = form.getAttribute('action') || '';
            if (!action || /^javascript:/i.test(action)) continue;
            out.push(new URL(action, location.href).toString());
          } catch (e) {}
        }
        return out;
      })()`, true);
      if (!Array.isArray(links)) links = [];
    } catch (e) { links = []; }
    if (!result || !result.ok || !result.report) {
      return { ok: false, url, error: (result && result.error) || 'scan failed', links, durationMs: Date.now() - startedAt };
    }
    return {
      ok: true,
      url,
      finalUrl: result.report.meta && result.report.meta.finalUrl || url,
      report: result.report,
      metrics: result.metrics || null,
      links,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    return { ok: false, url, error: String(error && error.message || error), links: [], durationMs: Date.now() - startedAt };
  } finally {
    dbg('destroy');
    if (!win.isDestroyed()) win.destroy();
    dbg('destroyed');
  }
}

async function runBatchScan(rawUrls, options = {}) {
  const maxPages = Math.max(1, Math.min(50, Number.parseInt(options.maxPages, 10) || 50));
  const input = Array.isArray(rawUrls) ? rawUrls : String(rawUrls || '').split(/\r?\n/);
  const urls = [];
  for (const raw of input) {
    const text = String(raw || '').trim();
    if (!text) continue;
    let normalized;
    try { normalized = normalizeUrl(text); } catch (e) { continue; }
    if (!urls.includes(normalized)) urls.push(normalized);
  }
  const queue = urls.slice(0, maxPages);
  if (!queue.length) throw new Error('没有可扫描的有效 URL / No valid URLs');
  const results = [];
  const retries = options.retries == null ? 1 : Math.max(0, Math.min(3, Number.parseInt(options.retries, 10) || 0));
  for (let i = 0; i < queue.length; i += 1) {
    if (typeof options.shouldCancel === 'function' && options.shouldCancel()) break;
    const url = queue[i];
    if (typeof options.onProgress === 'function') options.onProgress({ phase: 'start', index: i + 1, total: queue.length, url });
    let result = await scanOne(url, options);
    let attempts = 1;
    while (!result.ok && attempts <= retries) {
      attempts += 1;
      if (typeof options.onProgress === 'function') options.onProgress({ phase: 'retry', index: i + 1, total: queue.length, url, attempt: attempts, error: result.error || '' });
      result = await scanOne(url, options);
    }
    result.attempts = attempts;
    results.push(result);
    if (typeof options.onProgress === 'function') {
      options.onProgress({ phase: result.ok ? 'done' : 'error', index: i + 1, total: queue.length, url, ok: result.ok, score: result.ok ? result.report.score : null, grade: result.ok ? result.report.grade : null, error: result.error || '', attempts });
    }
  }
  return results;
}

async function evaluateSiteInWindow(siteMetrics, overrides = {}) {
  const win = new BrowserWindow({ show: false, width: 600, height: 400, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><html><body></body></html>'));
    await win.webContents.executeJavaScript(readCore(), true);
    const wrapped = await withTimeout(
      win.webContents.executeJavaScript(`(function(){
        try {
          return { ok: true, value: window.__INDEXGUARD_LITE__.evaluateSite(${JSON.stringify(siteMetrics || {})}, ${JSON.stringify({ overrides: overrides || {} })}) };
        } catch (error) {
          return { ok: false, error: String(error && error.message || error) };
        }
      })()`, true),
      10000,
      '站点聚合规则计算超时',
    );
    if (!wrapped || !wrapped.ok) return { error: (wrapped && wrapped.error) || '站点级规则计算失败 / Site evaluation failed' };
    return wrapped.value;
  } catch (error) {
    return { error: String(error && error.message || error) };
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

function computeSiteMetrics(startUrl, results, discovery) {
  const pages = results.filter((r) => r.ok && r.report && r.metrics);
  const pageUrls = new Set();
  for (const page of pages) {
    pageUrls.add(page.url);
    if (page.finalUrl) pageUrls.add(page.finalUrl);
  }
  const inbound = new Map();
  let maxDepth = 0;
  const depths = discovery && discovery.depths ? discovery.depths : {};
  for (const value of Object.values(depths)) maxDepth = Math.max(maxDepth, Number(value) || 0);

  for (const page of pages) {
    const source = page.finalUrl || page.url;
    const links = Array.isArray(page.links) ? page.links : [];
    for (const link of links) {
      let target;
      try { target = normalizeUrl(link); } catch (e) { continue; }
      if (!pageUrls.has(target) || target === source) continue;
      inbound.set(target, (inbound.get(target) || 0) + 1);
    }
  }
  let orphanCount = 0;
  for (const page of pages) {
    const key = page.finalUrl || page.url;
    if (key === startUrl) continue;
    if (!inbound.get(key) && !inbound.get(page.url)) orphanCount += 1;
  }
  const orphanShare = pages.length ? round1((orphanCount / pages.length) * 100) / 100 : 0;

  const titleCounts = new Map();
  let thinCount = 0;
  for (const page of pages) {
    const title = String((page.metrics && page.metrics.content && page.metrics.content.titleText) || '').trim().toLowerCase();
    if (title) titleCounts.set(title, (titleCounts.get(title) || 0) + 1);
    const lang = String((page.metrics.meta && page.metrics.meta.lang) || (page.report.meta && page.report.meta.lang) || '').toLowerCase();
    const isCjk = /^(zh|ja|ko)/.test(lang);
    const wordsCjk = Number(page.metrics.content && page.metrics.content.wordsCjk) || 0;
    const wordsLatin = Number(page.metrics.content && page.metrics.content.wordsLatin) || 0;
    if ((isCjk && wordsCjk < 300) || (!isCjk && wordsLatin < 150)) thinCount += 1;
  }
  const maxDupTitlePages = titleCounts.size ? Math.max(...titleCounts.values()) : 0;
  const thinShare = pages.length ? round1((thinCount / pages.length) * 100) / 100 : 0;

  return {
    url: startUrl,
    pageType: 'website',
    seo: {
      sitemapUrlCount: Number(discovery && discovery.sitemapUrlCount) || 0,
      sitemapLastmodCount: Number(discovery && discovery.sitemapLastmodCount) || 0,
    },
    site: { orphanShare, maxDepth, maxDupTitlePages, thinShare },
  };
}

function snapshotOf(report) {
  return {
    score: report.score,
    grade: report.grade,
    issueIds: (report.issues || []).map((i) => i.ruleId),
    scannedAt: (report.meta && report.meta.scannedAt) || new Date().toISOString(),
  };
}

const MAX_HISTORY_URLS = 500;
const MAX_HISTORY_SNAPSHOTS = 20;

function loadHistory(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')) || {}; } catch (e) { return {}; }
}

function saveHistory(dir, history) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const entries = Object.entries(history || {}).sort((a, b) => Date.parse((b[1] && b[1].scannedAt) || 0) - Date.parse((a[1] && a[1].scannedAt) || 0));
    const trimmed = entries.length > MAX_HISTORY_URLS ? Object.fromEntries(entries.slice(0, MAX_HISTORY_URLS)) : history;
    fs.writeFileSync(path.join(dir, 'history.json'), JSON.stringify(trimmed, null, 2), 'utf8');
  } catch (e) {}
}

function enrichWithHistory(results, dir) {
  const history = loadHistory(dir);
  for (const item of results) {
    if (!item.ok || !item.report) continue;
    const prev = history[item.url] || (item.finalUrl ? history[item.finalUrl] : null);
    const snap = snapshotOf(item.report);
    const snapshots = Array.isArray(prev && prev.snapshots)
      ? prev.snapshots.slice()
      : prev ? [{ score: prev.score, grade: prev.grade, issueIds: prev.issueIds || [], scannedAt: prev.scannedAt }] : [];
    const trend = snapshots.concat([snap]).slice(-5).map((s) => s.score);
    if (prev) {
      const nowIds = (item.report.issues || []).map((i) => i.ruleId);
      const prevIds = Array.isArray(prev.issueIds) ? prev.issueIds : [];
      item.delta = {
        prevScore: prev.score,
        prevGrade: prev.grade,
        prevScannedAt: prev.scannedAt,
        scoreDelta: round1(item.report.score - prev.score),
        fixed: prevIds.filter((id) => !nowIds.includes(id)),
        added: nowIds.filter((id) => !prevIds.includes(id)),
        snapshotCount: snapshots.length + 1,
        trend,
      };
    } else {
      item.delta = null;
    }
    snapshots.push(snap);
    while (snapshots.length > MAX_HISTORY_SNAPSHOTS) snapshots.shift();
    history[item.url] = { ...snap, snapshots };
  }
  saveHistory(dir, history);
  return results;
}

const SEV_RANK = { P0: 0, P1: 1, P2: 2, P3: 3 };

function aggregateIssues(pages) {
  const map = new Map();
  for (const p of pages || []) {
    if (!p || !p.ok) continue;
    for (const i of p.issues || []) {
      let entry = map.get(i.ruleId);
      if (!entry) {
        entry = { ruleId: i.ruleId, name: i.name || i.ruleId, severity: i.severity || 'P3', count: 0, pages: [], verify: i.verify || '', fixTemplateId: i.fixTemplateId || '' };
        map.set(i.ruleId, entry);
      }
      entry.count += 1;
      if (!entry.pages.includes(p.url)) entry.pages.push(p.url);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || (SEV_RANK[a.severity] ?? 9) - (SEV_RANK[b.severity] ?? 9) || a.ruleId.localeCompare(b.ruleId));
}

function summaryOfPages(pages) {
  const okPages = pages.filter((p) => p.ok);
  const totalIssues = okPages.reduce((sum, p) => sum + (p.issues || []).length, 0);
  const avgScore = okPages.length ? round1(okPages.reduce((sum, p) => sum + p.score, 0) / okPages.length) : 0;
  const grades = { A: 0, B: 0, C: 0, D: 0 };
  for (const p of okPages) if (grades[p.grade] != null) grades[p.grade] += 1;
  return {
    total: pages.length,
    ok: okPages.length,
    failed: pages.length - okPages.length,
    avgScore,
    grades,
    totalIssues,
    fixed: okPages.reduce((sum, p) => sum + (p.delta ? p.delta.fixed.length : 0), 0),
    added: okPages.reduce((sum, p) => sum + (p.delta ? p.delta.added.length : 0), 0),
  };
}

function mergeBatchReports(prev, next) {
  const base = prev || { pages: [] };
  const order = (base.pages || []).map((p) => p.url);
  const map = new Map((base.pages || []).map((p) => [p.url, p]));
  for (const p of (next && next.pages) || []) {
    if (!map.has(p.url)) order.push(p.url);
    map.set(p.url, p);
  }
  const pages = order.map((u) => map.get(u));
  return {
    ...base,
    generatedAt: new Date().toISOString(),
    pages,
    summary: summaryOfPages(pages),
    topIssues: aggregateIssues(pages),
    cancelled: !!(next && next.cancelled),
    mergedRetryAt: new Date().toISOString(),
  };
}

function buildBatchReport({ startUrl, source, discovery, results }) {
  const pages = (results || []).map((item) => {
    if (!item.ok || !item.report) {
      return { url: item.url, ok: false, error: item.error || 'scan failed', durationMs: item.durationMs || 0 };
    }
    return {
      url: item.url,
      finalUrl: item.finalUrl,
      ok: true,
      score: item.report.score,
      grade: item.report.grade,
      scoreDefault: item.report.scoreDefault,
      gradeDefault: item.report.gradeDefault,
      vetoed: item.report.vetoed,
      admission: item.report.admission ? item.report.admission.verdict : null,
      counts: item.report.counts,
      issues: item.report.issues || [],
      passed: item.report.passed || [],
      notMeasured: item.report.notMeasured || [],
      scannedAt: item.report.meta && item.report.meta.scannedAt || null,
      delta: item.delta || null,
      durationMs: item.durationMs || 0,
    };
  });
  return {
    schema: 'indexguard.batch-report/v1',
    generatedAt: new Date().toISOString(),
    startUrl: startUrl || null,
    source: source || (discovery && discovery.source) || 'urls',
    discovery: discovery ? {
      source: discovery.source,
      robotsStatus: discovery.robotsStatus,
      sitemapStatus: discovery.sitemapStatus,
      sitemapUrlCount: discovery.sitemapUrlCount,
      sitemapLastmodCount: discovery.sitemapLastmodCount,
      notes: discovery.notes || [],
    } : null,
    summary: summaryOfPages(pages),
    topIssues: aggregateIssues(pages),
    siteEvaluation: null,
    pages,
  };
}

function normalizeBranding(raw = {}) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const color = /^#[0-9a-f]{3,8}$/i.test(String(input.color || '').trim()) ? String(input.color).trim() : '#0f172a';
  const logo = /^(https?:\/\/|data:image\/)/i.test(String(input.logoUrl || '').trim()) ? String(input.logoUrl).trim() : '';
  return {
    brandName: String(input.brandName || 'IndexGuard Studio').trim().slice(0, 80) || 'IndexGuard Studio',
    reportTitle: String(input.reportTitle || '批量站点体检报告 / Batch Audit Report').trim().slice(0, 120) || '批量站点体检报告 / Batch Audit Report',
    footer: String(input.footer || '报告由 IndexGuard Studio 本地生成，仅包含体检指标与规则证据，不包含页面正文内容。').trim().slice(0, 300),
    color,
    logoUrl: logo,
  };
}

function renderBatchHtml(report, brandingInput) {
  const s = report.summary;
  const site = report.siteEvaluation;
  const brand = normalizeBranding(brandingInput);
  const siteHtml = site && !site.error ? `
    <section class="card"><h2>站点级规则 / Site-level rules (${escapeHtml(site.evaluated)}/${escapeHtml(site.total)})</h2>
      <ul>${(site.issues || []).map((i) => `<li><span class="sev">${escapeHtml(i.severity)}</span> ${escapeHtml(i.ruleId)} ${escapeHtml(i.name)} <small>${escapeHtml(i.verify || '')}</small></li>`).join('') || '<li>无站点级问题 / No site-level issues</li>'}</ul>
      ${(site.notMeasured || []).length ? `<p class="muted">未测：${(site.notMeasured || []).map((i) => escapeHtml(i.ruleId)).join(', ')}</p>` : ''}
    </section>` : '';
  const topIssues = Array.isArray(report.topIssues) ? report.topIssues : aggregateIssues(report.pages);
  const topHtml = topIssues.length ? `
    <section class="card"><h2>跨页高频问题 / Top recurring issues</h2>
      <table><thead><tr><th>规则 / Rule</th><th>问题 / Issue</th><th>出现页数 / Pages</th><th>修复验证 / Verify</th></tr></thead><tbody>
      ${topIssues.slice(0, 20).map((i) => `<tr><td><span class="sev">${escapeHtml(i.severity)}</span> ${escapeHtml(i.ruleId)}</td><td>${escapeHtml(i.name)}</td><td><strong>${escapeHtml(i.count)}</strong> / ${escapeHtml(s.ok)}</td><td>${escapeHtml(i.verify || '')}</td></tr>`).join('')}
      </tbody></table></section>` : '';
  const rows = report.pages.map((p) => {
    if (!p.ok) return `<tr><td class="url">${escapeHtml(p.url)}</td><td colspan="4" class="bad">扫描失败：${escapeHtml(p.error)}</td></tr>`;
    const d = p.delta ? `${p.delta.scoreDelta > 0 ? '+' : ''}${p.delta.scoreDelta}（修复 ${p.delta.fixed.length} / 新增 ${p.delta.added.length}）` : '首次扫描';
    return `<tr><td class="url">${escapeHtml(p.url)}</td><td><strong>${escapeHtml(p.score)}</strong> ${escapeHtml(p.grade)}</td><td>${escapeHtml(p.issues.length)}</td><td>${escapeHtml(p.admission || '—')}</td><td>${escapeHtml(d)}</td></tr>`;
  }).join('');
  const details = report.pages.filter((p) => p.ok).map((p) => `
    <details class="card"><summary><strong>${escapeHtml(p.url)}</strong> · ${escapeHtml(p.score)} 分（${escapeHtml(p.grade)}）· ${escapeHtml(p.issues.length)} 个问题</summary>
      ${p.issues.length ? `<ul>${p.issues.map((i) => `<li><span class="sev">${escapeHtml(i.severity)}</span> ${escapeHtml(i.ruleId)} ${escapeHtml(i.name)}<br><small>验证：${escapeHtml(i.verify || '')}</small></li>`).join('')}</ul>` : '<p class="muted">无问题 / No issues</p>'}
    </details>`).join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>IndexGuard 批量体检报告</title>
<style>:root{--brand:${escapeHtml(brand.color)}}body{font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#0f172a;background:#f8fafc;max-width:1060px;margin:0 auto;padding:32px 22px;line-height:1.65}h1{margin:0 0 6px;font-size:1.8rem;color:var(--brand)}.brandbar{display:flex;align-items:center;gap:10px;margin-bottom:12px;color:var(--brand);font-weight:800}.brandbar img{max-height:32px;max-width:160px}h2{font-size:1.15rem;margin:0 0 10px}.meta,.muted,small{color:#64748b}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:18px 0}.stat,.card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:14px}.stat b{display:block;font-size:1.45rem}.card{margin:12px 0}table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden}th,td{padding:9px 10px;border-bottom:1px solid #e2e8f0;text-align:left;vertical-align:top;font-size:13px}th{background:#f1f5f9}.url{word-break:break-all}.sev{display:inline-block;background:#fee2e2;color:#991b1b;border-radius:5px;padding:1px 6px;font-weight:700;font-size:11px}.bad{color:#b91c1c}ul{margin:6px 0 0;padding-left:20px}li{margin:5px 0}details summary{cursor:pointer}@media print{body{padding:0}.card{break-inside:avoid}}</style></head><body>
${brand.logoUrl ? `<div class="brandbar"><img src="${escapeHtml(brand.logoUrl)}" alt="logo">${escapeHtml(brand.brandName)}</div>` : `<div class="brandbar">${escapeHtml(brand.brandName)}</div>`}
<h1>${escapeHtml(brand.reportTitle)}</h1>
<p class="meta">生成时间 / Generated: ${escapeHtml(report.generatedAt)} · 来源 / Source: ${escapeHtml(report.source)} · 起始 URL: ${escapeHtml(report.startUrl || '—')}</p>
<div class="cards"><div class="stat">页面 / Pages<b>${escapeHtml(s.ok)}/${escapeHtml(s.total)}</b></div><div class="stat">平均分 / Avg score<b>${escapeHtml(s.avgScore)}</b></div><div class="stat">问题 / Issues<b>${escapeHtml(s.totalIssues)}</b></div><div class="stat">修复 / 新增<b>${escapeHtml(s.fixed)} / ${escapeHtml(s.added)}</b></div></div>
<p class="muted">规则引擎：IndexGuard Lite v1.7.0 · 66 条普适规则 · 本地运行 · 不上传页面内容</p>
${siteHtml}
${topHtml}
<section class="card"><h2>页面总览 / Page overview</h2><table><thead><tr><th>URL</th><th>评分 / Score</th><th>问题 / Issues</th><th>G-DIR</th><th>对比上次 / Delta</th></tr></thead><tbody>${rows}</tbody></table></section>
${details}
<p class="muted">${escapeHtml(brand.footer)}</p>
</body></html>`;
}

function renderBatchMarkdown(report, brandingInput) {
  const s = report.summary;
  const brand = normalizeBranding(brandingInput);
  const lines = [];
  lines.push(`# ${brand.brandName} · ${brand.reportTitle}`, '');
  lines.push(`- 生成时间 / Generated: ${report.generatedAt}`);
  lines.push(`- 来源 / Source: ${report.source}`);
  lines.push(`- 起始 URL: ${report.startUrl || '—'}`);
  lines.push(`- 页面 / Pages: ${s.ok}/${s.total} · 平均分 / Avg score: ${s.avgScore} · 问题 / Issues: ${s.totalIssues} · 修复/新增: ${s.fixed}/${s.added}`, '');
  if (report.siteEvaluation && !report.siteEvaluation.error) {
    const site = report.siteEvaluation;
    lines.push(`## 站点级规则 / Site-level rules (${site.evaluated}/${site.total})`, '');
    if ((site.issues || []).length) for (const i of site.issues) lines.push(`- [${i.severity}] ${i.ruleId} ${i.name}`);
    else lines.push('- 无站点级问题 / No site-level issues');
    lines.push('');
  }
  const mdTop = Array.isArray(report.topIssues) ? report.topIssues : aggregateIssues(report.pages);
  if (mdTop.length) {
    lines.push('## 跨页高频问题 / Top recurring issues', '');
    lines.push('| 规则 / Rule | 问题 / Issue | 出现页数 / Pages | 修复验证 / Verify |');
    lines.push('|---|---|---:|---|');
    for (const i of mdTop.slice(0, 20)) lines.push(`| [${i.severity}] ${i.ruleId} | ${i.name} | ${i.count} / ${s.ok} | ${i.verify || ''} |`);
    lines.push('');
  }
  lines.push('## 页面总览 / Page overview', '');
  lines.push('| URL | 评分 / Score | 问题 / Issues | G-DIR | 对比上次 / Delta |');
  lines.push('|---|---:|---:|---|---|');
  for (const p of report.pages) {
    if (!p.ok) { lines.push(`| ${p.url} | 失败 | — | — | ${p.error} |`); continue; }
    const d = p.delta ? `${p.delta.scoreDelta > 0 ? '+' : ''}${p.delta.scoreDelta}（修复 ${p.delta.fixed.length} / 新增 ${p.delta.added.length}）` : '首次扫描';
    lines.push(`| ${p.url} | ${p.score} ${p.grade} | ${p.issues.length} | ${p.admission || '—'} | ${d} |`);
  }
  lines.push('', '## 问题明细 / Issue details', '');
  for (const p of report.pages.filter((x) => x.ok)) {
    lines.push(`### ${p.url} · ${p.score} 分（${p.grade}）`, '');
    if (!p.issues.length) { lines.push('- 无问题 / No issues', ''); continue; }
    for (const i of p.issues) lines.push(`- [${i.severity}] ${i.ruleId} ${i.name}${i.verify ? ` — 验证：${i.verify}` : ''}`);
    lines.push('');
  }
  lines.push('', `---`, brand.footer);
  return lines.join('\n');
}

async function renderBatchPdf(htmlPath, pdfPath) {
  const win = new BrowserWindow({ show: false, width: 1100, height: 1400, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  try {
    await withTimeout(win.loadFile(htmlPath), 15000, 'PDF 模板加载超时');
    const data = await withTimeout(win.webContents.printToPDF({ printBackground: true, pageSize: 'A4', margins: { top: 0.35, bottom: 0.35, left: 0.35, right: 0.35 } }), 25000, 'PDF 生成超时');
    fs.writeFileSync(pdfPath, data);
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

async function exportBatchReport(report, dir, formats = ['html', 'md', 'json', 'pdf'], branding = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const stamp = String(report.generatedAt || new Date().toISOString()).replace(/[:.]/g, '-');
  const base = `indexguard-batch-${stamp}`;
  const files = {};
  const wanted = new Set(formats.map((f) => String(f).toLowerCase()));
  const brand = normalizeBranding(branding);
  const html = renderBatchHtml(report, brand);
  if (wanted.has('html') || wanted.has('pdf')) {
    const htmlPath = path.join(dir, `${base}.html`);
    fs.writeFileSync(htmlPath, html, 'utf8');
    if (wanted.has('html')) files.html = htmlPath;
    if (wanted.has('pdf')) {
      const pdfPath = path.join(dir, `${base}.pdf`);
      await renderBatchPdf(htmlPath, pdfPath);
      files.pdf = pdfPath;
    }
  }
  if (wanted.has('md')) {
    const mdPath = path.join(dir, `${base}.md`);
    fs.writeFileSync(mdPath, renderBatchMarkdown(report, brand), 'utf8');
    files.md = mdPath;
  }
  if (wanted.has('json')) {
    const jsonPath = path.join(dir, `${base}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify({ ...report, branding: brand }, null, 2), 'utf8');
    files.json = jsonPath;
  }
  return { base, dir, files };
}

function pruneReports(dir, keep = 30) {
  const limit = Math.max(1, Number.parseInt(keep, 10) || 30);
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { return { deleted: 0, kept: 0 }; }
  const bases = new Map();
  for (const name of names) {
    const m = name.match(/^(indexguard-batch-.+)\.(html|md|json|pdf)$/);
    if (!m) continue;
    const base = m[1];
    const full = path.join(dir, name);
    const prev = bases.get(base);
    const mtime = fs.statSync(full).mtimeMs;
    if (!prev || mtime > prev.mtime) bases.set(base, { mtime, files: new Set(prev ? prev.files : []) });
    bases.get(base).files.add(full);
  }
  const ordered = [...bases.entries()].sort((a, b) => b[1].mtime - a[1].mtime);
  let deleted = 0;
  for (const [, entry] of ordered.slice(limit)) {
    for (const file of entry.files) { try { fs.unlinkSync(file); deleted += 1; } catch (e) {} }
  }
  return { deleted, kept: Math.min(ordered.length, limit) };
}

module.exports = {
  scanOne, runBatchScan, evaluateSiteInWindow, computeSiteMetrics, buildBatchReport,
  enrichWithHistory, renderBatchHtml, renderBatchMarkdown, exportBatchReport, normalizeBranding, pruneReports,
  aggregateIssues, mergeBatchReports, summaryOfPages,
};
