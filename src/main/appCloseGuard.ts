import { app, BrowserWindow, ipcMain } from 'electron';

import { IPC_CHANNELS } from '../common/types';

let allowClose = false;
let pendingQuit = false;

export function attachWindowCloseGuard(window: BrowserWindow): void {
  window.on('close', (event) => {
    if (allowClose) {
      return;
    }
    event.preventDefault();
    if (!window.isDestroyed()) {
      window.webContents.send(IPC_CHANNELS.appCloseRequest, pendingQuit);
    }
  });
}

export function registerAppCloseIpc(): void {
  ipcMain.removeHandler(IPC_CHANNELS.appConfirmClose);
  ipcMain.handle(IPC_CHANNELS.appConfirmClose, async (_event, quit: unknown) => {
    allowClose = true;
    const shouldQuit = quit === true || pendingQuit;
    if (shouldQuit) {
      app.quit();
      return;
    }
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.close();
      }
    }
    // macOS keeps the app alive with no windows; re-arm the guard for the next window.
    // Windows/Linux quit from window-all-closed and need allowClose true for that app.quit().
    if (process.platform === 'darwin') {
      setImmediate(() => {
        allowClose = false;
        pendingQuit = false;
      });
    }
  });
}

export function registerBeforeQuitGuard(): void {
  app.on('before-quit', (event) => {
    if (allowClose) {
      return;
    }
    pendingQuit = true;
    event.preventDefault();
    const win = BrowserWindow.getAllWindows()[0];
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.appCloseRequest, true);
      return;
    }
    allowClose = true;
    app.quit();
  });
}
