import { Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron';

import { IPC_CHANNELS, type MenuAction } from '../common/types';

function dispatchMenuAction(action: MenuAction, browserWindow: BrowserWindow | null): void {
  browserWindow?.webContents.send(IPC_CHANNELS.menuAction, action);
}

export function createAppMenu(getWindow: () => BrowserWindow | null): void {
  const isMac = process.platform === 'darwin';

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'AI Music OS',
            submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }]
          } satisfies MenuItemConstructorOptions
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'New Project',
          accelerator: 'CmdOrCtrl+N',
          click: () => dispatchMenuAction('project:new', getWindow())
        },
        {
          label: 'Open Project',
          accelerator: 'CmdOrCtrl+O',
          click: () => dispatchMenuAction('project:open', getWindow())
        },
        {
          label: 'Save Project',
          accelerator: 'CmdOrCtrl+S',
          click: () => dispatchMenuAction('project:save', getWindow())
        },
        { type: 'separator' },
        {
          label: 'Export Stems & Master…',
          accelerator: 'CmdOrCtrl+Shift+E',
          click: () => dispatchMenuAction('project:export', getWindow())
        }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        {
          label: 'Undo',
          accelerator: 'CmdOrCtrl+Z',
          click: () => dispatchMenuAction('edit:undo', getWindow())
        },
        {
          label: 'Redo',
          accelerator: 'CmdOrCtrl+Shift+Z',
          click: () => dispatchMenuAction('edit:redo', getWindow())
        },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        ...(isMac ? ([{ role: 'pasteAndMatchStyle' }] satisfies MenuItemConstructorOptions[]) : []),
        { role: 'delete' },
        { type: 'separator' },
        { role: 'selectAll' }
      ]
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
        { role: 'togglefullscreen' }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
