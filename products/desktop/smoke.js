const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const corePath = path.join(__dirname, '..', '..', 'indexguard-lite.user.js');
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    width: 1024,
    height: 768,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const page = '<!doctype html><html><head><title>IndexGuard Smoke</title><meta name="description" content="Smoke test page for IndexGuard desktop injection."><link rel="canonical" href="https://example.com/"></head><body><h1>Hello</h1><p>This is a smoke test page for IndexGuard injection.</p></body></html>';
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page));
  await win.webContents.executeJavaScript(fs.readFileSync(corePath, 'utf8'), true);
  const result = await win.webContents.executeJavaScript(`(function () {
    var host = document.getElementById('indexguard-lite-host');
    if (!host || !host.shadowRoot) return { host: false };
    var bubble = host.shadowRoot.querySelector('.ig-bubble');
    if (bubble) bubble.click();
    return {
      host: true,
      bubble: !!bubble,
      panel: !!host.shadowRoot.querySelector('.ig-panel'),
      version: (host.shadowRoot.querySelector('.ig-panel') || {}).innerText ? host.shadowRoot.querySelector('.ig-panel').innerText.split('\\n')[0] : null
    };
  })()`, true);
  console.log('DESKTOP_SMOKE=' + JSON.stringify(result));
  const ok = result.host && result.bubble && result.panel;
  await app.quit();
  process.exit(ok ? 0 : 1);
});
