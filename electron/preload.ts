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
  type ExportRunFffmpegRequest,
  type ExportRunFffmpegResult,
  IPC_CHANNELS,
  type ElectronBridge,
  type ExportJobProgress,
  type MenuAction,
  type MissingAssetRef,
  type MusicProject,
  type ProjectMeta,
  type RemixProgressEvent,
  type AudioImportResult,
  type CopilotApiMessage,
  type CopilotStreamEvent,
  type MidiCopilotPredictPayload,
  type MidiCopilotPredictResult,
  type MidiCopilotSettings,
  type ProjectFoundationGenerateRequest,
  type ProjectFoundationGenerateResult,
  type WebSearchResponse,
  type ExportStemTrackProgress,
  type AuthHandoffEvent,
  type AuthPublicSession,
  type EntitlementSnapshot,
  type CreditBalance,
  type ControlPlaneResult,
  type GenerationJobStart,
  type IpcResult,
  type LibrarySample,
  type ScannedPlugin,
  type PluginSlot,
  type PluginLoadResult,
  type PluginHostStatus,
  type UserPreferences,
  type MidiContentDownloadProgress,
  type MidiContentInstallStatus,
  type MidiContentPackLatest,
  type MidiContentClipMeta,
  type MidiLibraryClipDetail,
  type UpdateStatus
} from '../src/common/types';

const PRELOAD_DIR = dirname(fileURLToPath(import.meta.url));

function resolveAssetPath(relativePath: string): string {
  const normalizedPath = relativePath.replace(/^\/+/, '');
  const candidates = [
    resolve(process.resourcesPath ?? '', 'assets', normalizedPath),
    resolve(PRELOAD_DIR, '../renderer', normalizedPath),
    resolve(PRELOAD_DIR, '../../assets', normalizedPath),
    resolve(process.cwd(), 'dist/renderer', normalizedPath),
    resolve(process.cwd(), 'assets', normalizedPath)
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
    },
    onCloseRequest: (listener: (quit: boolean) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, quit: boolean) => {
        listener(Boolean(quit));
      };
      ipcRenderer.on(IPC_CHANNELS.appCloseRequest, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.appCloseRequest, handler);
      };
    },
    confirmClose: (quit: boolean) => ipcRenderer.invoke(IPC_CHANNELS.appConfirmClose, quit) as Promise<void>
  },
  dialog: {
    openDirectory: (defaultPath?: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.dialogOpenDirectory, defaultPath ?? null) as Promise<string | null>
  },
  ai: {
    interpretPrompt: (prompt: string, project?: MusicProject, options?: { jobId?: string }) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiInterpretPrompt, prompt, project, options),
    cancelJob: (jobId: string) => ipcRenderer.invoke(IPC_CHANNELS.aiCancelJob, jobId) as Promise<void>,
    finishJob: (jobId: string) => ipcRenderer.invoke(IPC_CHANNELS.aiFinishJob, jobId) as Promise<void>,
    planMusicalEdit: (input: {
      prompt: string;
      project: MusicProject;
      provider: 'gemini' | 'openai' | 'anthropic';
      model?: string;
      selectedTrackIds?: string[];
      selectedClipIds?: string[];
      explicitClips?: import('../src/common/musicalContext').ExplicitClipContext[];
      focusedSectionId?: string | null;
      playbackLoop?: { startBar: number; endBar: number } | null;
      playheadBar?: number;
      jobId?: string;
    }) => ipcRenderer.invoke(IPC_CHANNELS.aiPlanMusicalEdit, input),
    copilotRound: (project: MusicProject, messages: CopilotApiMessage[], options?: { jobId?: string }) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiCopilotRound, project, messages, options?.jobId ?? null),
    onCopilotStream: (listener: (event: CopilotStreamEvent) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: CopilotStreamEvent) => {
        listener(payload);
      };
      ipcRenderer.on(IPC_CHANNELS.aiCopilotStream, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.aiCopilotStream, handler);
      };
    },
    generateProjectFoundation: (
      request: ProjectFoundationGenerateRequest,
      options?: { jobId?: string }
    ) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectFoundationGenerate, request, options?.jobId ?? null) as Promise<
        import('../src/common/types').IpcResult<ProjectFoundationGenerateResult | null>
      >,
    generateInstrument: (
      request: import('../src/common/types').GenerateInstrumentRequest,
      options?: { jobId?: string }
    ) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiGenerateInstrument, request, options?.jobId ?? null) as Promise<
        import('../src/common/types').IpcResult<import('../src/common/types').GenerateInstrumentResult | null>
      >,
    onGenerateInstrumentProgress: (listener: (event: import('../src/common/types').InstrumentGenerationProgress) => void) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        payload: import('../src/common/types').InstrumentGenerationProgress
      ) => {
        listener(payload);
      };
      ipcRenderer.on(IPC_CHANNELS.aiGenerateInstrumentProgress, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.aiGenerateInstrumentProgress, handler);
      };
    },
    getProviderStatus: () =>
      ipcRenderer.invoke(IPC_CHANNELS.aiProviderStatus) as Promise<
        import('../src/common/types').AiProviderStatus
      >
  },
  project: {
    newProject: () => ipcRenderer.invoke(IPC_CHANNELS.projectNew),
    openProject: () => ipcRenderer.invoke(IPC_CHANNELS.projectOpen),
    saveProject: (project: MusicProject) => ipcRenderer.invoke(IPC_CHANNELS.projectSave, project),
    autoSave: (project: MusicProject) => ipcRenderer.invoke(IPC_CHANNELS.projectAutoSave, project),
    exportProject: (project: MusicProject, options?: Partial<ExportProjectOptions>) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectExport, project, options),
    exportMidi: (
      project: MusicProject,
      options?: { directory?: string; selectedTrackIds?: string[] }
    ) => ipcRenderer.invoke(IPC_CHANNELS.projectExportMidi, project, options),
    listRecent: () => ipcRenderer.invoke(IPC_CHANNELS.projectListRecent),
    removeRecent: (projectId: string) => ipcRenderer.invoke(IPC_CHANNELS.projectRemoveRecent, projectId),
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
    },
    onExportStemTrackProgress: (listener: (progress: ExportStemTrackProgress) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, progress: ExportStemTrackProgress) => {
        listener(progress);
      };

      ipcRenderer.on(IPC_CHANNELS.exportStemTrackProgress, handler);

      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.exportStemTrackProgress, handler);
      };
    },
    onAssetsMissing: (listener: (items: MissingAssetRef[]) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, items: MissingAssetRef[]) => {
        listener(items);
      };

      ipcRenderer.on(IPC_CHANNELS.projectAssetsMissing, handler);

      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.projectAssetsMissing, handler);
      };
    },
    relinkAsset: (projectPath: string, clipId: string, newFilePath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectRelinkAsset, projectPath, clipId, newFilePath),
    listZipHistory: (projectPath: string) => ipcRenderer.invoke(IPC_CHANNELS.projectListHistory, projectPath),
    readHistorySnapshot: (projectPath: string, historyFileName: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectReadHistorySnapshot, projectPath, historyFileName),
    saveThumbnail: (projectId: string, pngBytes: Uint8Array) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectSaveThumbnail, projectId, pngBytes),
    getThumbnailDataUrl: (absolutePath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectThumbnailDataUrl, absolutePath),
    checkAutosaveRecovery: () => ipcRenderer.invoke(IPC_CHANNELS.projectCheckAutosaveRecovery),
    restoreAutosave: (projectPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectRestoreAutosave, projectPath)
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
      ipcRenderer.invoke(IPC_CHANNELS.exportWriteFile, request) as Promise<string>,
    runFfmpegJob: (request: ExportRunFffmpegRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.exportRunFffmpeg, request) as Promise<ExportRunFffmpegResult>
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
  },
  library: {
    scanSamples: () =>
      ipcRenderer.invoke(IPC_CHANNELS.libraryScanSamples) as Promise<
        IpcResult<LibrarySample[]>
      >,
    addSampleFolder: () =>
      ipcRenderer.invoke(IPC_CHANNELS.libraryAddSampleFolder) as Promise<
        IpcResult<{ folderPath: string | null; samples: LibrarySample[] }>
      >
  },
  content: {
    midi: {
      status: () =>
        ipcRenderer.invoke(IPC_CHANNELS.contentMidiStatus) as Promise<MidiContentInstallStatus>,
      latest: () =>
        ipcRenderer.invoke(IPC_CHANNELS.contentMidiLatest) as Promise<IpcResult<MidiContentPackLatest | null>>,
      download: () =>
        ipcRenderer.invoke(IPC_CHANNELS.contentMidiDownload) as Promise<IpcResult<MidiContentInstallStatus | null>>,
      cancel: () => ipcRenderer.invoke(IPC_CHANNELS.contentMidiCancel) as Promise<void>,
      onProgress: (listener: (progress: MidiContentDownloadProgress) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, progress: MidiContentDownloadProgress) => {
          listener(progress);
        };
        ipcRenderer.on(IPC_CHANNELS.contentMidiProgress, handler);
        return () => {
          ipcRenderer.removeListener(IPC_CHANNELS.contentMidiProgress, handler);
        };
      },
      search: (query: string, category?: string | null) =>
        ipcRenderer.invoke(IPC_CHANNELS.contentMidiSearch, query, category ?? null) as Promise<MidiContentClipMeta[]>,
      getClip: (id: string) =>
        ipcRenderer.invoke(IPC_CHANNELS.contentMidiGetClip, id) as Promise<MidiLibraryClipDetail | null>
    }
  },
  midiCopilot: {
    predict: (payload: MidiCopilotPredictPayload) =>
      ipcRenderer.invoke(IPC_CHANNELS.midiCopilotPredict, payload) as Promise<MidiCopilotPredictResult>
  },
  features: {
    getMidiCopilot: () =>
      ipcRenderer.invoke(IPC_CHANNELS.featuresGetMidiCopilot) as Promise<MidiCopilotSettings>,
    setMidiCopilot: (partial: Partial<MidiCopilotSettings>) =>
      ipcRenderer.invoke(IPC_CHANNELS.featuresSetMidiCopilot, partial) as Promise<void>
  },
  preferences: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.preferencesGet) as Promise<UserPreferences>,
    patch: (partial: Partial<UserPreferences>) =>
      ipcRenderer.invoke(IPC_CHANNELS.preferencesPatch, partial) as Promise<UserPreferences>
  },
  exportLocation: {
    getRememberedDirectory: () =>
      ipcRenderer.invoke(IPC_CHANNELS.exportGetRememberedDirectory) as Promise<string | null>
  },
  plugins: {
    scan: () => ipcRenderer.invoke(IPC_CHANNELS.pluginScan) as Promise<IpcResult<ScannedPlugin[]>>,
    load: (trackId: string, slot: PluginSlot) =>
      ipcRenderer.invoke(IPC_CHANNELS.pluginLoad, trackId, slot) as Promise<IpcResult<PluginLoadResult>>,
    unload: (slotId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.pluginUnload, slotId) as Promise<IpcResult<{ success: boolean }>>,
    setParam: (slotId: string, paramId: string, value: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.pluginSetParam, slotId, paramId, value) as Promise<IpcResult<{ success: boolean }>>,
    getState: () => ipcRenderer.invoke(IPC_CHANNELS.pluginGetState) as Promise<IpcResult<PluginHostStatus>>,
    openEditor: (slotId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.pluginOpenEditor, slotId) as Promise<IpcResult<{ success: boolean; error?: string }>>
  },
  webSearch: (query: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.webSearch, query) as Promise<WebSearchResponse>,
  auth: {
    login: () => ipcRenderer.invoke(IPC_CHANNELS.authLogin) as Promise<void>,
    logout: () => ipcRenderer.invoke(IPC_CHANNELS.authLogout) as Promise<void>,
    getSession: () => ipcRenderer.invoke(IPC_CHANNELS.authGetSession) as Promise<AuthPublicSession>,
    onAuthState: (listener: (session: AuthPublicSession) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, session: AuthPublicSession) => {
        listener(session);
      };
      ipcRenderer.on(IPC_CHANNELS.authStateChanged, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.authStateChanged, handler);
      };
    },
    onHandoff: (listener: (event: AuthHandoffEvent) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: AuthHandoffEvent) => {
        listener(payload);
      };
      ipcRenderer.on(IPC_CHANNELS.authHandoff, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.authHandoff, handler);
      };
    }
  },
  entitlements: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.entitlementsGet) as Promise<EntitlementSnapshot>,
    onChanged: (listener: (snapshot: EntitlementSnapshot) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, snapshot: EntitlementSnapshot) => {
        listener(snapshot);
      };
      ipcRenderer.on(IPC_CHANNELS.entitlementsChanged, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.entitlementsChanged, handler);
      };
    },
    manageBilling: () => ipcRenderer.invoke(IPC_CHANNELS.billingManage) as Promise<void>,
    getCredits: () => ipcRenderer.invoke(IPC_CHANNELS.creditsGet) as Promise<CreditBalance>
  },
  controlPlane: {
    beginGeneration: (input: { prompt: string; trackTypes?: string[]; provider?: string; idempotencyKey: string }) =>
      ipcRenderer.invoke(IPC_CHANNELS.generationBegin, input) as Promise<ControlPlaneResult<GenerationJobStart>>,
    completeGeneration: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.generationComplete, id) as Promise<ControlPlaneResult<GenerationJobStart>>,
    failGeneration: (id: string, error?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.generationFail, id, error) as Promise<ControlPlaneResult<GenerationJobStart>>
  },
  updater: {
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.updaterGetStatus) as Promise<UpdateStatus>,
    download: () => ipcRenderer.invoke(IPC_CHANNELS.updaterDownload) as Promise<void>,
    install: () => ipcRenderer.invoke(IPC_CHANNELS.updaterInstall) as Promise<void>,
    onStatus: (listener: (status: UpdateStatus) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, status: UpdateStatus) => {
        listener(status);
      };
      ipcRenderer.on(IPC_CHANNELS.updaterStatus, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.updaterStatus, handler);
      };
    }
  }
};

contextBridge.exposeInMainWorld('electron', bridge);
