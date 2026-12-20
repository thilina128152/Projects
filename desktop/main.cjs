const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { startDatabase } = require('./database.cjs');

app.setName('Projects');
app.setAppUserModelId('app.projects.desktop');

let window;
let server;
let database;
let prisma;
let closing = false;

async function start() {
  const payload = app.isPackaged ? join(process.resourcesPath, 'payload') : join(__dirname, '.tmp', 'payload');
  database = await startDatabase(app.getPath('userData'), payload);

  server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const desktopToken = randomBytes(32).toString('hex');
  Object.assign(process.env, {
    DATABASE_URL: database.connectionString + '?connection_limit=4',
    JWT_ACCESS_SECRET: database.jwt,
    CLIENT_ORIGIN: origin,
    NODE_ENV: 'production',
  });
  const api = require(join(payload, 'api.cjs'));
  prisma = api.prisma;
  server.on('request', await api.createDesktopApp(join(payload, 'web'), origin, desktopToken));

  window = new BrowserWindow({
    title: 'Projects', width: 1200, height: 820, minWidth: 480, minHeight: 560,
    show: false, autoHideMenuBar: true, icon: join(__dirname, 'icon.ico'),
    webPreferences: {
      contextIsolation: true, nodeIntegration: false, sandbox: true, preload: join(__dirname, 'preload.cjs'),
    },
  });
  ipcMain.handle('projects:open-online', async (event, address) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) return false;
    try {
      const url = new URL(address);
      if (url.protocol !== 'https:' || url.username || url.password) return false;
      await shell.openExternal(url.href);
      return true;
    } catch {
      return false;
    }
  });
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.webContents.session.webRequest.onBeforeSendHeaders({ urls: ['http://127.0.0.1/*'] }, (details, done) => {
    if (new URL(details.url).origin === origin) details.requestHeaders['X-Projects-Desktop'] = desktopToken;
    done({ requestHeaders: details.requestHeaders });
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  await window.loadURL(origin);
  window.show();
}

async function shutdown() {
  if (server) {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
  await prisma?.$disconnect().catch(console.error);
  await database?.stop().catch(console.error);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', (event) => {
    if (closing) return;
    event.preventDefault();
    closing = true;
    void shutdown().finally(() => app.quit());
  });
  app.whenReady().then(start).catch((error) => {
    console.error(error);
    dialog.showErrorBox('Projects could not start', 'The local app could not start. Close Projects and try again.');
    app.quit();
  });
}
