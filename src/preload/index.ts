import { contextBridge, ipcRenderer } from 'electron';

import { IPC_CHANNELS, type DesktopBridge, type MenuAction, type MusicProject } from '../common/types';

const bridge: DesktopBridge = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.appGetInfo)
  },
  project: {
    newProject: () => ipcRenderer.invoke(IPC_CHANNELS.projectNew),
    openProject: () => ipcRenderer.invoke(IPC_CHANNELS.projectOpen),
    saveProject: (project: MusicProject) => ipcRenderer.invoke(IPC_CHANNELS.projectSave, project),
    exportStems: (project: MusicProject) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectExportStems, project)
  },
  ai: {
    interpretPrompt: (prompt: string, project: MusicProject) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiInterpretPrompt, prompt, project)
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

contextBridge.exposeInMainWorld('aiMusicOS', bridge);
