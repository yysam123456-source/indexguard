const { app, BrowserWindow, ipcMain, shell, Tray, Menu, Notification, nativeImage, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const batch = require('./lib/batch');
const { discoverSiteUrls, discoverFullSiteUrls, normalizeUrl: normalizeCrawlerUrl, isDisallowed, urlMatchesFilters, normalizeFilters, canonicalizeCrawlUrl, isHostAllowed } = require('./lib/site-crawler');
const fullScan = require('./lib/full-scan');
const scheduler = require('./lib/scheduler');

const ROOT = path.resolve(__dirname, '..', '..');
const CORE_PATH = path.join(ROOT, 'indexguard-lite.user.js');
const LICENSE_ENDPOINT = 'https://indexguard-telemetry.yysam123456.workers.dev/license/verify';
const coreVersion = () => {
  try {
    return fs.readFileSync(CORE_PATH, 'utf8').match(/^\/\/\s*@version\s+(\S+)/m)?.[1] || 'dev';
  } catch {
    return 'missing';
  }
};

let dashboardWindow = null;
const auditWindows = new Set();
const loginWindows = new Set();
let lastBatchReport = null;
let lastBatchOptions = null;
let trayHintShown = false;
let batchRunning = false;
let batchCancelRequested = false;
let fullScanRunning = false;
let fullScanPauseRequested = false;
let scheduleTimer = null;
let tray = null;
let isQuitting = false;

function reportDir() {
  if (process.env.INDEXGUARD_REPORT_DIR) return process.env.INDEXGUARD_REPORT_DIR;
  return path.join(app.getPath('userData'), 'reports');
}

function reportKeep() {
  return Math.max(1, Number.parseInt(process.env.INDEXGUARD_REPORT_KEEP, 10) || 30);
}

function sendProgress(payload) {
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.webContents.send('batch-progress', payload);
  }
}

function showDashboard() {
  if (!dashboardWindow || dashboardWindow.isDestroyed()) createDashboard();
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.show();
    dashboardWindow.focus();
  }
}

function notify(title, body) {
  if (process.env.INDEXGUARD_SMOKE === '1') return;
  try {
    if (Notification.isSupported()) {
      const n = new Notification({ title, body });
      n.on('click', showDashboard);
      n.show();
    }
  } catch (e) {}
}

function createTray() {
  if (process.env.INDEXGUARD_SMOKE === '1' || tray) return;
  try {
    const iconPath = path.join(__dirname, 'assets', 'trayTemplate.png');
    const icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
    try { icon.setTemplateImage(true); } catch (e) {}
    tray = new Tray(icon);
    tray.setToolTip('IndexGuard Studio');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '显示主窗口 / Show', click: showDashboard },
      { type: 'separator' },
      { label: '退出 / Quit', click: () => { isQuitting = true; app.quit(); } },
    ]));
    tray.on('click', showDashboard);
  } catch (e) { tray = null; }
}

function loadThresholdsSchema() {
  try {
    const text = fs.readFileSync(CORE_PATH, 'utf8');
    const m = text.match(/const __THRESHOLDS__ = (\{[^\n]*\});/);
    if (!m) return { items: {} };
    return JSON.parse(m[1]);
  } catch (e) { return { items: {} }; }
}

function brandingPath() { return path.join(reportDir(), 'branding.json'); }

function loadBranding() {
  try { return batch.normalizeBranding(JSON.parse(fs.readFileSync(brandingPath(), 'utf8'))); }
  catch (e) { return batch.normalizeBranding({}); }
}

function saveBranding(raw) {
  fs.mkdirSync(reportDir(), { recursive: true });
  const brand = batch.normalizeBranding(raw);
  fs.writeFileSync(brandingPath(), JSON.stringify(brand, null, 2), 'utf8');
  return brand;
}

function licensePath() { return path.join(reportDir(), 'desktop-license.json'); }

function loadLicense() {
  try {
    const data = JSON.parse(fs.readFileSync(licensePath(), 'utf8'));
    return data && typeof data === 'object' ? data : { plan: 'free', planName: 'Community' };
  } catch (e) { return { plan: 'free', planName: 'Community' }; }
}

function maskKey(key) {
  const text = String(key || '');
  if (!text) return '';
  if (text.length <= 8) return '••••';
  return `${text.slice(0, 4)}-••••-••••-${text.slice(-4)}`;
}

function licenseSummary() {
  const lic = loadLicense();
  const plan = lic.plan || 'free';
  return {
    plan,
    planName: lic.planName || (plan === 'free' ? 'Community' : plan),
    expiresAt: lic.expiresAt || null,
    verifiedAt: lic.verifiedAt || null,
    hasKey: !!lic.key,
    keyMasked: maskKey(lic.key),
    enforcement: process.env.INDEXGUARD_ENFORCE_PRO === '1',
    pro: plan !== 'free',
  };
}

function assertPro(feature) {
  if (process.env.INDEXGUARD_ENFORCE_PRO !== '1') return;
  const lic = loadLicense();
  if (!lic.plan || lic.plan === 'free') {
    throw new Error(`需要 Pro 授权才能使用${feature} / Pro license required for ${feature}`);
  }
}

async function verifyLicenseKey(key) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const resp = await fetch(LICENSE_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key, product: 'desktop', version: coreVersion() }),
      signal: controller.signal,
    });
    let data = {};
    try { data = await resp.json(); } catch (e) {}
    if (!resp.ok || !data || data.ok !== true) {
      const code = (data && data.error) || 'verify_failed';
      const map = {
        invalid_key_format: '授权码格式不正确，请检查是否完整复制。',
        invalid_license: '授权码无效，请确认输入的是本站签发的授权码。',
        revoked: '该授权码已被吊销，请联系支持。',
        expired: '该授权码已过期，请续期或更换授权码。',
      };
      return { ok: false, error: map[code] || '授权验证失败，请稍后重试。' };
    }
    return { ok: true, data };
  } catch (error) {
    if (error && error.name === 'AbortError') return { ok: false, error: '授权验证超时，请检查网络后重试。' };
    return { ok: false, error: '授权验证失败：' + String(error && error.message || error) };
  } finally {
    clearTimeout(timer);
  }
}

async function runBatch(payload = {}) {
  if (batchRunning) throw new Error('已有批量任务正在运行 / A batch job is already running');
  batchRunning = true;
  batchCancelRequested = false;
  try {
    const pageThresholdOverrides = payload.pageThresholdOverrides && typeof payload.pageThresholdOverrides === 'object' ? payload.pageThresholdOverrides : {};
    const options = {
      pageType: payload.pageType || 'website',
      maxPages: payload.maxPages || 50,
      loadTimeoutMs: payload.loadTimeoutMs || 30000,
      scanTimeoutMs: payload.scanTimeoutMs || 25000,
      settleMs: payload.settleMs == null ? 300 : payload.settleMs,
      retries: payload.retries == null ? 1 : payload.retries,
      pageThresholdOverrides,
      shouldCancel: () => batchCancelRequested,
      onProgress: sendProgress,
    };
    const results = await batch.runBatchScan(payload.urls || [], options);
    const cancelled = batchCancelRequested;
    const dir = reportDir();
    batch.enrichWithHistory(results, dir);
    const discovery = payload.discovery || null;
    const startUrl = payload.startUrl || null;
    const fresh = batch.buildBatchReport({ startUrl, source: discovery ? discovery.source : 'urls', discovery, results });
    fresh.pageThresholdOverrides = pageThresholdOverrides;
    fresh.cancelled = cancelled;
    if (!payload.mergeReport && (startUrl || discovery)) {
      const siteMetrics = batch.computeSiteMetrics(startUrl || (results[0] && results[0].url), results, discovery);
      fresh.siteMetrics = siteMetrics;
      fresh.siteEvaluation = await batch.evaluateSiteInWindow(siteMetrics, payload.thresholdOverrides || {});
    }
    let report = fresh;
    if (payload.mergeReport) {
      report = batch.mergeBatchReports(payload.mergeReport, fresh);
      report.pageThresholdOverrides = payload.mergeReport.pageThresholdOverrides || pageThresholdOverrides;
      if (payload.mergeReport.siteEvaluation) report.siteEvaluation = payload.mergeReport.siteEvaluation;
    } else {
      lastBatchOptions = {
        pageType: options.pageType,
        maxPages: payload.maxPages || 50,
        retries: options.retries,
        thresholdOverrides: payload.thresholdOverrides || {},
        pageThresholdOverrides,
        startUrl,
        discovery,
      };
    }
    lastBatchReport = report;
    if (cancelled) sendProgress({ phase: 'cancelled', message: '批量扫描已取消 / Batch scan cancelled' });
    return { ok: true, report, reportDir: dir, cancelled };
  } finally {
    batchRunning = false;
    batchCancelRequested = false;
  }
}

function buildFullScanListDiscovery(payload, maxUrls) {
  const rawList = Array.isArray(payload.urlList) ? payload.urlList : String(payload.urlList || '').split(/\r?\n/);
  const filters = normalizeFilters(payload.filters || {});
  const urls = [];
  const seen = new Set();
  let invalidSkipped = 0;
  let filteredOut = 0;
  let truncated = false;
  for (const raw of rawList) {
    const text = String(raw || '').trim();
    if (!text) continue;
    let normalized;
    try { normalized = canonicalizeCrawlUrl(normalizeCrawlerUrl(text), filters); } catch (e) { invalidSkipped += 1; continue; }
    if (!urlMatchesFilters(normalized, filters)) { filteredOut += 1; continue; }
    if (seen.has(normalized)) continue;
    if (urls.length >= maxUrls) { truncated = true; break; }
    seen.add(normalized);
    urls.push(normalized);
  }
  if (!urls.length) throw new Error('URL 清单中没有可扫描的有效 URL / No valid URLs in list');
  const depths = {};
  for (const u of urls) depths[u] = 0;
  return {
    startUrl: urls[0], urls, source: 'list', seedOnly: false, mode: 'list',
    robotsStatus: 0, sitemapStatus: 0, sitemapUrlCount: 0, sitemapLastmodCount: 0,
    disallowedSkipped: 0, sitemapFilesRead: 0, truncated, depths,
    filteredOut, lastmodFilteredOut: 0, invalidSkipped,
    filters, robotsRules: { disallow: [], allow: [] },
    notes: ['URL 清单模式：按导入清单扫描，不扩展站内链接'],
  };
}


async function prefilterFullScanUrls(urls, discovery, dir) {
  const filters = (discovery && discovery.filters) || {};
  const mode = filters.changeMode || 'off';
  if (mode === 'off' || !urls.length) return urls;
  if (mode === 'issues') {
    const state = fullScan.loadFullState(dir);
    const kept = urls.filter((u) => state[u] && Array.isArray(state[u].issueIds) && state[u].issueIds.length > 0);
    const note = `历史问题筛选：保留 ${kept.length}/${urls.length} 个上次有问题的页面`;
    if (!kept.length) throw new Error('增量模式：历史记录中没有上次有问题的页面，请关闭增量模式进行全量扫描 / No previously problematic pages');
    discovery.notes = Array.isArray(discovery.notes) ? discovery.notes : [];
    discovery.notes.push(note);
    discovery.changeMode = mode;
    discovery.changeFilteredOut = urls.length - kept.length;
    return kept;
  }
  const fps = fullScan.loadFingerprints(dir);
  const results = new Array(urls.length);
  let cursor = 0;
  let finished = 0;
  const stats = { changed: 0, added: 0, unknown: 0, unchanged: 0, error: 0 };
  const concurrency = Math.min(8, urls.length);
  async function worker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= urls.length) return;
      const url = urls[idx];
      let include = true;
      let meta = null;
      try {
        const res = await fetch(url, {
          method: 'HEAD',
          redirect: 'follow',
          signal: AbortSignal.timeout(8000),
          headers: { 'user-agent': 'IndexGuardStudio/0.2 (+https://craftisle.com/indexguard-lite)' },
        });
        if (!res.ok) {
          stats.error += 1;
          meta = fps[url] || null;
        } else {
          meta = {
            etag: res.headers.get('etag') || '',
            lastModified: res.headers.get('last-modified') || '',
            contentLength: res.headers.get('content-length') || '',
          };
          const hasValidators = !!(meta.etag || meta.lastModified || meta.contentLength);
          const prev = fps[url];
          if (!hasValidators) {
            stats.unknown += 1;
          } else if (!prev || !(prev.etag || prev.lastModified || prev.contentLength)) {
            stats.added += 1;
          } else {
            const changed = (meta.etag && prev.etag && meta.etag !== prev.etag)
              || (meta.lastModified && prev.lastModified && meta.lastModified !== prev.lastModified)
              || (meta.contentLength && prev.contentLength && meta.contentLength !== prev.contentLength);
            if (changed) stats.changed += 1;
            else { stats.unchanged += 1; include = false; }
          }
        }
      } catch (e) {
        stats.error += 1;
        meta = fps[url] || null;
      }
      results[idx] = { url, include, meta };
      finished += 1;
      if (finished % 50 === 0 || finished === urls.length) {
        sendProgress({ phase: 'full-diff', message: `增量筛选 ${finished}/${urls.length}（变化 ${stats.changed} · 新增 ${stats.added} · 未变化 ${stats.unchanged}）…`, done: finished, total: urls.length });
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  const nextMap = {};
  const kept = [];
  for (const item of results) {
    if (!item) continue;
    if (item.include) kept.push(item.url);
    if (item.meta && (item.meta.etag || item.meta.lastModified || item.meta.contentLength)) nextMap[item.url] = item.meta;
  }
  fullScan.saveFingerprints(dir, nextMap);
  const note = `内容变更筛选：变化 ${stats.changed} · 新增 ${stats.added} · 无法判断 ${stats.unknown}（无 ETag/Last-Modified，保守重扫）· 未变化跳过 ${stats.unchanged} · 请求失败 ${stats.error}（保守重扫）`;
  discovery.notes = Array.isArray(discovery.notes) ? discovery.notes : [];
  discovery.notes.push(note);
  discovery.changeMode = mode;
  discovery.changeFilteredOut = urls.length - kept.length;
  if (!kept.length) throw new Error('增量模式：没有发现内容变化的页面（仍可检查 ETag/Last-Modified 状态）；如需全量重扫请将增量模式设为关闭 / No changed pages');
  return kept;
}

async function runFullScanJob(payload = {}) {
  if (batchRunning) throw new Error('已有扫描任务正在运行 / A scan job is already running');
  let job = null;
  if (payload.resume) {
    job = fullScan.loadJob(reportDir());
    if (!job) throw new Error('没有可继续的全站扫描任务 / No full-scan job to resume');
    if (job.status === 'done') throw new Error('上次全站扫描已完成，请开始新任务 / Last full scan is already complete');
    job.status = 'running';
    if (!job.startedAt) job.startedAt = Date.now();
  } else if (payload.retryFailed) {
    job = fullScan.loadJob(reportDir());
    if (!job) throw new Error('没有可重试的全站扫描任务 / No full-scan job to retry');
    if (job.status !== 'done') throw new Error('全站任务尚未完成，请先继续或等待完成 / Full scan is not complete yet');
    const failedUrls = [...new Set((job.failedUrls || []).map((x) => x && x.url).filter(Boolean))];
    if (!failedUrls.length) throw new Error('没有失败页面可重试 / No failed pages to retry');
    const all = fullScan.dedupeResults(fullScan.readResults(reportDir()));
    const failedSet = new Set(failedUrls);
    const kept = all.filter((r) => r && r.ok && !failedSet.has(r.url));
    fullScan.rewriteResults(reportDir(), kept);
    job.queue = failedUrls;
    job.seen = Array.from(new Set([...(job.seen || []), ...failedUrls]));
    job.completed = kept.length;
    job.ok = kept.length;
    job.failed = 0;
    job.failedUrls = [];
    job.totalPlanned = kept.length + failedUrls.length;
    job.retryMode = true;
    job.status = 'running';
    job.startedAt = Date.now();
    job.current = '';
    fullScan.saveJob(reportDir(), job);
    lastBatchReport = null;
  } else {
    const maxUrls = fullScan.clampMaxUrls(payload.maxUrls);
    const rawMode = String(payload.scanMode || 'auto').toLowerCase();
    const scanMode = ['auto', 'sitemap', 'links', 'list'].includes(rawMode) ? rawMode : 'auto';
    let startUrl = '';
    let discovery;
    if (scanMode === 'list') {
      discovery = buildFullScanListDiscovery(payload, maxUrls);
      startUrl = discovery.startUrl;
    } else {
      startUrl = normalizeCrawlerUrl(payload.startUrl || '');
      sendProgress({ phase: 'full-discover', message: scanMode === 'links' ? '正在读取 robots.txt 并准备同站链接扫描…' : '正在完整读取 robots.txt / sitemap / sitemapindex…', startUrl });
      discovery = await discoverFullSiteUrls(startUrl, {
        maxUrls,
        mode: scanMode === 'links' ? 'links' : (scanMode === 'sitemap' ? 'sitemap' : 'auto'),
        includePatterns: (payload.filters && payload.filters.includePatterns) || [],
        excludePatterns: (payload.filters && payload.filters.excludePatterns) || [],
        skipQuery: !!(payload.filters && payload.filters.skipQuery),
        lastmodDays: (payload.filters && payload.filters.lastmodDays) || 0,
        dedupeParams: !(payload.filters && payload.filters.dedupeParams === false),
        includeSubdomains: !!(payload.filters && payload.filters.includeSubdomains),
        changeMode: (payload.filters && payload.filters.changeMode) || 'off',
        onProgress: (p) => sendProgress(p),
      });
      if (!discovery.urls.length && scanMode === 'sitemap') throw new Error('未发现可用的 sitemap URL，或 sitemap URL 被筛选条件全部过滤；请调整路径 / lastmod 条件，或改用「自动」「同站链接」模式 / No sitemap URLs found');
      if (!discovery.urls.length) throw new Error('筛选后没有可扫描的 URL，请检查包含/排除路径或近 N 天更新条件 / No URLs left after filters');
    }
    discovery.urls = await prefilterFullScanUrls(discovery.urls, discovery, reportDir());
    job = fullScan.newJob({
      startUrl,
      maxUrls,
      pageType: payload.pageType,
      scanMode,
      maxDepth: payload.maxDepth,
      settleMs: payload.settleMs,
      retries: payload.retries,
      filters: discovery.filters || normalizeFilters(payload.filters || {}),
      thresholdOverrides: payload.thresholdOverrides || {},
      pageThresholdOverrides: payload.pageThresholdOverrides || {},
    }, discovery);
    fullScan.clearJob(reportDir());
    fullScan.saveJob(reportDir(), job);
    lastBatchReport = null;
  }
  batchRunning = true;
  fullScanRunning = true;
  fullScanPauseRequested = false;
  const settleMs = process.env.INDEXGUARD_FULL_SETTLE_MS != null ? Math.max(0, Number(process.env.INDEXGUARD_FULL_SETTLE_MS) || 0) : Math.max(0, Math.min(10000, Number(job.settleMs) || 0));
  const retries = process.env.INDEXGUARD_FULL_RETRIES != null ? Math.max(0, Math.min(3, Number(process.env.INDEXGUARD_FULL_RETRIES) || 0)) : Math.max(0, Math.min(3, Number(job.retries) || 0));
  let sinceSave = 0;
  try {
    while (job.queue.length) {
      if (fullScanPauseRequested) break;
      const url = job.queue.shift();
      job.current = url;
      const startedAt = job.startedAt || Date.now();
      const scanOptions = {
        pageType: job.pageType,
        settleMs,
        loadTimeoutMs: 30000,
        scanTimeoutMs: 25000,
        pageThresholdOverrides: job.pageThresholdOverrides || {},
      };
      sendProgress({ phase: 'full-progress', index: job.completed + 1, total: job.totalPlanned, completed: job.completed, ok: job.ok, failed: job.failed, url, startedAt, elapsedMs: Date.now() - startedAt });
      let result = await batch.scanOne(url, scanOptions);
      let attempts = 1;
      while (!result.ok && attempts <= retries && !fullScanPauseRequested) {
        attempts += 1;
        sendProgress({ phase: 'full-progress', index: job.completed + 1, total: job.totalPlanned, completed: job.completed, ok: job.ok, failed: job.failed, url, retryAttempt: attempts, startedAt, elapsedMs: Date.now() - startedAt });
        result = await batch.scanOne(url, scanOptions);
      }
      result.attempts = attempts;
      // Full-site link mode: keep expanding same-host links from every scanned page up to maxUrls.
      if (!job.retryMode && job.source === 'links' && result.ok && Array.isArray(result.links)) {
        const baseDepth = Number(job.depths[url] || 0);
        const maxDepth = Number.isFinite(Number(job.maxDepth)) ? Number(job.maxDepth) : 4;
        const seenSet = new Set(job.seen);
        const filters = job.filters || {};
        for (const link of result.links) {
          if (job.seen.length >= job.maxUrls) break;
          if (baseDepth + 1 > maxDepth) break;
          let normalized;
          try { normalized = canonicalizeCrawlUrl(normalizeCrawlerUrl(link), filters); } catch (e) { continue; }
          let parsed;
          try { parsed = new URL(normalized); } catch (e) { continue; }
          if (!isHostAllowed(parsed.host, job.host, !!filters.includeSubdomains)) continue;
          if (isDisallowed(normalized, job.robotsRules || { disallow: [], allow: [] })) continue;
          if (!urlMatchesFilters(normalized, filters)) continue;
          if (seenSet.has(normalized)) continue;
          seenSet.add(normalized);
          job.seen.push(normalized);
          job.depths[normalized] = baseDepth + 1;
          job.queue.push(normalized);
          job.totalPlanned += 1;
        }
      }
      let sameHostLinks = [];
      if (Array.isArray(result.links)) {
        const seenLinks = new Set();
        const filters = job.filters || {};
        for (const link of result.links) {
          if (sameHostLinks.length >= 200) break;
          let normalized;
          try { normalized = canonicalizeCrawlUrl(normalizeCrawlerUrl(link), filters); } catch (e) { continue; }
          try { if (!isHostAllowed(new URL(normalized).host, job.host, !!filters.includeSubdomains)) continue; } catch (e) { continue; }
          if (seenLinks.has(normalized)) continue;
          seenLinks.add(normalized);
          sameHostLinks.push(normalized);
        }
      }
      const record = {
        ok: result.ok,
        url: result.url,
        finalUrl: result.finalUrl,
        report: result.report,
        metrics: result.metrics,
        links: sameHostLinks,
        error: result.error,
        durationMs: result.durationMs,
        attempts,
      };
      fullScan.appendResult(reportDir(), record);
      job.completed += 1;
      if (result.ok) job.ok += 1;
      else {
        job.failed += 1;
        if (job.failedUrls.length < 2000) job.failedUrls.push({ url, error: result.error || 'scan failed' });
      }
      job.current = '';
      sinceSave += 1;
      if (sinceSave >= 25) { fullScan.saveJob(reportDir(), job); sinceSave = 0; }
      sendProgress({
        phase: result.ok ? 'full-page-done' : 'full-page-error',
        index: job.completed, total: job.totalPlanned, completed: job.completed, ok: job.ok, failed: job.failed,
        url, score: result.ok ? result.report.score : null, grade: result.ok ? result.report.grade : null, error: result.error || '',
      });
    }

    if (fullScanPauseRequested) {
      job.status = 'paused';
      fullScan.saveJob(reportDir(), job);
      sendProgress({ phase: 'full-paused', message: '全站扫描已暂停，进度已保存', job: fullScan.summarizeJob(job) });
      return { ok: true, paused: true, job: fullScan.summarizeJob(job) };
    }

    job.status = 'done';
    job.current = '';
    fullScan.saveJob(reportDir(), job);
    sendProgress({ phase: 'full-finalizing', message: '全站页面扫描完成，正在聚合结果并生成汇总…', completed: job.completed, total: job.totalPlanned });
    const rawResults = fullScan.dedupeResults(fullScan.readResults(reportDir()));
    const results = batch.enrichWithHistory(rawResults, reportDir());
    const discovery = { ...(job.discovery || {}), source: job.source, depths: job.depths || {} };
    let report = batch.buildBatchReport({ startUrl: job.startUrl, source: job.source, discovery, results });
    report = fullScan.compactFullReport(report);
    report.fullScan = true;
    report.detailFile = 'full-scan-results.jsonl';
    report.scanMode = job.scanMode || 'auto';
    report.filters = job.filters || null;
    report.maxDepth = job.maxDepth;
    report.totalDiscovered = job.totalPlanned;
    report.pageThresholdOverrides = job.pageThresholdOverrides || {};
    report.siteMetrics = batch.computeSiteMetrics(job.startUrl, results, discovery);
    report.siteEvaluation = await batch.evaluateSiteInWindow(report.siteMetrics, job.thresholdOverrides || {});
    lastBatchReport = report;
    try { fullScan.recordStateFromReport(reportDir(), report); } catch (e) {}
    const out = fullScan.publicResult(job, report);
    sendProgress({ phase: 'full-done', message: `全站扫描完成：${report.summary.ok}/${report.summary.total} 页成功${report.summary.failed ? `，${report.summary.failed} 页失败` : ''}`, summary: report.summary, completed: job.completed, total: job.totalPlanned });
    return out;
  } finally {
    batchRunning = false;
    fullScanRunning = false;
    fullScanPauseRequested = false;
  }
}

function schedulesPath() {
  return path.join(reportDir(), 'schedules.json');
}

function loadSchedules() {
  try {
    const list = JSON.parse(fs.readFileSync(schedulesPath(), 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch (e) { return []; }
}

function saveSchedules(list) {
  fs.mkdirSync(reportDir(), { recursive: true });
  fs.writeFileSync(schedulesPath(), JSON.stringify(list || [], null, 2), 'utf8');
  if (dashboardWindow && !dashboardWindow.isDestroyed()) dashboardWindow.webContents.send('schedules-updated', list || []);
}

async function executeScheduleTask(task) {
  if (task.kind === 'full') {
    sendProgress({ phase: 'full-discover', message: '定时巡检：启动全站全量扫描…', startUrl: task.startUrl });
    const res = await runFullScanJob({
      startUrl: task.startUrl,
      urlList: task.urlList,
      scanMode: task.scanMode || 'auto',
      maxUrls: task.maxUrls,
      maxDepth: task.maxDepth,
      settleMs: task.settleMs,
      retries: task.retries,
      pageType: task.pageType,
      filters: task.filters || {},
      thresholdOverrides: task.thresholdOverrides || {},
      pageThresholdOverrides: task.pageThresholdOverrides || {},
    });
    if (!res || !res.ok) return res;
    if (!lastBatchReport) throw new Error('全站扫描报告生成失败 / Full-scan report missing');
    return { ...res, report: lastBatchReport };
  }
  const common = {
    pageType: task.pageType,
    maxPages: task.maxPages,
    thresholdOverrides: task.thresholdOverrides || {},
    pageThresholdOverrides: task.pageThresholdOverrides || {},
  };
  if (task.kind === 'site') {
    sendProgress({ phase: 'discover', message: '定时巡检：正在发现站点 URL…', startUrl: task.startUrl });
    const discovery = await discoverSiteUrls(task.startUrl, task.maxPages);
    if (!discovery.urls.length) throw new Error('未发现可扫描的站内页面 / No same-host pages discovered');
    return await runBatch({ ...common, urls: discovery.urls, startUrl: discovery.startUrl, discovery });
  }
  return await runBatch({ ...common, urls: task.urls });
}

async function runScheduleTask(task, options = {}) {
  try {
    sendProgress({ phase: 'schedule', message: `定时巡检开始：${task.startUrl || (task.urls && task.urls[0]) || ''}`, taskId: task.id });
    const res = await executeScheduleTask(task);
    if (!res || !res.ok) throw new Error((res && res.error) || 'scan failed');
    const summary = (res.report && res.report.summary) || {};
    if (!summary.total || summary.ok === 0) throw new Error(`全部页面扫描失败（0/${summary.total || 0}）`);
    let reportBase = '';
    if (options.exportReport !== false) {
      const exported = await batch.exportBatchReport(res.report, reportDir(), ['html', 'md', 'json', 'pdf'], loadBranding());
      reportBase = exported.base || '';
      batch.pruneReports(reportDir(), reportKeep());
    }
    const failed = Number(summary.failed || 0);
    const partial = failed > 0 || !!res.report.cancelled;
    const status = partial ? 'partial' : 'ok';
    const errorMsg = partial ? `${failed}/${summary.total} 页面失败${res.report.cancelled ? '（已取消）' : ''}` : '';
    const updated = loadSchedules().map((item) => item.id === task.id ? scheduler.markRun(item, { ok: true, status, error: errorMsg, reportBase }) : item);
    saveSchedules(updated);
    const suffix = partial ? `（部分失败 ${errorMsg}）` : '';
    sendProgress({ phase: 'schedule-done', ok: true, partial, taskId: task.id, reportBase, message: `运行完成${suffix}：${task.startUrl || (task.urls && task.urls[0]) || ''}${reportBase ? ` · 报告：${reportBase}` : ''}` });
    notify(partial ? 'IndexGuard 定时巡检部分失败' : 'IndexGuard 定时巡检完成', `${task.startUrl || (task.urls && task.urls[0]) || ''}${partial ? ` · ${errorMsg}` : ''}`);
    return { ok: true, partial, reportBase, summary };
  } catch (error) {
    const message = String(error && error.message || error);
    const updated = loadSchedules().map((item) => item.id === task.id ? scheduler.markRun(item, { ok: false, status: 'error', error: message }) : item);
    saveSchedules(updated);
    sendProgress({ phase: 'schedule-done', ok: false, taskId: task.id, error: message, message: `运行失败：${message}` });
    notify('IndexGuard 定时巡检失败', `${task.startUrl || (task.urls && task.urls[0]) || ''} · ${message}`);
    return { ok: false, error: message };
  }
}

async function tickSchedules() {
  if (batchRunning) return;
  if (process.env.INDEXGUARD_ENFORCE_PRO === '1' && !licenseSummary().pro) return;
  const list = loadSchedules();
  const due = scheduler.dueTasks(list);
  if (!due.length) return;
  await runScheduleTask(due[0]);
}

function normalizeUrl(raw) {
  let value = String(raw || '').trim();
  if (!value) throw new Error('请输入网址 / Enter a URL');
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !/^https?:\/\//i.test(value)) throw new Error('仅支持 http/https 网址');
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  const parsed = new URL(value);
  if (!/^https?:$/.test(parsed.protocol)) throw new Error('仅支持 http/https 网址');
  return parsed.toString();
}

function createDashboard() {
  dashboardWindow = new BrowserWindow({
    show: process.env.INDEXGUARD_SMOKE !== '1',
    width: 980,
    height: 720,
    minWidth: 760,
    minHeight: 560,
    title: 'IndexGuard Studio',
    backgroundColor: '#0b1220',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  dashboardWindow.loadFile(path.join(__dirname, 'index.html'));
  dashboardWindow.on('close', (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      dashboardWindow.hide();
      if (!trayHintShown) {
        trayHintShown = true;
        notify('IndexGuard Studio 已最小化到托盘', '应用仍在后台运行，点击菜单栏托盘图标可恢复窗口。');
      }
    }
  });
  dashboardWindow.on('closed', () => { dashboardWindow = null; });
}

async function openAudit(rawUrl, options = {}) {
  const url = normalizeUrl(rawUrl);
  const core = fs.readFileSync(CORE_PATH, 'utf8');
  const win = new BrowserWindow({
    show: process.env.INDEXGUARD_SMOKE !== '1',
    width: 1440,
    height: 960,
    title: `IndexGuard · ${url}`,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  auditWindows.add(win);
  win.on('closed', () => auditWindows.delete(win));
  let autoRan = false;
  const inject = async () => {
    if (win.isDestroyed()) return;
    try {
      await win.webContents.executeJavaScript(core, true);
      if (!autoRan && options.autoScan !== false) {
        autoRan = true;
        await new Promise((r) => setTimeout(r, 350));
        if (win.isDestroyed()) return;
        await win.webContents.executeJavaScript(`(async () => {
          try {
            const api = window.__INDEXGUARD_LITE__;
            if (!api) return { ok: false, error: 'core api unavailable' };
            if (typeof api.openPanel === 'function') api.openPanel();
            const res = await api.scan({ pageType: ${JSON.stringify(options.pageType || 'website')} });
            return { ok: !!(res && res.ok), score: res && res.report && res.report.score };
          } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
        })()`, true);
      }
    } catch (error) {
      if (dashboardWindow && !dashboardWindow.isDestroyed()) {
        dashboardWindow.webContents.send('audit-error', String(error && error.message || error));
      }
    }
  };
  win.webContents.on('did-finish-load', inject);
  await win.loadURL(url);
  return { ok: true, url, autoScan: options.autoScan !== false };
}

app.whenReady().then(() => {
  ipcMain.handle('core-version', () => coreVersion());
  ipcMain.handle('threshold-schema', () => loadThresholdsSchema());
  ipcMain.handle('open-audit', async (_event, url, options = {}) => {
    try {
      return await openAudit(url, options || {});
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('open-external', (_event, url) => {
    const target = String(url || '');
    if (/^https?:\/\//.test(target)) return shell.openExternal(target);
    return false;
  });
  ipcMain.handle('report-dir', () => reportDir());
  ipcMain.handle('open-report-dir', async () => {
    const dir = reportDir();
    fs.mkdirSync(dir, { recursive: true });
    return shell.openPath(dir);
  });
  ipcMain.handle('batch-scan', async (_event, payload = {}) => {
    try {
      assertPro('批量扫描 / Batch scan');
      return await runBatch({
        urls: payload.urls || '',
        pageType: payload.pageType || 'website',
        maxPages: payload.maxPages || 50,
        retries: payload.retries,
        thresholdOverrides: payload.thresholdOverrides || {},
        pageThresholdOverrides: payload.pageThresholdOverrides || {},
      });
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('batch-retry-failed', async () => {
    try {
      assertPro('失败重试 / Retry failed');
      if (batchRunning) throw new Error('已有批量任务正在运行 / A batch job is already running');
      if (lastBatchReport && lastBatchReport.fullScan) return await runFullScanJob({ retryFailed: true });
      if (!lastBatchReport) {
        const job = fullScan.loadJob(reportDir());
        if (job && job.status === 'done' && Array.isArray(job.failedUrls) && job.failedUrls.length) {
          return await runFullScanJob({ retryFailed: true });
        }
        throw new Error('尚未生成批量报告 / No batch report yet');
      }
      const failed = (lastBatchReport.pages || []).filter((p) => !p.ok).map((p) => p.url);
      if (!failed.length) return { ok: false, error: '没有失败页面可重试 / No failed pages to retry' };
      const base = lastBatchOptions || {};
      return await runBatch({
        ...base,
        urls: failed.join('\n'),
        maxPages: failed.length,
        mergeReport: lastBatchReport,
      });
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('batch-cancel', () => {
    if (fullScanRunning) {
      fullScanPauseRequested = true;
      return { ok: true, running: true, pausing: true };
    }
    if (batchRunning) batchCancelRequested = true;
    return { ok: true, running: batchRunning };
  });
  ipcMain.handle('full-scan-status', () => {
    const lic = licenseSummary();
    return { ok: true, job: fullScan.summarizeJob(fullScan.loadJob(reportDir())), enforcement: lic.enforcement, pro: lic.pro };
  });
  ipcMain.handle('full-scan-start', async (_event, payload = {}) => {
    try {
      assertPro('全站全量扫描 / Full-site scan');
      return await runFullScanJob(payload || {});
    } catch (error) {
      try {
        const job = fullScan.loadJob(reportDir());
        if (job && job.status === 'running') { job.status = 'paused'; fullScan.saveJob(reportDir(), job); }
      } catch (e) {}
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('full-scan-pause', () => {
    if (!fullScanRunning) return { ok: false, error: '当前没有正在运行的全站扫描 / No full-scan job running' };
    fullScanPauseRequested = true;
    return { ok: true, pausing: true };
  });
  ipcMain.handle('full-scan-discard', () => {
    if (batchRunning) return { ok: false, error: '扫描正在运行，无法清空任务 / A scan is running' };
    fullScan.clearJob(reportDir());
    return { ok: true };
  });
  ipcMain.handle('open-login-window', async (_event, payload = {}) => {
    try {
      const url = normalizeUrl(payload.url || '');
      const origin = new URL(url).origin;
      let win = [...loginWindows].find((w) => !w.isDestroyed() && w.__indexguardOrigin === origin);
      if (win) {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
        win.loadURL(url).catch(() => {});
        return { ok: true, reused: true };
      }
      win = new BrowserWindow({
        show: process.env.INDEXGUARD_SMOKE !== '1',
        width: 1200,
        height: 850,
        title: `登录 · ${url}`,
        autoHideMenuBar: true,
        backgroundColor: '#ffffff',
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
      });
      win.__indexguardOrigin = origin;
      loginWindows.add(win);
      win.on('closed', () => loginWindows.delete(win));
      await win.loadURL(url).catch(() => {});
      return { ok: true };
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('open-report', async (_event, payload = {}) => {
    try {
      const base = String(payload.base || '');
      const format = String(payload.format || 'html').toLowerCase();
      if (!/^indexguard-batch-[A-Za-z0-9._-]+$/.test(base) || !['html', 'md', 'json', 'pdf'].includes(format)) throw new Error('无效的报告文件名');
      const file = path.join(reportDir(), `${base}.${format}`);
      if (!fs.existsSync(file)) throw new Error('报告文件不存在：' + path.basename(file));
      const err = await shell.openPath(file);
      return err ? { ok: false, error: err } : { ok: true, file };
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('site-scan', async (_event, payload = {}) => {
    try {
      assertPro('站点扫描 / Site scan');
      const startUrl = payload.startUrl || '';
      const maxPages = Math.max(1, Math.min(50, Number.parseInt(payload.maxPages, 10) || 20));
      sendProgress({ phase: 'discover', message: '正在读取 robots.txt / sitemap.xml 或站内链接…', startUrl });
      const discovery = await discoverSiteUrls(startUrl, maxPages);
      if (!discovery.urls.length) throw new Error('未发现可扫描的站内页面 / No same-host pages discovered');
      const res = await runBatch({
        urls: discovery.urls,
        pageType: payload.pageType || 'website',
        maxPages,
        retries: payload.retries,
        startUrl: discovery.startUrl,
        discovery,
        thresholdOverrides: payload.thresholdOverrides || {},
        pageThresholdOverrides: payload.pageThresholdOverrides || {},
      });
      return { ...res, discovery };
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('export-batch', async (_event, payload = {}) => {
    try {
      assertPro('报告导出 / Report export');
      if (!lastBatchReport) throw new Error('尚未生成批量报告 / No batch report yet');
      const formats = Array.isArray(payload.formats) && payload.formats.length ? payload.formats : ['html', 'md', 'json', 'pdf'];
      const out = await batch.exportBatchReport(lastBatchReport, reportDir(), formats, loadBranding());
      const pruned = batch.pruneReports(reportDir(), reportKeep());
      return { ok: true, ...out, pruned };
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('branding-get', () => loadBranding());
  ipcMain.handle('branding-save', (_event, payload = {}) => {
    try { return { ok: true, branding: saveBranding(payload) }; }
    catch (error) { return { ok: false, error: String(error && error.message || error) }; }
  });
  ipcMain.handle('license-get', () => licenseSummary());
  ipcMain.handle('license-activate', async (_event, key) => {
    const raw = String(key || '').trim();
    if (!/^IG1(-[A-Z0-9]{4}){3,}$/i.test(raw)) return { ok: false, error: '授权码格式不正确，请检查是否完整复制。' };
    const verified = await verifyLicenseKey(raw);
    if (!verified.ok) return verified;
    const saved = {
      key: raw,
      plan: verified.data.plan || 'pro',
      planName: verified.data.planName || verified.data.plan || 'Pro',
      label: verified.data.label || '',
      expiresAt: verified.data.expiresAt || null,
      verifiedAt: verified.data.verifiedAt || new Date().toISOString(),
    };
    fs.mkdirSync(reportDir(), { recursive: true });
    fs.writeFileSync(licensePath(), JSON.stringify(saved, null, 2), 'utf8');
    return { ok: true, license: licenseSummary() };
  });
  ipcMain.handle('license-clear', () => {
    try { fs.unlinkSync(licensePath()); } catch (e) {}
    return { ok: true, license: licenseSummary() };
  });
  ipcMain.handle('schedule-list', () => loadSchedules());
  ipcMain.handle('schedule-add', (_event, payload = {}) => {
    try {
      assertPro('定时巡检 / Scheduled audit');
      const list = loadSchedules();
      const task = scheduler.normalizeTask(payload);
      list.push(task);
      saveSchedules(list);
      return { ok: true, task, tasks: list };
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('schedule-remove', (_event, id) => {
    const list = loadSchedules().filter((task) => task.id !== id);
    saveSchedules(list);
    return { ok: true, tasks: list };
  });
  ipcMain.handle('schedule-toggle', (_event, id) => {
    const now = Date.now();
    const list = loadSchedules().map((task) => {
      if (task.id !== id) return task;
      const enabled = !(task.enabled !== false);
      return {
        ...task,
        enabled,
        nextRunAt: enabled ? new Date(now + (Number(task.intervalMinutes) || 60) * 60 * 1000).toISOString() : task.nextRunAt,
      };
    });
    saveSchedules(list);
    return { ok: true, tasks: list };
  });
  ipcMain.handle('schedule-update', (_event, payload = {}) => {
    try {
      const list = loadSchedules();
      let found = false;
      const updated = list.map((task) => {
        if (task.id !== payload.id) return task;
        found = true;
        const next = { ...task };
        if (payload.intervalMinutes != null) {
          next.intervalMinutes = scheduler.clampInt(payload.intervalMinutes, 5, 10080, task.intervalMinutes || 60);
          next.nextRunAt = new Date(Date.now() + next.intervalMinutes * 60 * 1000).toISOString();
        }
        if (payload.enabled != null) next.enabled = !!payload.enabled;
        if (payload.thresholdOverrides && typeof payload.thresholdOverrides === 'object') next.thresholdOverrides = payload.thresholdOverrides;
        if (payload.pageThresholdOverrides && typeof payload.pageThresholdOverrides === 'object') next.pageThresholdOverrides = payload.pageThresholdOverrides;
        if (payload.maxPages != null) next.maxPages = scheduler.clampInt(payload.maxPages, 1, 50, task.maxPages || 20);
        if (next.kind === 'full') {
          if (payload.scanMode != null) {
            const mode = String(payload.scanMode).toLowerCase();
            next.scanMode = ['auto', 'sitemap', 'links', 'list'].includes(mode) ? mode : next.scanMode || 'auto';
          }
          if (payload.maxUrls != null) next.maxUrls = scheduler.clampInt(payload.maxUrls, 1, 50000, task.maxUrls || 10000);
          if (payload.maxDepth != null) next.maxDepth = scheduler.clampInt(payload.maxDepth, 0, 10, task.maxDepth != null ? task.maxDepth : 4);
          if (payload.settleMs != null) next.settleMs = scheduler.clampInt(payload.settleMs, 0, 10000, task.settleMs != null ? task.settleMs : 300);
          if (payload.retries != null) next.retries = scheduler.clampInt(payload.retries, 0, 3, task.retries != null ? task.retries : 1);
          if (payload.filters && typeof payload.filters === 'object') next.filters = scheduler.normalizeFullFilters({ ...(task.filters || {}), ...payload.filters });
          if (payload.urlList != null) {
            const lines = Array.isArray(payload.urlList) ? payload.urlList : String(payload.urlList).split(/\r?\n/);
            next.urlList = lines.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 50000).join('\n');
          }
          if (payload.startUrl != null) {
            const start = String(payload.startUrl).trim();
            if (start && next.scanMode !== 'list') next.startUrl = start;
          }
          if (next.scanMode === 'list') {
            if (!String(next.urlList || '').trim()) throw new Error('URL 清单不能为空 / urlList required');
            next.startUrl = String(next.urlList).split('\n')[0].trim();
          } else if (!String(next.startUrl || '').trim()) {
            throw new Error('站点地址不能为空 / startUrl required');
          }
        } else if (next.kind === 'site') {
          if (payload.startUrl != null) {
            const start = String(payload.startUrl).trim();
            if (!start) throw new Error('站点地址不能为空 / startUrl required');
            next.startUrl = start;
          }
        } else {
          if (payload.urls != null) {
            const list = Array.isArray(payload.urls) ? payload.urls : String(payload.urls).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
            if (!list.length) throw new Error('至少填写一个 URL / urls required');
            next.urls = list.slice(0, 50);
            next.startUrl = next.urls[0];
          }
        }
        return next;
      });
      if (!found) return { ok: false, error: '定时任务不存在 / Schedule not found' };
      saveSchedules(updated);
      return { ok: true, tasks: updated };
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('schedule-run-now', async (_event, id) => {
    try {
      assertPro('定时巡检 / Scheduled audit');
      if (batchRunning) throw new Error('已有批量任务正在运行 / A batch job is already running');
      const task = loadSchedules().find((item) => item.id === id);
      if (!task) throw new Error('定时任务不存在 / Schedule not found');
      return await runScheduleTask(task);
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('backup-export', async (_event, payload = {}) => {
    try {
      const local = payload.localSettings && typeof payload.localSettings === 'object' ? payload.localSettings : {};
      let history = {};
      try { history = JSON.parse(fs.readFileSync(path.join(reportDir(), 'history.json'), 'utf8')) || {}; } catch (e) { history = {}; }
      const data = {
        schema: 'indexguard.desktop-backup/v1',
        exportedAt: new Date().toISOString(),
        app: { coreVersion: coreVersion(), desktopVersion: (() => { try { return require('./package.json').version; } catch (e) { return ''; } })() },
        settings: {
          siteThresholds: local.siteThresholds && typeof local.siteThresholds === 'object' ? local.siteThresholds : {},
          pageThresholds: local.pageThresholds && typeof local.pageThresholds === 'object' ? local.pageThresholds : {},
        },
        branding: loadBranding(),
        schedules: loadSchedules(),
        history,
      };
      let target = payload.filePath ? String(payload.filePath) : '';
      if (!target) {
        const picked = await dialog.showSaveDialog(dashboardWindow, {
          title: '导出配置与历史备份',
          defaultPath: path.join(reportDir(), `indexguard-backup-${Date.now()}.json`),
          filters: [{ name: 'JSON', extensions: ['json'] }],
        });
        if (picked.canceled || !picked.filePath) return { ok: false, canceled: true };
        target = picked.filePath;
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, JSON.stringify(data, null, 2), 'utf8');
      return { ok: true, filePath: target, summary: { schedules: data.schedules.length, historyUrls: Object.keys(history).length, siteThresholds: Object.keys(data.settings.siteThresholds).length, pageThresholds: Object.keys(data.settings.pageThresholds).length } };
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('backup-import', async (_event, payload = {}) => {
    try {
      let source = payload.filePath ? String(payload.filePath) : '';
      if (!source) {
        const picked = await dialog.showOpenDialog(dashboardWindow, {
          title: '导入配置与历史备份',
          properties: ['openFile'],
          filters: [{ name: 'JSON', extensions: ['json'] }],
        });
        if (picked.canceled || !picked.filePaths || !picked.filePaths[0]) return { ok: false, canceled: true };
        source = picked.filePaths[0];
      }
      const data = JSON.parse(fs.readFileSync(source, 'utf8'));
      if (!data || data.schema !== 'indexguard.desktop-backup/v1') throw new Error('不是有效的 IndexGuard 备份文件');
      const branding = saveBranding(data.branding || {});
      const schedules = Array.isArray(data.schedules) ? data.schedules.map((t) => { try { return scheduler.normalizeTask(t); } catch (e) { return null; } }).filter(Boolean) : [];
      saveSchedules(schedules);
      if (data.history && typeof data.history === 'object' && !Array.isArray(data.history)) {
        fs.mkdirSync(reportDir(), { recursive: true });
        fs.writeFileSync(path.join(reportDir(), 'history.json'), JSON.stringify(data.history, null, 2), 'utf8');
      }
      return { ok: true, branding, schedules, localSettings: data.settings && typeof data.settings === 'object' ? data.settings : {}, historyUrls: data.history && typeof data.history === 'object' ? Object.keys(data.history).length : 0 };
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  createDashboard();
  createTray();
  const tickMs = Math.max(100, Number.parseInt(process.env.INDEXGUARD_SCHEDULE_TICK_MS, 10) || 30000);
  const firstTickMs = Math.max(0, Number.parseInt(process.env.INDEXGUARD_SCHEDULE_FIRST_TICK_MS, 10) || 4000);
  scheduleTimer = setInterval(() => { tickSchedules().catch(() => {}); }, tickMs);
  setTimeout(() => { tickSchedules().catch(() => {}); }, firstTickMs);
  app.on('activate', () => {
    showDashboard();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  if (scheduleTimer) clearInterval(scheduleTimer);
  scheduleTimer = null;
});

app.on('window-all-closed', () => {
  if (batchRunning || tray) return;
  if (process.platform !== 'darwin') app.quit();
});
