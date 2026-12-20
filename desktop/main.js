// BetaChat Desktop — the BetaChat app in its own installable window.
//
// The window loads the production web app (https://betachat.pages.dev), so the
// desktop client always runs the latest BetaChat that the website is serving.
// This shell only adds the native frame, app icon, window-state memory,
// notification / microphone permissions, a local "you are offline" page and
// external-link handling. Sign-in, backend calls and data stay on the same
// origin as the website (Firebase session is kept in %APPDATA%\BetaChat).
//
//   npm start       run from source (electron .)
//   npm run dist    build the Windows installer -> dist\BetaChat-Setup-<version>.exe

'use strict';

const { app, BrowserWindow, Menu, shell, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const APP_URL = process.env.BETACHAT_URL || 'https://betachat.pages.dev/';
const GITHUB_URL = 'https://github.com/smarttv4996-dot/betachat';
const ICON_PATH = path.join(__dirname, 'build', 'icon.ico');

app.setName('BetaChat');

function parseUrl(raw) {
  try {
    return new URL(String(raw || ''));
  } catch {
    return null;
  }
}

const APP_ORIGIN = (() => {
  const u = parseUrl(APP_URL);
  return u ? u.origin : 'https://betachat.pages.dev';
})();

/** Same-origin pages of the BetaChat website stay inside the app window. */
function isInternalSite(u) {
  return !!u && (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'file:') && u.origin === APP_ORIGIN;
}

/** Sign-in popups (Firebase auth handler + Google accounts) stay in an app child window. */
function isAuthPopup(u) {
  if (!u || u.protocol !== 'https:') return false;
  return /^(accounts\.google\.com|accounts\.youtube\.com|apis\.google\.com)$/i.test(u.hostname) ||
    /^[a-z0-9-]+\.(firebaseapp\.com|google\.com)$/i.test(u.hostname);
}

/** Permissions granted only to the BetaChat origin (camera/mic for voice notes, notifications). */
const ALLOWED_PERMISSIONS = new Set(['notifications', 'media', 'clipboard-read', 'clipboard-sanitized-write', 'pointerLock']);

function isTrustedUrl(raw) {
  const u = parseUrl(raw);
  return !!u && (isInternalSite(u) || isAuthPopup(u));
}

function openInBrowser(raw) {
  const u = parseUrl(raw);
  if (!u) return false;
  if (!/^(https?|mailto|tel):$/.test(u.protocol)) return false;
  shell.openExternal(u.href).catch(() => {});
  return true;
}

/* ───────────────────────────────────────────────────────────── window state ─ */

const statePath = () => path.join(app.getPath('userData'), 'window-state.json');

function readWindowState() {
  try {
    const s = JSON.parse(fs.readFileSync(statePath(), 'utf8'));
    if (s && Number.isFinite(s.width) && Number.isFinite(s.height) && s.width >= 360 && s.height >= 520) {
      return s;
    }
  } catch {}
  return {};
}

function saveWindowState(win) {
  try {
    if (!win || win.isDestroyed()) return;
    const b = win.isMaximized() ? win.getNormalBounds() : win.getBounds();
    fs.mkdirSync(path.dirname(statePath()), { recursive: true });
    fs.writeFileSync(statePath(), JSON.stringify({ ...b, maximized: win.isMaximized() }));
  } catch {}
}

/* ──────────────────────────────────────────────────────────── session setup ─ */

function desktopUserAgent() {
  const major = String(process.versions.chrome || '130').split('.')[0];
  const platform =
    process.platform === 'darwin'
      ? 'Macintosh; Intel Mac OS X 10_15_7'
      : process.platform === 'win32'
        ? 'Windows NT 10.0; Win64; x64'
        : 'X11; Linux x86_64';
  return `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

function setupSession() {
  const ses = session.defaultSession;

  // A plain Chrome UA keeps Google sign-in from rejecting the embedded browser.
  ses.setUserAgent(desktopUserAgent());

  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    const originUrl = (details && (details.requestingUrl || details.securityOrigin)) || '';
    callback(ALLOWED_PERMISSIONS.has(permission) && isTrustedUrl(originUrl));
  });

  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => {
    const originUrl = requestingOrigin || (details && details.securityOrigin) || '';
    return ALLOWED_PERMISSIONS.has(permission) && isTrustedUrl(originUrl);
  });
}

/* ──────────────────────────────────────────────────────────────────── menu ── */

function buildMenu() {
  const template = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [{ role: 'quit' }] },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'BetaChat on GitHub', click: () => openInBrowser(GITHUB_URL) },
        {
          label: 'About BetaChat',
          click: () => {
            // Handled in the window: a tiny native message box.
            const { dialog, BrowserWindow: BW } = require('electron');
            const focused = BW.getFocusedWindow();
            const opts = {
              type: 'info',
              title: 'BetaChat',
              message: 'BetaChat',
              detail: `BetaChat desktop ${app.getVersion()}\nLoads ${APP_URL}\nElectron ${process.versions.electron} · Chromium ${process.versions.chrome}`,
              buttons: ['OK'],
            };
            if (focused) dialog.showMessageBox(focused, opts).catch(() => {});
            else dialog.showMessageBox(opts).catch(() => {});
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ────────────────────────────────────────────────────────────────── window ── */

let mainWindow = null;

function showOffline(win) {
  if (!win || win.isDestroyed()) return;
  win.loadFile(path.join(__dirname, 'offline.html')).catch(() => {});
}

function openAuthPopup(url) {
  return {
    action: 'allow',
    overrideBrowserWindowOptions: {
      width: 540,
      height: 720,
      parent: mainWindow || undefined,
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    },
  };
}

function createWindow() {
  const st = readWindowState();

  const win = new BrowserWindow({
    width: st.width || 1280,
    height: st.height || 840,
    x: Number.isFinite(st.x) ? st.x : undefined,
    y: Number.isFinite(st.y) ? st.y : undefined,
    minWidth: 360,
    minHeight: 520,
    show: false,
    title: 'BetaChat',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    backgroundColor: '#11161c',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      backgroundThrottling: false,
    },
  });
  mainWindow = win;

  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return;
    win.show();
    if (st.maximized) win.maximize();
  });

  // Links: keep BetaChat pages inside, keep sign-in popups as child windows,
  // send everything else to the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    const u = parseUrl(url);
    if (!u) return { action: 'deny' };
    if (isInternalSite(u) || isAuthPopup(u)) return openAuthPopup(url);
    openInBrowser(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const u = parseUrl(url);
    if (!u) {
      event.preventDefault();
      return;
    }
    if (isInternalSite(u)) return;
    event.preventDefault();
    if (u.protocol === 'file:') return;
    openInBrowser(url);
  });

  win.webContents.on('did-fail-load', (_event, errorCode, _desc, validatedURL, isMainFrame) => {
    if (!isMainFrame) return;
    if (errorCode === -3) return; // ERR_ABORTED: user navigated away / reload
    if (validatedURL && validatedURL.startsWith('file:')) return;
    showOffline(win);
  });

  win.webContents.on('did-create-window', (child) => {
    child.setMenuBarVisibility(false);
  });

  win.on('close', () => saveWindowState(win));
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.loadURL(APP_URL).catch(() => showOffline(win));
  return win;
}

/* ──────────────────────────────────────────────────────────────────── boot ── */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  // No <webview> embedding and no extra web contents outside our handlers.
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('cv.aethonlab.betachat');
    setupSession();
    buildMenu();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
