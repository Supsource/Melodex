import { contextBridge, ipcRenderer } from 'electron';

import {
  type ExportProjectOptions,
  type ExportProjectResult,
  type ExportRendererCompletePayload,
  type ExportRendererProgressPayload,
  type ExportRendererRequest,
  type ExportWriteFileRequest,
  IPC_CHANNELS,
  type ElectronBridge,
  type ExportJobProgress,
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
    exportProject: (project: MusicProject, options?: Partial<ExportProjectOptions>) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectExport, project, options),
    onExportProgress: (listener: (progress: ExportJobProgress) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, progress: ExportJobProgress) => {
        listener(progress);
      };

      ipcRenderer.on(IPC_CHANNELS.exportProgress, handler);

      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.exportProgress, handler);
      };
    }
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
  },
  exporter: {
    sendReady: () => {
      ipcRenderer.send(IPC_CHANNELS.exportRendererReady);
    },
    onStart: (listener: (request: ExportRendererRequest) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, request: ExportRendererRequest) => {
        listener(request);
      };

      ipcRenderer.on(IPC_CHANNELS.exportRendererStart, handler);

      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.exportRendererStart, handler);
      };
    },
    sendProgress: (payload: ExportRendererProgressPayload) => {
      ipcRenderer.send(IPC_CHANNELS.exportRendererProgress, payload);
    },
    sendComplete: (payload: ExportRendererCompletePayload) => {
      ipcRenderer.send(IPC_CHANNELS.exportRendererComplete, payload);
    },
    sendError: (jobId: string, message: string) => {
      ipcRenderer.send(IPC_CHANNELS.exportRendererError, { jobId, message });
    },
    writeFile: (request: ExportWriteFileRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.exportWriteFile, request) as Promise<string>
  }
};

contextBridge.exposeInMainWorld('electron', bridge);
