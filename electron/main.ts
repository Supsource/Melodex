import dotenv from 'dotenv';
import path from 'node:path';
import { app, BrowserWindow, screen, shell, nativeImage } from 'electron';
import { fileURLToPath } from 'node:url';

import { IPC_CHANNELS, type AuthHandoffEvent } from '../src/common/types';
import { registerIpcHandlers } from '../src/main/ipcHandlers';
import { startDesktopUpdater } from './services/updater';
import {
  ensureFreshSession,
  getPublicSession,
  loadStoredToken,
  onAuthSessionChanged
} from '../src/main/services/authManager';
import { startAuthLoopbackServer, AUTH_LOOPBACK_PATH } from '../src/main/services/authLoopback';
import { writePendingAuthUrl } from '../src/main/services/authPendingUrl';
import { notifyAuthCallbackCode, notifyAuthCallbackUrl } from '../src/main/services/desktopAuthWait';
import { runtimeControlApiUrl } from '../src/main/services/controlPlaneClient';
import { startProductAnalytics } from '../src/main/services/productAnalytics';
import { fetchEntitlements } from '../src/main/services/entitlementsManager';
import { createAppMenu } from '../src/main/menu';
import { attachWindowCloseGuard, registerAppCloseIpc, registerBeforeQuitGuard } from '../src/main/appCloseGuard';
import { registerExportFileHandler, registerExportFfmpegJobHandler, configureExportService } from '../src/services/exportService';
import { getAirouterBaseUrl, isAirouterConfigured } from '../src/ai/airouter/config';
import { installPackagedAirouterTransport } from '../src/main/services/airouterTransport';

if (!app.isPackaged) {
  dotenv.config({ path: path.join(process.cwd(), '.env') });
}
installPackagedAirouterTransport();

// Chromium audio callback size. 512 frames @ 48 kHz ≈ 10.7 ms — tight DAW default.
// Must be set before app.whenReady().
app.commandLine.appendSwitch('audio-buffer-size', '512');

console.log('Control API:', runtimeControlApiUrl());
if (app.isPackaged) {
  console.log('Cloud AI: production control-plane proxy');
} else {
  console.log('AIRouter key loaded:', isAirouterConfigured());
  console.log('AIRouter base URL:', getAirouterBaseUrl());
  if (!isAirouterConfigured()) {
    console.warn('No AIRouter API key found. Using fallback interpreter.');
  }
}

const PRELOAD_PATH = fileURLToPath(new URL('../preload/index.mjs', import.meta.url));
const RENDERER_INDEX_PATH = fileURLToPath(new URL('../renderer/index.html', import.meta.url));
const DEV_SERVER_URL = process.env.ELECTRON_RENDERER_URL;

function appIconRoot(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'assets', 'app-icon')
    : path.join(process.cwd(), 'assets', 'app-icon');
}

/** Windows .ico, macOS/Linux compiled PNG from AppIcon.appiconset. */
function resolveWindowIconPath(): string {
  const root = appIconRoot();
  if (process.platform === 'win32') {
    return path.join(root, 'icon.ico');
  }
  return path.join(root, 'icon.png');
}

function resolveDockIconPath(): string {
  return path.join(appIconRoot(), 'dock-icon.png');
}

let mainWindow: BrowserWindow | null = null;
let loopbackClose: (() => Promise<void>) | null = null;

const queuedAuthUrls: string[] = [];
let deliverAuthUrl: ((url: string) => void) | null = null;

function handleOsAuthUrl(url: string): void {
  if (deliverAuthUrl) {
    deliverAuthUrl(url);
    return;
  }
  queuedAuthUrls.push(url);
}

app.on('open-url', (event, url) => {
  event.preventDefault();
  handleOsAuthUrl(url);
});

function broadcastHandoff(event: AuthHandoffEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.authHandoff, event);
    }
  }
}

function flushQueuedAuthUrls(): void {
  while (queuedAuthUrls.length > 0) {
    const next = queuedAuthUrls.shift();
    if (next) {
      handleOsAuthUrl(next);
    }
  }
}

// Unpackaged `electron .` / `npm run dev` must not share the packaged app's
// userData lock — otherwise a build in release/ silently exits the dev process.
if (!app.isPackaged) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Melodex Studio Dev'));
}

const gotTheLock = app.requestSingleInstanceLock();

function sendAuthState(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed()) {
    return;
  }
  win.webContents.send(IPC_CHANNELS.authStateChanged, getPublicSession());
}

function sendEntitlements(win: BrowserWindow | null, snapshot: Awaited<ReturnType<typeof fetchEntitlements>>): void {
  if (!win || win.isDestroyed()) {
    return;
  }
  win.webContents.send(IPC_CHANNELS.entitlementsChanged, snapshot);
}

function createMainWindow(): BrowserWindow {
  const iconImage = nativeImage.createFromPath(resolveWindowIconPath());
  const { width: workAreaWidth, height: workAreaHeight } = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(1400, workAreaWidth - 48);
  const height = Math.min(900, workAreaHeight - 48);

  const window = new BrowserWindow({
    title: 'Melodex Studio',
    width,
    height,
    minWidth: 1100,
    minHeight: 720,
    show: false,
    backgroundColor: '#161618',
    titleBarStyle: process.platform === 'darwin' ? 'hidden' : 'default',
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 14, y: 12 } } : {}),
    ...(!iconImage.isEmpty() ? { icon: iconImage } : {}),
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });

  window.once('ready-to-show', () => {
    window.show();
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (!app.isPackaged && DEV_SERVER_URL) {
    void window.loadURL(DEV_SERVER_URL);
  } else {
    void window.loadFile(RENDERER_INDEX_PATH);
  }

  attachWindowCloseGuard(window);

  return window;
}

async function bootstrap(): Promise<void> {
  app.setName('Melodex Studio');

  await app.whenReady();

  if (process.platform === 'darwin' && !app.isPackaged) {
    const dockIcon = nativeImage.createFromPath(resolveDockIconPath());
    const dock = app.dock;
    if (!dockIcon.isEmpty() && dock) {
      dock.setIcon(dockIcon);
    }
  }

  if (process.defaultApp) {
    app.setAsDefaultProtocolClient('melodex', process.execPath, [path.resolve(process.cwd())]);
  } else {
    app.setAsDefaultProtocolClient('melodex');
  }

  await loadStoredToken();
  await ensureFreshSession();
  startProductAnalytics();
  onAuthSessionChanged(() => {
    sendAuthState(mainWindow);
    void fetchEntitlements().then((snapshot) => sendEntitlements(mainWindow, snapshot));
  });
  if (getPublicSession().isAuthenticated) {
    void fetchEntitlements();
  }

  deliverAuthUrl = (url) => notifyAuthCallbackUrl(url, broadcastHandoff);
  const argvUrl = process.argv.find((a) => typeof a === 'string' && a.startsWith('melodex://'));
  if (argvUrl) {
    handleOsAuthUrl(argvUrl);
  }
  flushQueuedAuthUrls();

  const loopback = await startAuthLoopbackServer({
    onCode: (code) => notifyAuthCallbackCode(code, broadcastHandoff)
  });
  if (loopback) {
    loopbackClose = loopback.close;
    console.log(`Desktop auth loopback: http://127.0.0.1:${loopback.port}${AUTH_LOOPBACK_PATH}`);
  }

  configureExportService({
    preloadPath: PRELOAD_PATH,
    ...(DEV_SERVER_URL ? { rendererUrl: DEV_SERVER_URL } : {})
  });
  registerExportFileHandler();
  registerExportFfmpegJobHandler();

  mainWindow = createMainWindow();
  registerIpcHandlers(mainWindow);
  startDesktopUpdater();
  registerAppCloseIpc();
  registerBeforeQuitGuard();
  createAppMenu(() => mainWindow);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
      registerIpcHandlers(mainWindow);
      startDesktopUpdater();
      createAppMenu(() => mainWindow);
      sendAuthState(mainWindow);
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

if (!gotTheLock) {
  const userDataDir = app.getPath('userData');
  deliverAuthUrl = (url) => {
    try {
      writePendingAuthUrl(userDataDir, url);
    } catch (err) {
      console.error('[auth] failed to forward sign-in link to the running app', err);
    }
  };
  flushQueuedAuthUrls();
  const argvUrl = process.argv.find((a) => typeof a === 'string' && a.startsWith('melodex://'));
  if (argvUrl) {
    handleOsAuthUrl(argvUrl);
  }
  void app.whenReady().then(() => {
    setTimeout(() => app.quit(), 1500);
  });
} else {
  app.on('second-instance', (_event, argv) => {
    const url = argv.find((a) => typeof a === 'string' && a.startsWith('melodex://'));
    if (url) {
      handleOsAuthUrl(url);
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.on('before-quit', () => {
    if (loopbackClose) {
      void loopbackClose();
      loopbackClose = null;
    }
  });

  void bootstrap();
}
