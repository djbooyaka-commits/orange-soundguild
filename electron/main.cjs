const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
const SITE = 'https://orangesoundguild.com';
const own = url => { try { return new URL(url).origin === SITE; } catch { return false; } };
const external = url => { if (/^https:\/\//i.test(url)) void shell.openExternal(url); };
function createWindow() {
  const win = new BrowserWindow({
    title: 'Orange Sound Guild', width: 1280, height: 860,
    minWidth: 900, minHeight: 640, backgroundColor: '#151515',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.webContents.setUserAgent(`${win.webContents.getUserAgent()} OSGDesktop/0.1`);
  win.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (event, url) => {
    if (!own(url)) { event.preventDefault(); external(url); }
  });
  win.webContents.on('will-redirect', (event, url) => {
    if (!own(url)) { event.preventDefault(); external(url); }
  });
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  void win.loadURL(SITE);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
