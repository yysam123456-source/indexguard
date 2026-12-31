const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('indexguardDesktop', {
  coreVersion: () => ipcRenderer.invoke('core-version'),
  openAudit: (url) => ipcRenderer.invoke('open-audit', url),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  onAuditError: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, message) => handler(message);
    ipcRenderer.on('audit-error', listener);
    return () => ipcRenderer.removeListener('audit-error', listener);
  },
});
