import { contextBridge, ipcRenderer } from 'electron';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  type MusicProject,
  type ProjectMeta,
  type RemixProgressEvent,
  type AudioImportResult
} from '../src/common/types';

const PRELOAD_DIR = dirname(fileURLToPath(import.meta.url));

function resolveAssetPath(relativePath: string): string {
  const normalizedPath = relativePath.replace(/^\/+/, '');
  const candidates = [
    resolve(PRELOAD_DIR, '../renderer', normalizedPath),
    resolve(PRELOAD_DIR, '../../assets', normalizedPath),
    resolve(process.cwd(), 'dist/renderer', normalizedPath),
    resolve(process.cwd(), 'assets', normalizedPath),
    resolve(process.resourcesPath ?? '', 'assets', normalizedPath)
  ];

  const resolvedPath = candidates.find((candidate) => existsSync(candidate));

  if (!resolvedPath) {
    throw new Error(`Unable to resolve asset file: ${relativePath}`);
  }

  return resolvedPath;
}

const bridge: ElectronBridge = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.appGetInfo),
    readAssetFile: async (relativePath: string) => {
      const resolvedPath = resolveAssetPath(relativePath);
      const file = await readFile(resolvedPath);

      console.info('[Preload] Read asset file', {
        relativePath,
        resolvedPath,
        bytes: file.byteLength
      });

      return new Uint8Array(file);
    }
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
    listRecent: () => ipcRenderer.invoke(IPC_CHANNELS.projectListRecent),
    openProjectPath: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.projectOpenPath, filePath),
    openProjectById: (projectId: string) => ipcRenderer.invoke(IPC_CHANNELS.projectOpenById, projectId),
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
  },
  audio: {
    importFile: () => ipcRenderer.invoke(IPC_CHANNELS.audioImportFile),
    startRemixAnalysis: (result: AudioImportResult) =>
      ipcRenderer.invoke(IPC_CHANNELS.audioStartRemixAnalysis, result),
    onRemixProgress: (listener: (event: RemixProgressEvent) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, progressEvent: RemixProgressEvent) => {
        listener(progressEvent);
      };

      ipcRenderer.on(IPC_CHANNELS.audioRemixProgress, handler);

      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.audioRemixProgress, handler);
      };
    },
    onRemixComplete: (listener: (project: MusicProject) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, project: MusicProject) => {
        listener(project);
      };

      ipcRenderer.on(IPC_CHANNELS.audioRemixComplete, handler);

      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.audioRemixComplete, handler);
      };
    },
    resolveAudioPath: (relativePath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.audioResolvePath, relativePath),
    readAudioFile: (relativePath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.audioReadFile, relativePath)
  }
};

contextBridge.exposeInMainWorld('electron', bridge);
