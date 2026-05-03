import dotenv from 'dotenv';
import path from 'node:path';
import { app, BrowserWindow, shell } from 'electron';
import { fileURLToPath } from 'node:url';

const envPath = app.isPackaged
  ? path.join(process.resourcesPath, '.env')
  : path.join(process.cwd(), '.env');

dotenv.config({ path: envPath });

console.log('Gemini key loaded:', !!process.env.GEMINI_API_KEY);

if (!process.env.GEMINI_API_KEY) {
  console.warn('Gemini API key missing. Using fallback interpreter.');
}

import { registerIpcHandlers } from '../src/main/ipcHandlers';
import { createAppMenu } from '../src/main/menu';
import { registerExportFileHandler, registerExportFfmpegJobHandler, configureExportService } from '../src/services/exportService';

const PRELOAD_PATH = fileURLToPath(new URL('../preload/index.mjs', import.meta.url));
const RENDERER_INDEX_PATH = fileURLToPath(new URL('../renderer/index.html', import.meta.url));
const DEV_SERVER_URL = process.env.ELECTRON_RENDERER_URL;

let mainWindow: BrowserWindow | null = null;

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    title: 'Melodex Studio',
    width: 1400,
    height: 900,
    minWidth: 1280,
    minHeight: 860,
    show: false,
    backgroundColor: '#0a0a0a',
    titleBarStyle: process.platform === 'darwin' ? 'hidden' : 'default',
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

  return window;
}

async function bootstrap(): Promise<void> {
  app.setName('Melodex Studio');

  await app.whenReady();
  configureExportService({
    preloadPath: PRELOAD_PATH,
    ...(DEV_SERVER_URL ? { rendererUrl: DEV_SERVER_URL } : {})
  });
  registerExportFileHandler();
  registerExportFfmpegJobHandler();

  mainWindow = createMainWindow();
  registerIpcHandlers(mainWindow);
  createAppMenu(() => mainWindow);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
      registerIpcHandlers(mainWindow);
      createAppMenu(() => mainWindow);
    }
  });
}

void bootstrap();

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
