'use strict';

function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeFilterList(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  return list.map((x) => String(x).trim()).filter(Boolean).slice(0, 100);
}

function normalizeFullFilters(input = {}) {
  return {
    includePatterns: normalizeFilterList(input.includePatterns),
    excludePatterns: normalizeFilterList(input.excludePatterns),
    skipQuery: !!input.skipQuery,
    lastmodDays: clampInt(input.lastmodDays, 0, 3650, 0),
    dedupeParams: input.dedupeParams !== false,
    includeSubdomains: !!input.includeSubdomains,
    changeMode: ['off', 'changed', 'issues'].includes(input.changeMode) ? input.changeMode : 'off',
  };
}

function normalizeTask(input = {}, now = Date.now()) {
  const rawKind = String(input.kind || '').toLowerCase();
  const kind = rawKind === 'batch' ? 'batch' : (rawKind === 'full' ? 'full' : 'site');
  const intervalMinutes = clampInt(input.intervalMinutes, 5, 10080, 60);
  const urls = Array.isArray(input.urls) ? input.urls : String(input.urls || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  if (kind === 'full') {
    const scanMode = ['auto', 'sitemap', 'links', 'list'].includes(String(input.scanMode || '').toLowerCase()) ? String(input.scanMode).toLowerCase() : 'auto';
    const urlListLines = Array.isArray(input.urlList)
      ? input.urlList
      : String(input.urlList || '').split(/\r?\n/);
    const urlList = urlListLines.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 50000);
    const startUrl = String(input.startUrl || '').trim() || (scanMode === 'list' && urlList[0] ? urlList[0] : '');
    if (scanMode === 'list' && !urlList.length) throw new Error('全站定时任务需要 URL 清单 / Full schedule needs urlList');
    if (scanMode !== 'list' && !startUrl) throw new Error('全站定时任务需要站点起始 URL / Full schedule needs startUrl');
    const task = {
      id: input.id || `sch_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      kind,
      startUrl,
      urls: [],
      maxPages: clampInt(input.maxPages, 1, 50, 20),
      maxUrls: clampInt(input.maxUrls, 1, 50000, 10000),
      scanMode,
      urlList: urlList.join('\n'),
      maxDepth: clampInt(input.maxDepth, 0, 10, 4),
      settleMs: clampInt(input.settleMs, 0, 10000, 300),
      retries: clampInt(input.retries, 0, 3, 1),
      filters: normalizeFullFilters(input.filters),
      pageType: ['website', 'landing', 'tool', 'game'].includes(input.pageType) ? input.pageType : 'website',
      intervalMinutes,
      enabled: input.enabled !== false,
      createdAt: input.createdAt || new Date(now).toISOString(),
      lastRunAt: input.lastRunAt || null,
      lastStatus: input.lastStatus || 'pending',
      lastError: input.lastError || '',
      lastReportBase: input.lastReportBase || '',
      thresholdOverrides: input.thresholdOverrides && typeof input.thresholdOverrides === 'object' && !Array.isArray(input.thresholdOverrides) ? input.thresholdOverrides : {},
      pageThresholdOverrides: input.pageThresholdOverrides && typeof input.pageThresholdOverrides === 'object' && !Array.isArray(input.pageThresholdOverrides) ? input.pageThresholdOverrides : {},
      runHistory: Array.isArray(input.runHistory) ? input.runHistory.slice(-20) : [],
      nextRunAt: input.nextRunAt || new Date(now + intervalMinutes * 60 * 1000).toISOString(),
    };
    return task;
  }
  const startUrl = String(input.startUrl || '').trim() || (kind === 'batch' && urls[0] ? urls[0] : '');
  if (!startUrl && !urls.length) throw new Error('定时任务需要 siteUrl 或 urls / Schedule needs siteUrl or urls');
  return {
    id: input.id || `sch_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    kind,
    startUrl,
    urls: urls.slice(0, 50),
    maxPages: clampInt(input.maxPages, 1, 50, 20),
    pageType: ['website', 'landing', 'tool', 'game'].includes(input.pageType) ? input.pageType : 'website',
    intervalMinutes,
    enabled: input.enabled !== false,
    createdAt: input.createdAt || new Date(now).toISOString(),
    lastRunAt: input.lastRunAt || null,
    lastStatus: input.lastStatus || 'pending',
    lastError: input.lastError || '',
    lastReportBase: input.lastReportBase || '',
    thresholdOverrides: input.thresholdOverrides && typeof input.thresholdOverrides === 'object' && !Array.isArray(input.thresholdOverrides) ? input.thresholdOverrides : {},
    pageThresholdOverrides: input.pageThresholdOverrides && typeof input.pageThresholdOverrides === 'object' && !Array.isArray(input.pageThresholdOverrides) ? input.pageThresholdOverrides : {},
    runHistory: Array.isArray(input.runHistory) ? input.runHistory.slice(-20) : [],
    nextRunAt: input.nextRunAt || new Date(now + intervalMinutes * 60 * 1000).toISOString(),
  };
}

function isDue(task, now = Date.now()) {
  if (!task || task.enabled === false) return false;
  const next = Date.parse(task.nextRunAt || '');
  return !Number.isFinite(next) || next <= now;
}

function markRun(task, result = {}, now = Date.now()) {
  const status = result.status || (result.ok ? 'ok' : 'error');
  const lastRunAt = new Date(now).toISOString();
  const lastError = status === 'ok' ? '' : String(result.error || (status === 'partial' ? '部分页面失败' : 'unknown error'));
  const entry = { at: lastRunAt, status, error: lastError, reportBase: result.reportBase || '' };
  const history = Array.isArray(task.runHistory) ? task.runHistory.slice() : [];
  history.push(entry);
  while (history.length > 20) history.shift();
  return {
    ...task,
    lastRunAt,
    lastStatus: status,
    lastError,
    lastReportBase: result.reportBase || task.lastReportBase || '',
    runHistory: history,
    nextRunAt: new Date(now + (Number(task.intervalMinutes) || 60) * 60 * 1000).toISOString(),
  };
}

function dueTasks(tasks, now = Date.now()) {
  return (Array.isArray(tasks) ? tasks : []).filter((task) => isDue(task, now));
}

module.exports = { normalizeTask, normalizeFullFilters, normalizeFilterList, isDue, markRun, dueTasks, clampInt };
