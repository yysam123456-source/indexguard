const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('indexguardDesktop', {
  coreVersion: () => ipcRenderer.invoke('core-version'),
  thresholdSchema: () => ipcRenderer.invoke('threshold-schema'),
  openAudit: (url, options) => ipcRenderer.invoke('open-audit', url, options || {}),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  reportDir: () => ipcRenderer.invoke('report-dir'),
  openReportDir: () => ipcRenderer.invoke('open-report-dir'),
  runBatch: (payload) => ipcRenderer.invoke('batch-scan', payload),
  runSiteScan: (payload) => ipcRenderer.invoke('site-scan', payload),
  fullScanStatus: () => ipcRenderer.invoke('full-scan-status'),
  fullScanStart: (payload) => ipcRenderer.invoke('full-scan-start', payload),
  fullScanPause: () => ipcRenderer.invoke('full-scan-pause'),
  fullScanDiscard: () => ipcRenderer.invoke('full-scan-discard'),
  openLoginWindow: (url) => ipcRenderer.invoke('open-login-window', { url }),
  cancelBatch: () => ipcRenderer.invoke('batch-cancel'),
  retryFailed: () => ipcRenderer.invoke('batch-retry-failed'),
  openReport: (base, format) => ipcRenderer.invoke('open-report', { base, format }),
  exportBatch: (payload) => ipcRenderer.invoke('export-batch', payload),
  brandingGet: () => ipcRenderer.invoke('branding-get'),
  brandingSave: (payload) => ipcRenderer.invoke('branding-save', payload),
  licenseGet: () => ipcRenderer.invoke('license-get'),
  licenseActivate: (key) => ipcRenderer.invoke('license-activate', key),
  licenseClear: () => ipcRenderer.invoke('license-clear'),
  backupExport: (payload) => ipcRenderer.invoke('backup-export', payload || {}),
  backupImport: (payload) => ipcRenderer.invoke('backup-import', payload || {}),
  scheduleList: () => ipcRenderer.invoke('schedule-list'),
  scheduleAdd: (payload) => ipcRenderer.invoke('schedule-add', payload),
  scheduleRemove: (id) => ipcRenderer.invoke('schedule-remove', id),
  scheduleToggle: (id) => ipcRenderer.invoke('schedule-toggle', id),
  scheduleUpdate: (payload) => ipcRenderer.invoke('schedule-update', payload),
  scheduleRunNow: (id) => ipcRenderer.invoke('schedule-run-now', id),
  onSchedulesUpdated: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, tasks) => handler(tasks);
    ipcRenderer.on('schedules-updated', listener);
    return () => ipcRenderer.removeListener('schedules-updated', listener);
  },
  onBatchProgress: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('batch-progress', listener);
    return () => ipcRenderer.removeListener('batch-progress', listener);
  },
  onAuditError: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, message) => handler(message);
    ipcRenderer.on('audit-error', listener);
    return () => ipcRenderer.removeListener('audit-error', listener);
  },
});
