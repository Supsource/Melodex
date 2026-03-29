import { contextBridge, ipcRenderer } from 'electron';

import {
  IPC_CHANNELS,
  type ElectronBridge,
  type MenuAction,
  type MusicProject
} from '../src/common/types';

const bridge: ElectronBridge = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.appGetInfo)
  },
  ai: {
    interpretPrompt: (prompt: string, project?: MusicProject) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiInterpretPrompt, prompt, project)
  },
  project: {
    newProject: () => ipcRenderer.invoke(IPC_CHANNELS.projectNew),
    openProject: () => ipcRenderer.invoke(IPC_CHANNELS.projectOpen),
    saveProject: (project: MusicProject) => ipcRenderer.invoke(IPC_CHANNELS.projectSave, project),
    exportStems: (project: MusicProject) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectExportStems, project),
    exportProject: (project: MusicProject) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectExportStems, project)
  },
  menu: {
    onAction: (listener: (action: MenuAction) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, action: MenuAction) => {
        listener(action);
      };

      ipcRenderer.on(IPC_CHANNELS.menuAction, handler);

      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.menuAction, handler);
      };
    }
  }
};

contextBridge.exposeInMainWorld('electron', bridge);
