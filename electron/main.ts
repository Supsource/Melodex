import dotenv from 'dotenv';
import path from 'node:path';
import { app, BrowserWindow, screen, shell, nativeImage } from 'electron';
import { fileURLToPath } from 'node:url';

import { IPC_CHANNELS } from '../src/common/types';
import { registerIpcHandlers } from '../src/main/ipcHandlers';
import {
  ensureFreshSession,
  exchangeDesktopCode,
  getPublicSession,
  loadStoredToken,
  onAuthSessionChanged,
  parseMelodexAuthCode
} from '../src/main/services/authManager';
import { runtimeControlApiUrl } from '../src/main/services/controlPlaneClient';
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
const pendingMelodexUrls: string[] = [];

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

async function ingestMelodexDeepLink(rawUrl: string): Promise<void> {
  const code = parseMelodexAuthCode(rawUrl);
  if (!code) {
    return;
  }
  try {
    await exchangeDesktopCode(code);
    sendAuthState(mainWindow);
    const snapshot = await fetchEntitlements();
    sendEntitlements(mainWindow, snapshot);
  } catch {
    /* invalid */
  }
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

  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('melodex', process.execPath, [path.resolve(process.argv[1]!)]);
  } else {
    app.setAsDefaultProtocolClient('melodex');
  }

  await loadStoredToken();
  await ensureFreshSession();
  onAuthSessionChanged((session) => {
    sendAuthState(mainWindow);
    if (!session.isAuthenticated) {
      void fetchEntitlements().then((snapshot) => sendEntitlements(mainWindow, snapshot));
    }
  });
  if (getPublicSession().isAuthenticated) {
    void fetchEntitlements();
  }

  const argvUrl = process.argv.find((a) => typeof a === 'string' && a.startsWith('melodex://'));
  if (argvUrl) {
    await ingestMelodexDeepLink(argvUrl);
  }

  configureExportService({
    preloadPath: PRELOAD_PATH,
    ...(DEV_SERVER_URL ? { rendererUrl: DEV_SERVER_URL } : {})
  });
  registerExportFileHandler();
  registerExportFfmpegJobHandler();

  mainWindow = createMainWindow();
  registerIpcHandlers(mainWindow);
  registerAppCloseIpc();
  registerBeforeQuitGuard();
  createAppMenu(() => mainWindow);

  while (pendingMelodexUrls.length > 0) {
    const next = pendingMelodexUrls.shift();
    if (next) {
      await ingestMelodexDeepLink(next);
    }
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
      registerIpcHandlers(mainWindow);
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
  console.error(
    'Another Melodex Studio instance is already running. Quit it and start again.'
  );
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const url = argv.find((a) => typeof a === 'string' && a.startsWith('melodex://'));
    if (url) {
      void ingestMelodexDeepLink(url);
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    if (mainWindow) {
      void ingestMelodexDeepLink(url);
    } else {
      pendingMelodexUrls.push(url);
    }
  });

  void bootstrap();
}
