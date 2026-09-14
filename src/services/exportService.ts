import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, extname, join, parse } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BrowserWindow, app, ipcMain } from 'electron';

import type {
  ExportJobProgress,
  ExportProjectOptions,
  ExportProjectResult,
  ExportRendererCompletePayload,
  ExportRendererProgressPayload,
  ExportRunFffmpegRequest,
  ExportWriteFileRequest,
  MusicProject
} from '../common/types';
import { IPC_CHANNELS } from '../common/types';
import { beatsPerBarFromProject } from '../common/audioRender';
import { getProjectContentEndBar0 } from '../common/project';
import { coerceExportOptionsForCapabilities } from '../common/desktopRelease';
import {
  assertExportPathsUnderJobDirectory,
  assertPathUnderJobDirectory,
  resolveUnpackagedFfmpegBinary,
  runFfmpegArgv
} from './exportFfmpeg';

interface ActiveExportJob {
  directory: string;
  usedNames: Set<string>;
}

interface ExportWindowConfig {
  preloadPath: string;
  rendererUrl?: string;
}

const activeJobs = new Map<string, ActiveExportJob>();
const EXPORT_RENDERER_INDEX_PATH = fileURLToPath(new URL('../renderer/export.html', import.meta.url));

let exportWindowConfig: ExportWindowConfig | null = null;

function ensureUniqueName(fileName: string, usedNames: Set<string>): string {
  if (!usedNames.has(fileName)) {
    usedNames.add(fileName);
    return fileName;
  }

  const parsed = parse(fileName);
  let suffix = 1;

  while (usedNames.has(`${parsed.name}-${suffix}${parsed.ext}`)) {
    suffix += 1;
  }

  const nextName = `${parsed.name}-${suffix}${parsed.ext}`;
  usedNames.add(nextName);
  return nextName;
}

function normalizeBinary(data: Uint8Array): Uint8Array {
  if (data instanceof Uint8Array) {
    return data;
  }

  return new Uint8Array(data);
}

function publishExportProgress(browserWindow: BrowserWindow | null, progress: ExportJobProgress): void {
  if (!browserWindow || browserWindow.isDestroyed()) {
    return;
  }
  browserWindow.webContents.send(IPC_CHANNELS.exportProgress, progress);
  if (progress.stemTrack) {
    browserWindow.webContents.send(IPC_CHANNELS.exportStemTrackProgress, progress.stemTrack);
  }
}

function loadExportWindow(exportWindow: BrowserWindow): Promise<void> {
  const rendererUrl = exportWindowConfig?.rendererUrl;

  if (rendererUrl) {
    return exportWindow.loadURL(`${rendererUrl.replace(/\/$/, '')}/export.html`);
  }

  return exportWindow.loadFile(EXPORT_RENDERER_INDEX_PATH);
}

function createExportWindow(): BrowserWindow {
  if (!exportWindowConfig) {
    throw new Error('Export window config is not initialized.');
  }

  return new BrowserWindow({
    show: false,
    width: 640,
    height: 480,
    backgroundColor: '#101214',
    webPreferences: {
      preload: exportWindowConfig.preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });
}

export function configureExportService(config: ExportWindowConfig): void {
  exportWindowConfig = config;
}

export function registerExportFileHandler(): void {
  ipcMain.removeHandler(IPC_CHANNELS.exportWriteFile);
  ipcMain.handle(IPC_CHANNELS.exportWriteFile, async (_event, request: ExportWriteFileRequest) => {
    const job = activeJobs.get(request.jobId);

    if (!job) {
      throw new Error('Export job is no longer active.');
    }

    const extension = extname(request.suggestedName);
    const baseName = basename(request.suggestedName, extension);
    const uniqueName = ensureUniqueName(`${baseName}${extension}`, job.usedNames);
    const targetPath = join(job.directory, uniqueName);

    await mkdir(job.directory, { recursive: true });
    await writeFile(targetPath, normalizeBinary(request.data));

    return targetPath;
  });
}

export function registerExportFfmpegJobHandler(): void {
  ipcMain.removeHandler(IPC_CHANNELS.exportRunFffmpeg);
  ipcMain.handle(
    IPC_CHANNELS.exportRunFffmpeg,
    async (_event, request: ExportRunFffmpegRequest) => {
      const job = activeJobs.get(request.jobId);
      if (!job) {
        throw new Error('Export job is no longer active.');
      }

      assertExportPathsUnderJobDirectory(request.argv, job.directory);
      const cleanup = request.unlinkAfterSuccess ?? [];
      for (const p of cleanup) {
        assertPathUnderJobDirectory(p, job.directory);
      }

      if (app.isPackaged || !resolveUnpackagedFfmpegBinary()) {
        throw new Error('FFmpeg is not available in this build.');
      }

      const result = await runFfmpegArgv(request.argv);

      if (result.exitCode === 0 && cleanup.length > 0) {
        for (const p of cleanup) {
          await unlink(p);
        }
      }

      return result;
    }
  );
}

export async function exportProject(
  project: MusicProject,
  options: ExportProjectOptions,
  browserWindow: BrowserWindow | null,
  onProgress?: (progress: ExportJobProgress) => void
): Promise<ExportProjectResult> {
  if (!exportWindowConfig) {
    throw new Error('Export service has not been configured yet.');
  }

  const jobId = randomUUID();
  const optionsForRenderer = coerceExportOptionsForCapabilities(
    options,
    !app.isPackaged && Boolean(resolveUnpackagedFfmpegBinary())
  );
  const exportWindow = createExportWindow();
  activeJobs.set(jobId, {
    directory: optionsForRenderer.directory ?? '',
    usedNames: new Set<string>()
  });

  const forwardProgress = (progress: ExportJobProgress) => {
    publishExportProgress(browserWindow, progress);
    onProgress?.(progress);
  };

  forwardProgress({
    phase: 'preparing',
    message: 'Preparing offline export render...',
    progress: 0.02
  });

  // Capture export window console messages for debugging
  exportWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    const prefix = level === 0 ? '[ExportRenderer]' : level === 1 ? '[ExportRenderer warn]' : '[ExportRenderer error]';
    if (level === 2) {
      console.error(`${prefix} ${message} (${sourceId}:${line})`);
    } else if (level === 1) {
      console.warn(`${prefix} ${message}`);
    } else {
      console.log(`${prefix} ${message}`);
    }
  });

  try {
    const ready = new Promise<void>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        ipcMain.removeListener(IPC_CHANNELS.exportRendererReady, readyListener);
        reject(new Error('Export renderer did not initialize in time.'));
      }, 15_000);

      const readyListener = () => {
        clearTimeout(timeoutId);
        ipcMain.removeListener(IPC_CHANNELS.exportRendererReady, readyListener);
        resolve();
      };

      ipcMain.on(IPC_CHANNELS.exportRendererReady, readyListener);
    });

    await loadExportWindow(exportWindow);
    await ready;

    return await new Promise<ExportProjectResult>((resolve, reject) => {
      let settled = false;
      // Both mode with 6 stems × 83s (3677162 frames) needs >120s. Scale with project length.
      // Estimate: stems * (renderDuration * 0.6) + master * renderDuration + overhead. Use 5min min.
      const estimatedRenderSec = (() => {
        try {
          const bars = getProjectContentEndBar0(project);
          const bpb = beatsPerBarFromProject(project);
          const dur = bars * ((bpb * 60) / Math.max(1, project.bpm ?? 120)) + 1.5;
          const stemCount = optionsForRenderer.stems
            ? (optionsForRenderer.selectedTrackIds?.length ?? project.tracks?.length ?? 6)
            : 0;
          const totalAudioSec = (stemCount + (optionsForRenderer.master ? 1 : 0)) * dur;
          // Assume offline renders at ~5× realtime (conservative) plus FFmpeg
          return Math.ceil(totalAudioSec / 5) + 30;
        } catch {
          return 120;
        }
      })();
      const overallTimeoutMs = Math.max(180_000, estimatedRenderSec * 1000);
      console.info('[ExportService] Export overall timeout', { overallTimeoutMs, project: project.name });
      const overallTimeoutId = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        reject(new Error('Export timed out — the audio renderer did not complete in time.'));
      }, overallTimeoutMs);

      const cleanup = () => {
        clearTimeout(overallTimeoutId);
        ipcMain.removeListener(IPC_CHANNELS.exportRendererProgress, progressListener);
        ipcMain.removeListener(IPC_CHANNELS.exportRendererComplete, completeListener);
        ipcMain.removeListener(IPC_CHANNELS.exportRendererError, errorListener);
      };

      const progressListener = (_event: Electron.IpcMainEvent, payload: ExportRendererProgressPayload) => {
        if (payload.jobId !== jobId) {
          return;
        }

        forwardProgress(payload.progress);
      };

      const completeListener = (_event: Electron.IpcMainEvent, payload: ExportRendererCompletePayload) => {
        if (payload.jobId !== jobId) {
          return;
        }
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        forwardProgress({
          phase: 'complete',
          message: `Export complete. Wrote ${payload.result.files.length} files.`,
          progress: 1
        });
        resolve(payload.result);
      };

      const errorListener = (_event: Electron.IpcMainEvent, payload: { jobId: string; message: string }) => {
        if (payload.jobId !== jobId) {
          return;
        }
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        console.error('[ExportService] Export renderer error', payload);
        reject(new Error(payload.message));
      };

      ipcMain.on(IPC_CHANNELS.exportRendererProgress, progressListener);
      ipcMain.on(IPC_CHANNELS.exportRendererComplete, completeListener);
      ipcMain.on(IPC_CHANNELS.exportRendererError, errorListener);

      exportWindow.webContents.send(IPC_CHANNELS.exportRendererStart, {
        jobId,
        project,
        options: optionsForRenderer
      });
    });
  } finally {
    activeJobs.delete(jobId);
    if (!exportWindow.isDestroyed()) {
      exportWindow.destroy();
    }
  }
}
