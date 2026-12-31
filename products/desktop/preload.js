const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('indexguardDesktop', {
  coreVersion: () => ipcRenderer.invoke('core-version'),
  openAudit: (url) => ipcRenderer.invoke('open-audit', url),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  reportDir: () => ipcRenderer.invoke('report-dir'),
  openReportDir: () => ipcRenderer.invoke('open-report-dir'),
  runBatch: (payload) => ipcRenderer.invoke('batch-scan', payload),
  runSiteScan: (payload) => ipcRenderer.invoke('site-scan', payload),
  exportBatch: (payload) => ipcRenderer.invoke('export-batch', payload),
  scheduleList: () => ipcRenderer.invoke('schedule-list'),
  scheduleAdd: (payload) => ipcRenderer.invoke('schedule-add', payload),
  scheduleRemove: (id) => ipcRenderer.invoke('schedule-remove', id),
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
