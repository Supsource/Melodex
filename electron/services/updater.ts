import { app, BrowserWindow, ipcMain } from 'electron';
import electronUpdater from 'electron-updater';

const { autoUpdater } = electronUpdater;

import { DESKTOP_UPDATE_FEED_URL } from '../../src/common/desktopUpdates';
import { isNewerVersion } from '../../src/common/semver';
import { IPC_CHANNELS, type UpdateStatus } from '../../src/common/types';

const CHECK_DELAY_MS = 10_000;

let status: UpdateStatus = { status: 'idle' };
let configured = false;
let started = false;

function logError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[updater]', message);
}

function currentStatus(): UpdateStatus {
  return status;
}

function broadcastStatus(next: UpdateStatus): void {
  status = next;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.updaterStatus, next);
    }
  }
}

function configureUpdater(): void {
  if (configured) {
    return;
  }
  configured = true;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.setFeedURL({
    provider: 'generic',
    url: DESKTOP_UPDATE_FEED_URL
  });

  autoUpdater.on('update-available', (info) => {
    const version = info.version;
    if (!isNewerVersion(version, app.getVersion())) {
      broadcastStatus({ status: 'idle' });
      return;
    }
    broadcastStatus({ status: 'available', version });
  });

  autoUpdater.on('update-not-available', () => {
    if (status.status === 'downloading' || status.status === 'downloaded') {
      return;
    }
    broadcastStatus({ status: 'idle' });
  });

  autoUpdater.on('download-progress', (progress) => {
    const version = status.status === 'downloading' || status.status === 'available' || status.status === 'downloaded'
      ? status.version
      : app.getVersion();
    const raw = progress.percent;
    const percent = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : null;
    broadcastStatus({ status: 'downloading', version, percent });
  });

  autoUpdater.on('update-downloaded', (info) => {
    const version = info.version || (status.status === 'downloading' || status.status === 'available' ? status.version : '');
    if (!version) {
      broadcastStatus({ status: 'idle' });
      return;
    }
    broadcastStatus({ status: 'downloaded', version });
  });

  autoUpdater.on('error', (error) => {
    logError(error);
    broadcastStatus({
      status: 'error',
      message: error instanceof Error ? error.message : 'Update check failed.'
    });
  });
}

async function checkForUpdates(): Promise<void> {
  if (!app.isPackaged) {
    return;
  }
  if (status.status === 'downloading' || status.status === 'downloaded') {
    return;
  }
  configureUpdater();
  broadcastStatus({ status: 'checking' });
  try {
    await autoUpdater.checkForUpdates();
    if (status.status === 'checking') {
      broadcastStatus({ status: 'idle' });
    }
  } catch (error) {
    logError(error);
    broadcastStatus({ status: 'error', message: 'Update check failed.' });
  }
}

async function downloadUpdate(): Promise<void> {
  if (!app.isPackaged) {
    return;
  }
  if (status.status !== 'available') {
    return;
  }
  configureUpdater();
  broadcastStatus({ status: 'downloading', version: status.version, percent: null });
  try {
    await autoUpdater.downloadUpdate();
  } catch (error) {
    logError(error);
    broadcastStatus({ status: 'error', message: 'Update download failed.' });
  }
}

function installUpdate(): void {
  if (!app.isPackaged || status.status !== 'downloaded') {
    return;
  }
  try {
    autoUpdater.quitAndInstall(false, true);
  } catch (error) {
    logError(error);
    broadcastStatus({ status: 'error', message: 'Update install failed.' });
  }
}

export function registerUpdaterIpc(): void {
  ipcMain.removeHandler(IPC_CHANNELS.updaterGetStatus);
  ipcMain.removeHandler(IPC_CHANNELS.updaterDownload);
  ipcMain.removeHandler(IPC_CHANNELS.updaterInstall);
  ipcMain.handle(IPC_CHANNELS.updaterGetStatus, async () => currentStatus());
  ipcMain.handle(IPC_CHANNELS.updaterDownload, async () => {
    await downloadUpdate();
  });
  ipcMain.handle(IPC_CHANNELS.updaterInstall, async () => {
    installUpdate();
  });
}

export function startDesktopUpdater(): void {
  registerUpdaterIpc();
  if (started || !app.isPackaged) {
    return;
  }
  started = true;
  setTimeout(() => {
    void checkForUpdates();
  }, CHECK_DELAY_MS);
}
