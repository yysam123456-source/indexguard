const { app, BrowserWindow, ipcMain, shell, Tray, Menu, Notification, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const batch = require('./lib/batch');
const { discoverSiteUrls } = require('./lib/site-crawler');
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
let lastBatchReport = null;
let batchRunning = false;
let batchCancelRequested = false;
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
    const report = batch.buildBatchReport({ startUrl, source: discovery ? discovery.source : 'urls', discovery, results });
    report.pageThresholdOverrides = pageThresholdOverrides;
    report.cancelled = cancelled;
    if (startUrl || discovery) {
      const siteMetrics = batch.computeSiteMetrics(startUrl || (results[0] && results[0].url), results, discovery);
      report.siteMetrics = siteMetrics;
      report.siteEvaluation = await batch.evaluateSiteInWindow(siteMetrics, payload.thresholdOverrides || {});
    }
    lastBatchReport = report;
    if (cancelled) sendProgress({ phase: 'cancelled', message: '批量扫描已取消 / Batch scan cancelled' });
    return { ok: true, report, reportDir: dir, cancelled };
  } finally {
    batchRunning = false;
    batchCancelRequested = false;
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
    }
  });
  dashboardWindow.on('closed', () => { dashboardWindow = null; });
}

async function openAudit(rawUrl) {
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
  const inject = async () => {
    if (win.isDestroyed()) return;
    try {
      await win.webContents.executeJavaScript(core, true);
    } catch (error) {
      if (dashboardWindow && !dashboardWindow.isDestroyed()) {
        dashboardWindow.webContents.send('audit-error', String(error && error.message || error));
      }
    }
  };
  win.webContents.on('did-finish-load', inject);
  await win.loadURL(url);
  return { ok: true, url };
}

app.whenReady().then(() => {
  ipcMain.handle('core-version', () => coreVersion());
  ipcMain.handle('threshold-schema', () => loadThresholdsSchema());
  ipcMain.handle('open-audit', async (_event, url) => {
    try {
      return await openAudit(url);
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
  ipcMain.handle('batch-cancel', () => {
    if (batchRunning) batchCancelRequested = true;
    return { ok: true, running: batchRunning };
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
