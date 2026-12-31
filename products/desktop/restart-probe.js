'use strict';

/**
 * Restart probe: boots the real dashboard main process with an existing report
 * directory and verifies persisted schedules are loaded back from disk.
 */
const { app, BrowserWindow } = require('electron');
const path = require('node:path');

const reportDir = process.env.INDEXGUARD_REPORT_DIR || '';
process.env.INDEXGUARD_SMOKE = '1';
process.env.INDEXGUARD_SCHEDULE_TICK_MS = '600000';
process.env.INDEXGUARD_SCHEDULE_FIRST_TICK_MS = '600000';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

require('./main.js');
app.on('window-all-closed', () => {});

app.whenReady().then(async () => {
  try {
    let dash = null;
    const started = Date.now();
    while (Date.now() - started < 8000 && !dash) {
      dash = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
      if (!dash) await sleep(100);
    }
    if (!dash) throw new Error('dashboard window not found');
    let ok = false;
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      ok = await dash.webContents.executeJavaScript(`!!(window.indexguardDesktop && document.getElementById('version') && document.getElementById('version').textContent !== 'loading…')`, true).catch(() => false);
      if (ok) break;
      await sleep(100);
    }
    if (!ok) throw new Error('dashboard not ready');
    const tasks = await dash.webContents.executeJavaScript(`window.indexguardDesktop.scheduleList()`, true);
    console.log('RESTART_PROBE=' + JSON.stringify({ ok: true, reportDir, tasks: Array.isArray(tasks) ? tasks.length : -1, ids: (tasks || []).map((t) => t.id), status: (tasks || []).map((t) => t.lastStatus) }));
    await app.quit();
    process.exit(0);
  } catch (error) {
    console.error('RESTART_PROBE_ERR=' + String(error && error.stack || error));
    await app.quit();
    process.exit(1);
  }
});
