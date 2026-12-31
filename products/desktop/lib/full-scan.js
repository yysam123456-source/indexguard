'use strict';

const fs = require('node:fs');
const path = require('node:path');

const JOB_SCHEMA = 'indexguard.full-scan-job/v1';
const MAX_URLS_HARD_LIMIT = 50000;

function clampMaxUrls(value) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return 10000;
  return Math.max(1, Math.min(MAX_URLS_HARD_LIMIT, n));
}

function jobPaths(dir) {
  return {
    job: path.join(dir, 'full-scan-job.json'),
    results: path.join(dir, 'full-scan-results.jsonl'),
  };
}

function newJob(input, discovery) {
  const maxUrls = clampMaxUrls(input.maxUrls);
  const urls = Array.isArray(discovery && discovery.urls) ? discovery.urls.slice(0, maxUrls) : [];
  if (!urls.length) throw new Error('未发现可扫描的页面 / No pages discovered');
  const now = new Date().toISOString();
  const depths = {};
  depths[discovery.startUrl || input.startUrl] = 0;
  for (const u of urls) if (depths[u] === undefined) depths[u] = 1;
  const safeDiscovery = {
    startUrl: discovery.startUrl,
    source: discovery.source,
    seedOnly: !!discovery.seedOnly,
    mode: discovery.mode || null,
    robotsStatus: discovery.robotsStatus || 0,
    sitemapStatus: discovery.sitemapStatus || 0,
    sitemapUrlCount: discovery.sitemapUrlCount || 0,
    sitemapLastmodCount: discovery.sitemapLastmodCount || 0,
    disallowedSkipped: discovery.disallowedSkipped || 0,
    sitemapFilesRead: discovery.sitemapFilesRead || 0,
    truncated: !!discovery.truncated,
    filteredOut: discovery.filteredOut || 0,
    lastmodFilteredOut: discovery.lastmodFilteredOut || 0,
    invalidSkipped: discovery.invalidSkipped || 0,
    sitemapRawCount: discovery.sitemapRawCount || 0,
    changeMode: discovery.changeMode || (discovery.filters && discovery.filters.changeMode) || 'off',
    changeFilteredOut: discovery.changeFilteredOut || 0,
    filters: discovery.filters || input.filters || null,
    notes: Array.isArray(discovery.notes) ? discovery.notes : [],
    depths,
  };
  return {
    schema: JOB_SCHEMA,
    id: `full-${Date.now()}`,
    startUrl: discovery.startUrl || input.startUrl,
    origin: new URL(discovery.startUrl || input.startUrl).origin,
    host: new URL(discovery.startUrl || input.startUrl).host,
    maxUrls,
    pageType: input.pageType || 'website',
    source: discovery.source || 'links',
    scanMode: input.scanMode || discovery.mode || (discovery.source === 'list' ? 'list' : 'auto'),
    maxDepth: Math.max(0, Math.min(10, Number.isFinite(Number.parseInt(input.maxDepth, 10)) ? Number.parseInt(input.maxDepth, 10) : 4)),
    settleMs: Math.max(0, Math.min(10000, Number.isFinite(Number.parseInt(input.settleMs, 10)) ? Number.parseInt(input.settleMs, 10) : 300)),
    retries: Math.max(0, Math.min(3, Number.isFinite(Number.parseInt(input.retries, 10)) ? Number.parseInt(input.retries, 10) : 1)),
    filters: discovery.filters || input.filters || { includePatterns: [], excludePatterns: [], skipQuery: false, lastmodDays: 0, dedupeParams: true, includeSubdomains: false, changeMode: 'off' },
    status: 'running',
    createdAt: now,
    updatedAt: now,
    startedAt: Date.now(),
    queue: urls.slice(),
    seen: urls.slice(),
    depths,
    totalPlanned: urls.length,
    completed: 0,
    ok: 0,
    failed: 0,
    failedUrls: [],
    current: '',
    discovery: safeDiscovery,
    robotsRules: discovery.robotsRules && typeof discovery.robotsRules === 'object' ? discovery.robotsRules : { disallow: [], allow: [] },
    thresholdOverrides: input.thresholdOverrides && typeof input.thresholdOverrides === 'object' ? input.thresholdOverrides : {},
    pageThresholdOverrides: input.pageThresholdOverrides && typeof input.pageThresholdOverrides === 'object' ? input.pageThresholdOverrides : {},
  };
}

function saveJob(dir, job) {
  job.updatedAt = new Date().toISOString();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(jobPaths(dir).job, JSON.stringify(job), 'utf8');
}

function loadJob(dir) {
  try {
    const job = JSON.parse(fs.readFileSync(jobPaths(dir).job, 'utf8'));
    if (!job || job.schema !== JOB_SCHEMA) return null;
    if (!Array.isArray(job.queue) || !Array.isArray(job.seen)) return null;
    if (!job.depths || typeof job.depths !== 'object') job.depths = {};
    if (!job.filters || typeof job.filters !== 'object') job.filters = { includePatterns: [], excludePatterns: [], skipQuery: false, lastmodDays: 0, dedupeParams: true, includeSubdomains: false, changeMode: 'off' };
    if (!Number.isFinite(Number(job.maxDepth))) job.maxDepth = 4;
    if (!Number.isFinite(Number(job.settleMs))) job.settleMs = 300;
    if (!Number.isFinite(Number(job.retries))) job.retries = 1;
    if (!job.scanMode) job.scanMode = job.source === 'list' ? 'list' : 'auto';
    return job;
  } catch (e) { return null; }
}

function auxPaths(dir) {
  return {
    fingerprints: path.join(dir, 'full-scan-fingerprints.json'),
    state: path.join(dir, 'full-scan-state.json'),
  };
}

function clearJob(dir) {
  const files = jobPaths(dir);
  try { fs.rmSync(files.job, { force: true }); } catch (e) {}
  try { fs.rmSync(files.results, { force: true }); } catch (e) {}
}

function loadJsonMap(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch (e) { return {}; }
}

function saveJsonMap(file, map) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(map || {}), 'utf8');
  fs.renameSync(tmp, file);
}

function loadFingerprints(dir) { return loadJsonMap(auxPaths(dir).fingerprints); }
function saveFingerprints(dir, map) { saveJsonMap(auxPaths(dir).fingerprints, map); }
function loadFullState(dir) { return loadJsonMap(auxPaths(dir).state); }
function saveFullState(dir, map) { saveJsonMap(auxPaths(dir).state, map); }

function recordStateFromReport(dir, report) {
  const state = loadFullState(dir);
  const now = new Date().toISOString();
  for (const page of (report && report.pages) || []) {
    if (!page || !page.url || !page.ok) continue;
    state[page.url] = {
      issueIds: (page.issues || []).map((i) => i.ruleId).filter(Boolean),
      score: page.score != null ? page.score : null,
      scannedAt: now,
    };
  }
  saveFullState(dir, state);
}

function clearResults(dir) {
  try { fs.rmSync(jobPaths(dir).results, { force: true }); } catch (e) {}
}

function appendResult(dir, record) {
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(jobPaths(dir).results, `${JSON.stringify(record)}\n`, 'utf8');
}

function rewriteResults(dir, records) {
  fs.mkdirSync(dir, { recursive: true });
  const text = (records || []).map((r) => JSON.stringify(r)).join('\n');
  fs.writeFileSync(jobPaths(dir).results, text ? `${text}\n` : '', 'utf8');
}

function readResults(dir) {
  let text = '';
  try { text = fs.readFileSync(jobPaths(dir).results, 'utf8'); } catch (e) { return []; }
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch (e) {}
  }
  return out;
}

function dedupeResults(records) {
  const map = new Map();
  for (const r of records || []) {
    if (!r || !r.url) continue;
    map.set(r.url, r);
  }
  return [...map.values()];
}

function summarizeJob(job) {
  if (!job) return null;
  const status = job.status === 'running' ? 'paused' : job.status;
  return {
    id: job.id,
    startUrl: job.startUrl,
    source: job.source,
    scanMode: job.scanMode || 'auto',
    maxDepth: Number.isFinite(Number(job.maxDepth)) ? Number(job.maxDepth) : 4,
    filters: job.filters || null,
    status,
    maxUrls: job.maxUrls,
    totalPlanned: job.totalPlanned,
    completed: job.completed,
    ok: job.ok,
    failed: job.failed,
    remaining: Array.isArray(job.queue) ? job.queue.length : 0,
    current: job.current || '',
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    discovery: job.discovery,
  };
}

function compactFullReport(report) {
  const pages = (report.pages || []).map((p) => {
    if (!p.ok) return { url: p.url, ok: false, error: p.error || 'scan failed', durationMs: p.durationMs || 0 };
    return {
      url: p.url,
      ok: true,
      score: p.score,
      grade: p.grade,
      admission: p.admission || null,
      issues: (p.issues || []).map((i) => ({ ruleId: i.ruleId, name: i.name, severity: i.severity, verify: i.verify || '' })),
      delta: p.delta || null,
      durationMs: p.durationMs || 0,
    };
  });
  return { ...report, pages };
}

function publicResult(job, report) {
  const summary = report.summary || {};
  return {
    ok: true,
    done: true,
    fullScan: true,
    job: summarizeJob(job),
    summary,
    topIssues: (report.topIssues || []).slice(0, 50),
    siteEvaluation: report.siteEvaluation || null,
    totalPages: summary.total || 0,
    totalPlanned: job.totalPlanned,
    source: job.source,
    scanMode: job.scanMode || 'auto',
    filters: job.filters || null,
    maxDepth: job.maxDepth,
    discovery: job.discovery || null,
    failedSamples: (job.failedUrls || []).slice(0, 50),
    detailFile: 'full-scan-results.jsonl',
  };
}

module.exports = {
  JOB_SCHEMA,
  MAX_URLS_HARD_LIMIT,
  clampMaxUrls,
  jobPaths,
  newJob,
  saveJob,
  loadJob,
  clearJob,
  clearResults,
  appendResult,
  readResults,
  rewriteResults,
  auxPaths,
  loadFingerprints,
  saveFingerprints,
  loadFullState,
  saveFullState,
  recordStateFromReport,
  dedupeResults,
  summarizeJob,
  compactFullReport,
  publicResult,
};
