const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const batch = require('./lib/batch');
const { discoverSiteUrls } = require('./lib/site-crawler');
const scheduler = require('./lib/scheduler');

const ROOT = path.resolve(__dirname, '..', '..');
const CORE_PATH = path.join(ROOT, 'indexguard-lite.user.js');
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
let scheduleTimer = null;

function reportDir() {
  if (process.env.INDEXGUARD_REPORT_DIR) return process.env.INDEXGUARD_REPORT_DIR;
  return path.join(app.getPath('userData'), 'reports');
}

function sendProgress(payload) {
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.webContents.send('batch-progress', payload);
  }
}

async function runBatch(payload = {}) {
  if (batchRunning) throw new Error('已有批量任务正在运行 / A batch job is already running');
  batchRunning = true;
  try {
    const options = {
      pageType: payload.pageType || 'website',
      maxPages: payload.maxPages || 50,
      loadTimeoutMs: payload.loadTimeoutMs || 30000,
      scanTimeoutMs: payload.scanTimeoutMs || 25000,
      settleMs: payload.settleMs == null ? 300 : payload.settleMs,
      onProgress: sendProgress,
    };
    const results = await batch.runBatchScan(payload.urls || [], options);
    const dir = reportDir();
    batch.enrichWithHistory(results, dir);
    const discovery = payload.discovery || null;
    const startUrl = payload.startUrl || null;
    const report = batch.buildBatchReport({ startUrl, source: discovery ? discovery.source : 'urls', discovery, results });
    if (startUrl || discovery) {
      const siteMetrics = batch.computeSiteMetrics(startUrl || (results[0] && results[0].url), results, discovery);
      report.siteMetrics = siteMetrics;
      report.siteEvaluation = await batch.evaluateSiteInWindow(siteMetrics, payload.thresholdOverrides || {});
    }
    lastBatchReport = report;
    return { ok: true, report, reportDir: dir };
  } finally {
    batchRunning = false;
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
}

async function executeScheduleTask(task) {
  if (task.kind === 'site') {
    sendProgress({ phase: 'discover', message: '定时巡检：正在发现站点 URL…', startUrl: task.startUrl });
    const discovery = await discoverSiteUrls(task.startUrl, task.maxPages);
    if (!discovery.urls.length) throw new Error('未发现可扫描的站内页面 / No same-host pages discovered');
    return await runBatch({ urls: discovery.urls, pageType: task.pageType, maxPages: task.maxPages, startUrl: discovery.startUrl, discovery, thresholdOverrides: task.thresholdOverrides || {} });
  }
  return await runBatch({ urls: task.urls, pageType: task.pageType, maxPages: task.maxPages, thresholdOverrides: task.thresholdOverrides || {} });
}

async function runScheduleTask(task, options = {}) {
  try {
    sendProgress({ phase: 'schedule', message: `定时巡检开始：${task.startUrl || (task.urls && task.urls[0]) || ''}`, taskId: task.id });
    const res = await executeScheduleTask(task);
    if (!res || !res.ok) throw new Error((res && res.error) || 'scan failed');
    let reportBase = '';
    if (options.exportReport !== false) {
      const exported = await batch.exportBatchReport(res.report, reportDir(), ['html', 'md', 'json', 'pdf']);
      reportBase = exported.base || '';
    }
    const updated = loadSchedules().map((item) => item.id === task.id ? scheduler.markRun(item, { ok: true, reportBase }) : item);
    saveSchedules(updated);
    if (dashboardWindow && !dashboardWindow.isDestroyed()) dashboardWindow.webContents.send('schedules-updated', updated);
    sendProgress({ phase: 'schedule-done', ok: true, taskId: task.id, reportBase, message: `运行完成：${task.startUrl || (task.urls && task.urls[0]) || ''}${reportBase ? ` · 报告：${reportBase}` : ''}` });
    return { ok: true, reportBase, summary: res.report && res.report.summary || null };
  } catch (error) {
    const message = String(error && error.message || error);
    const updated = loadSchedules().map((item) => item.id === task.id ? scheduler.markRun(item, { ok: false, error: message }) : item);
    saveSchedules(updated);
    if (dashboardWindow && !dashboardWindow.isDestroyed()) dashboardWindow.webContents.send('schedules-updated', updated);
    sendProgress({ phase: 'schedule-done', ok: false, taskId: task.id, error: message, message: `运行失败：${message}` });
    return { ok: false, error: message };
  }
}

async function tickSchedules() {
  if (batchRunning) return;
  const list = loadSchedules();
  const due = scheduler.dueTasks(list);
  if (!due.length) return;
  await runScheduleTask(due[0]);
}

function normalizeUrl(raw) {
  let value = String(raw || '').trim();
  if (!value) throw new Error('请输入网址 / Enter a URL');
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
      return await runBatch({
        urls: payload.urls || '',
        pageType: payload.pageType || 'website',
        maxPages: payload.maxPages || 50,
        thresholdOverrides: payload.thresholdOverrides || {},
      });
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('site-scan', async (_event, payload = {}) => {
    try {
      const startUrl = payload.startUrl || '';
      const maxPages = Math.max(1, Math.min(50, Number.parseInt(payload.maxPages, 10) || 20));
      sendProgress({ phase: 'discover', message: '正在读取 robots.txt / sitemap.xml 或站内链接…', startUrl });
      const discovery = await discoverSiteUrls(startUrl, maxPages);
      if (!discovery.urls.length) throw new Error('未发现可扫描的站内页面 / No same-host pages discovered');
      const res = await runBatch({
        urls: discovery.urls,
        pageType: payload.pageType || 'website',
        maxPages,
        startUrl: discovery.startUrl,
        discovery,
        thresholdOverrides: payload.thresholdOverrides || {},
      });
      return { ...res, discovery };
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('export-batch', async (_event, payload = {}) => {
    try {
      if (!lastBatchReport) throw new Error('尚未生成批量报告 / No batch report yet');
      const formats = Array.isArray(payload.formats) && payload.formats.length ? payload.formats : ['html', 'md', 'json', 'pdf'];
      const out = await batch.exportBatchReport(lastBatchReport, reportDir(), formats);
      return { ok: true, ...out };
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  ipcMain.handle('schedule-list', () => loadSchedules());
  ipcMain.handle('schedule-add', (_event, payload = {}) => {
    try {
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
  ipcMain.handle('schedule-run-now', async (_event, id) => {
    try {
      if (batchRunning) throw new Error('已有批量任务正在运行 / A batch job is already running');
      const task = loadSchedules().find((item) => item.id === id);
      if (!task) throw new Error('定时任务不存在 / Schedule not found');
      return await runScheduleTask(task);
    } catch (error) {
      return { ok: false, error: String(error && error.message || error) };
    }
  });
  createDashboard();
  const tickMs = Math.max(100, Number.parseInt(process.env.INDEXGUARD_SCHEDULE_TICK_MS, 10) || 30000);
  const firstTickMs = Math.max(0, Number.parseInt(process.env.INDEXGUARD_SCHEDULE_FIRST_TICK_MS, 10) || 4000);
  scheduleTimer = setInterval(() => { tickSchedules().catch(() => {}); }, tickMs);
  setTimeout(() => { tickSchedules().catch(() => {}); }, firstTickMs);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createDashboard();
  });
});

app.on('before-quit', () => {
  if (scheduleTimer) clearInterval(scheduleTimer);
  scheduleTimer = null;
});

app.on('window-all-closed', () => {
  if (batchRunning) return;
  if (process.platform !== 'darwin') app.quit();
});
