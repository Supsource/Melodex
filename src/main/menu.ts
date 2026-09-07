import { app, Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron';

import { IPC_CHANNELS, type MenuAction } from '../common/types';

function dispatchMenuAction(action: MenuAction, browserWindow: BrowserWindow | null): void {
  browserWindow?.webContents.send(IPC_CHANNELS.menuAction, action);
}

export function createAppMenu(getWindow: () => BrowserWindow | null): void {
  const isMac = process.platform === 'darwin';
  const aboutItem = { role: 'about' } satisfies MenuItemConstructorOptions;

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'Melodex Studio',
            submenu: [
              aboutItem,
              { type: 'separator' },
              {
                label: 'Settings…',
                accelerator: 'CmdOrCtrl+,',
                click: () => dispatchMenuAction('app:settings', getWindow())
              },
              { type: 'separator' },
              {
                label: 'Quit Melodex Studio',
                accelerator: 'CmdOrCtrl+Q',
                click: () => {
                  app.quit();
                }
              }
            ]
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
        {
          label: 'Version History…',
          click: () => dispatchMenuAction('project:version-history', getWindow())
        },
        { type: 'separator' },
        {
          label: 'Export Stems & Master…',
          accelerator: 'CmdOrCtrl+Shift+E',
          click: () => dispatchMenuAction('project:export', getWindow())
        },
        ...(!isMac
          ? ([
              { type: 'separator' },
              {
                label: 'Settings…',
                accelerator: 'CmdOrCtrl+,',
                click: () => dispatchMenuAction('app:settings', getWindow())
              },
              { type: 'separator' },
              {
                label: 'Exit',
                click: () => {
                  app.quit();
                }
              }
            ] satisfies MenuItemConstructorOptions[])
          : [])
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
    },
    {
      label: 'Help',
      submenu: [
        aboutItem,
        {
          label: 'Shortcuts: Space / CmdOrCtrl+Z / CmdOrCtrl+Shift+Z',
          enabled: false
        }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
