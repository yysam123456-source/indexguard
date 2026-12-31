const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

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
  createDashboard();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createDashboard();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
