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

const envPath = app.isPackaged
  ? path.join(process.resourcesPath, '.env')
  : path.join(process.cwd(), '.env');

dotenv.config({ path: envPath });

// Chromium audio callback size. 512 frames @ 48 kHz ≈ 10.7 ms — tight DAW default.
// Must be set before app.whenReady().
app.commandLine.appendSwitch('audio-buffer-size', '512');

console.log('Control API:', runtimeControlApiUrl());
console.log('Gemini key loaded:', !!process.env.GEMINI_API_KEY);
console.log('OpenAI/Experiential key loaded:', !!(process.env.EXPLABS_API_KEY || process.env.OPENAI_API_KEY));
console.log('OpenAI base URL:', process.env.OPENAI_BASE_URL || process.env.EXPLABS_BASE_URL || '(default)');
console.log('Anthropic key loaded:', !!process.env.ANTHROPIC_API_KEY);

if (!process.env.GEMINI_API_KEY && !process.env.OPENAI_API_KEY && !process.env.EXPLABS_API_KEY && !process.env.ANTHROPIC_API_KEY) {
  console.warn('No AI API keys found. Using fallback interpreter.');
}

const PRELOAD_PATH = fileURLToPath(new URL('../preload/index.mjs', import.meta.url));
const RENDERER_INDEX_PATH = fileURLToPath(new URL('../renderer/index.html', import.meta.url));
const DEV_SERVER_URL = process.env.ELECTRON_RENDERER_URL;

const ICON_PATH = app.isPackaged
  ? path.join(process.resourcesPath, 'assets', 'icon.png')
  : path.join(process.cwd(), 'assets', 'images', 'Logo.png');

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
  const iconImage = nativeImage.createFromPath(ICON_PATH);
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
    icon: iconImage,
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

  if (DEV_SERVER_URL) {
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

  if (process.platform === 'darwin') {
    app.dock.setIcon(ICON_PATH);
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
