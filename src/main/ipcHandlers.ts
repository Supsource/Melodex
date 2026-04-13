import { app, dialog, ipcMain, type BrowserWindow } from 'electron';
import { basename, dirname, join } from 'node:path';
import { copyFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

import { hasPlayableContent } from '../common/playback';
import {
  IPC_CHANNELS,
  type AIResponse,
  type AudioImportResult,
  type ExportMasterFormat,
  type ExportProjectOptions,
  type ExportProjectResult,
  type IpcResult,
  type MusicProject,
  type ProjectMeta
} from '../common/types';
import * as mm from 'music-metadata';
import { interpretPrompt } from '../services/aiInterpreter';
import { exportProject as runExportProject } from '../services/exportService';
import {
  addRecentProject,
  loadRecentProjects
} from './recentProjects';
import {
  createNewProject,
  loadProject,
  saveProject
} from '../services/projectService';
import { runRemixPipeline } from './remixPipeline';

let currentProject: MusicProject | null = null;

function ok<T>(data: T, message: string): IpcResult<T> {
  return {
    success: true,
    data,
    message
  };
}

function cancelled<T>(data: T, message: string): IpcResult<T> {
  return {
    success: false,
    data,
    message,
    cancelled: true
  };
}

function failure<T>(data: T, error: unknown, message: string): IpcResult<T> {
  return {
    success: false,
    data,
    message,
    error: error instanceof Error ? error.message : 'Unknown error'
  };
}

async function handleNewProject(): Promise<IpcResult<MusicProject | null>> {
  console.log('[IPC] handleNewProject called');
  try {
    currentProject = await createNewProject('Untitled Project');
    console.log('[IPC] handleNewProject created project:', { id: currentProject?.id, name: currentProject?.name, tracks: currentProject?.tracks?.length ?? 0 });
    if (currentProject) {
      const projectMeta: ProjectMeta = {
        id: currentProject.id,
        name: currentProject.name,
        bpm: currentProject.bpm,
        key: currentProject.key,
        durationBars: currentProject.durationBars ?? 16,
        lastOpenedAt: new Date().toISOString(),
        filePath: currentProject.filePath
      };
      await addRecentProject(projectMeta);
    }
    return ok(currentProject, 'Started a new project with the default writing template.');
  } catch (error) {
    return failure(null, error, 'Unable to create a new project.');
  }
}

async function handleOpenProject(browserWindow: BrowserWindow): Promise<IpcResult<MusicProject | null>> {
  try {
    const result = await dialog.showOpenDialog(browserWindow, {
      title: 'Open Project',
      filters: [
        {
          name: 'Melodex Studio Project',
          extensions: ['musicproj']
        }
      ],
      properties: ['openFile']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return cancelled(currentProject, 'Open project was cancelled.');
    }

    const [selectedPath] = result.filePaths;

    if (!selectedPath) {
      return cancelled(currentProject, 'Open project was cancelled.');
    }

    currentProject = await loadProject(selectedPath);

    if (currentProject) {
      const projectMeta: ProjectMeta = {
        id: currentProject.id,
        name: currentProject.name,
        bpm: currentProject.bpm,
        key: currentProject.key,
        durationBars: currentProject.durationBars ?? 16,
        lastOpenedAt: new Date().toISOString(),
        filePath: currentProject.filePath
      };
      await addRecentProject(projectMeta);
    }

    return ok(currentProject, `Opened ${currentProject.name}.`);
  } catch (error) {
    return failure(currentProject, error, 'Unable to open the selected project.');
  }
}

async function handleOpenProjectPath(filePath: string): Promise<IpcResult<MusicProject | null>> {
  if (!filePath) {
    return cancelled(currentProject, 'No file path provided.');
  }

  try {
    currentProject = await loadProject(filePath);

    if (!currentProject) {
      return cancelled(currentProject, 'Unable to load project from path.');
    }

    const projectMeta: ProjectMeta = {
      id: currentProject.id,
      name: currentProject.name,
      bpm: currentProject.bpm,
      key: currentProject.key,
      durationBars: currentProject.durationBars ?? 16,
      lastOpenedAt: new Date().toISOString(),
      filePath: currentProject.filePath
    };
    await addRecentProject(projectMeta);

    return ok(currentProject, `Opened ${currentProject.name}.`);
  } catch (error) {
    return failure(currentProject, error, 'Unable to open the project from path.');
  }
}

async function resolveSavePath(
  browserWindow: BrowserWindow,
  project: MusicProject
): Promise<string | null> {
  if (project.filePath) {
    return project.filePath;
  }

  const defaultName = `${project.name || 'untitled-project'}.musicproj`;
  const result = await dialog.showSaveDialog(browserWindow, {
    title: 'Save Project',
    defaultPath: join(app.getPath('documents'), defaultName),
    filters: [
      {
        name: 'Melodex Studio Project',
        extensions: ['musicproj']
      }
    ]
  });

  return result.canceled ? null : result.filePath ?? null;
}

async function handleSaveProject(
  browserWindow: BrowserWindow,
  project: MusicProject | null
): Promise<IpcResult<MusicProject | null>> {
  const projectToSave = project ?? currentProject;

  if (!projectToSave) {
    return cancelled(null, 'There is no project to save yet.');
  }

  try {
    const targetPath = await resolveSavePath(browserWindow, projectToSave);

    if (!targetPath) {
      return cancelled(projectToSave, 'Save project was cancelled.');
    }

    const fileName = basename(targetPath, '.musicproj');
    const projectWithName = { ...projectToSave, name: fileName, filePath: targetPath };
    await saveProject(projectWithName, targetPath);
    currentProject = await loadProject(targetPath);

    const projectMeta: ProjectMeta = {
      id: currentProject.id,
      name: currentProject.name,
      bpm: currentProject.bpm,
      key: currentProject.key,
      durationBars: currentProject.durationBars ?? 16,
      lastOpenedAt: new Date().toISOString(),
      filePath: currentProject.filePath
    };
    await addRecentProject(projectMeta);

    return ok(currentProject, `Saved ${currentProject.name}.`);
  } catch (error) {
    return failure(projectToSave, error, 'Unable to save the current project.');
  }
}

async function handleExportStems(
  browserWindow: BrowserWindow,
  project: MusicProject | null,
  options?: Partial<ExportProjectOptions>
): Promise<IpcResult<ExportProjectResult | null>> {
  const projectToExport = project ?? currentProject;

  if (!projectToExport) {
    return cancelled(null, 'Create or open a project before exporting stems.');
  }

  if (!hasPlayableContent(projectToExport)) {
    return cancelled(null, 'There is no playable audio content to export yet.');
  }

  try {
    const defaultDirectory = projectToExport.filePath
      ? dirname(projectToExport.filePath)
      : app.getPath('music');
    const result = await dialog.showOpenDialog(browserWindow, {
      title: 'Export Stems & Master',
      defaultPath: defaultDirectory,
      properties: ['openDirectory', 'createDirectory']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return cancelled(null, 'Export stems was cancelled.');
    }

    const formatSelection = await dialog.showMessageBox(browserWindow, {
      type: 'question',
      title: 'Master Format',
      message: 'Choose the master export format.',
      detail: 'Track stems will always be exported as WAV files for the MVP.',
      buttons: ['Master WAV', 'Master MP3', 'Cancel'],
      defaultId: options?.masterFormat === 'mp3' ? 1 : 0,
      cancelId: 2
    });

    if (formatSelection.response === 2) {
      return cancelled(null, 'Export stems was cancelled.');
    }

    const masterFormat: ExportMasterFormat =
      options?.masterFormat ?? (formatSelection.response === 1 ? 'mp3' : 'wav');

    const [selectedPath] = result.filePaths;
    const targetLabel = selectedPath ?? basename(defaultDirectory);
    const exportResult = await runExportProject(
      projectToExport,
      {
        directory: selectedPath ?? defaultDirectory,
        stems: true,
        master: true,
        masterFormat
      },
      browserWindow
    );

    return ok(exportResult, `Exported ${exportResult.files.length} audio files to ${targetLabel}.`);
  } catch (error) {
    return failure(null, error, 'Unable to prepare stem export.');
  }
}

async function handleInterpretPrompt(
  prompt: string,
  project: MusicProject | null
): Promise<IpcResult<AIResponse | null>> {
  const targetProject = project ?? currentProject;

  if (!targetProject) {
    return cancelled(null, 'Create or open a project before using AI composition.');
  }

  try {
    const response = await interpretPrompt(prompt, targetProject);
    const providerLabel = response.provider === 'gemini'
      ? `Gemini (${response.model ?? 'model unknown'})`
      : response.provider === 'anthropic'
        ? `Anthropic (${response.model ?? 'model unknown'})`
        : `Fallback (${response.model ?? 'rule-based'})`;
    return ok(response, `Interpreted with ${providerLabel}.`);
  } catch (error) {
    return failure(
      null,
      error,
      error instanceof Error ? error.message : 'Unable to interpret that prompt right now.'
    );
  }
}

async function handleListRecent(): Promise<IpcResult<ProjectMeta[]>> {
  try {
    const recent = await loadRecentProjects();
    return ok(recent, `Found ${recent.length} recent projects.`);
  } catch (error) {
    return failure([], error, 'Unable to load recent projects.');
  }
}

async function handleAudioImport(browserWindow: BrowserWindow): Promise<IpcResult<AudioImportResult | null>> {
  try {
    const result = await dialog.showOpenDialog(browserWindow, {
      title: 'Import Audio File',
      filters: [
        {
          name: 'Audio Files',
          extensions: ['mp3', 'wav', 'flac', 'm4a']
        }
      ],
      properties: ['openFile']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return cancelled(null, 'Import audio was cancelled.');
    }

    const [sourcePath] = result.filePaths;

    if (!sourcePath) {
      return cancelled(null, 'No file selected.');
    }

    let targetDir: string;
    if (currentProject?.filePath) {
      targetDir = join(dirname(currentProject.filePath), 'assets', 'audio');
    } else {
      targetDir = join(app.getPath('documents'), 'Melodex', 'assets', 'audio');
    }

    await mkdir(targetDir, { recursive: true });

    const originalFileName = basename(sourcePath);
    let targetPath = join(targetDir, originalFileName);
    let counter = 1;

    while (existsSync(targetPath)) {
      const ext = originalFileName.includes('.') ? originalFileName.slice(originalFileName.lastIndexOf('.')) : '';
      const nameWithoutExt = ext ? originalFileName.slice(0, originalFileName.lastIndexOf('.')) : originalFileName;
      targetPath = join(targetDir, `${nameWithoutExt}_${counter}${ext}`);
      counter++;
    }

    await copyFile(sourcePath, targetPath);

    const metadata = await mm.parseFile(targetPath);
    const audioData = metadata.format;

    const relativePath = targetPath.includes('Melodex')
      ? targetPath.slice(targetPath.indexOf('Melodex') + 'Melodex'.length + 1)
      : targetPath;

    const importResult: AudioImportResult = {
      filePath: relativePath,
      duration: audioData.duration ?? 0,
      sampleRate: audioData.sampleRate ?? 44100
    };

    return ok(importResult, `Imported ${originalFileName} (${Math.round(importResult.duration)}s).`);
  } catch (error) {
    return failure(null, error, 'Unable to import audio file.');
  }
}

export function registerIpcHandlers(browserWindow: BrowserWindow): void {
  ipcMain.removeHandler(IPC_CHANNELS.appGetInfo);
  ipcMain.removeHandler(IPC_CHANNELS.projectNew);
  ipcMain.removeHandler(IPC_CHANNELS.projectOpen);
  ipcMain.removeHandler(IPC_CHANNELS.projectSave);
  ipcMain.removeHandler(IPC_CHANNELS.projectExport);
  ipcMain.removeHandler(IPC_CHANNELS.projectListRecent);
  ipcMain.removeHandler(IPC_CHANNELS.projectOpenPath);
  ipcMain.removeHandler(IPC_CHANNELS.aiInterpretPrompt);
  ipcMain.removeHandler(IPC_CHANNELS.audioImportFile);
  ipcMain.removeHandler(IPC_CHANNELS.audioStartRemixAnalysis);
  ipcMain.removeHandler(IPC_CHANNELS.audioResolvePath);
  ipcMain.removeHandler(IPC_CHANNELS.audioReadFile);

  ipcMain.handle(IPC_CHANNELS.appGetInfo, async () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform
  }));

  ipcMain.handle(IPC_CHANNELS.projectNew, async () => handleNewProject());
  ipcMain.handle(IPC_CHANNELS.projectOpen, async () => handleOpenProject(browserWindow));
  ipcMain.handle(IPC_CHANNELS.projectSave, async (_event, project: MusicProject | null) =>
    handleSaveProject(browserWindow, project)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectExport,
    async (_event, project: MusicProject | null, options?: Partial<ExportProjectOptions>) =>
      handleExportStems(browserWindow, project, options)
  );
  ipcMain.handle(IPC_CHANNELS.projectListRecent, async () => handleListRecent());
  ipcMain.handle(IPC_CHANNELS.projectOpenPath, async (_event, filePath: string) =>
    handleOpenProjectPath(filePath)
  );
  ipcMain.handle(IPC_CHANNELS.aiInterpretPrompt, async (_event, prompt: string, project: MusicProject | null) =>
    handleInterpretPrompt(prompt, project)
  );
  ipcMain.handle(IPC_CHANNELS.audioImportFile, async () => handleAudioImport(browserWindow));
  ipcMain.handle(IPC_CHANNELS.audioStartRemixAnalysis, async (_event, result: AudioImportResult) => {
    console.log(`[${Date.now()}] [IPC] startRemixAnalysis called with:`, result.filePath);
    try {
      const project = await runRemixPipeline(result, browserWindow);
      console.log(`[${Date.now()}] [IPC] runRemixPipeline returned project with tracks:`, { tracks: project?.tracks?.length ?? 0, id: project?.id });
      if (project) {
        browserWindow.webContents.send(IPC_CHANNELS.audioRemixComplete, project);
      }
      return project;
    } catch (error) {
      console.error(`[${Date.now()}] [IPC] runRemixPipeline error:`, error);
      return null;
    }
  });

  ipcMain.handle(IPC_CHANNELS.audioResolvePath, async (_event, relativePath: string) => {
    const documentsPath = app.getPath('documents');
    const fullPath = join(documentsPath, 'Melodex', relativePath);
    return fullPath;
  });

  ipcMain.handle(IPC_CHANNELS.audioReadFile, async (_event, pathInput: string) => {
    try {
      const { readFile, access } = await import('node:fs/promises');
      const documentsPath = app.getPath('documents');
      const cwdPath = process.cwd();
      
      let fullPath: string | null = null;
      
      if (pathInput.startsWith('file://')) {
        let strippedPath = pathInput.replace('file://', '');
        if (process.platform === 'win32' && strippedPath.startsWith('/')) {
          strippedPath = strippedPath.substring(1);
        }
        const decodedPath = decodeURIComponent(strippedPath);
        
        console.log('[IPC] audioReadFile: checking file:// path:', {
          original: pathInput,
          stripped: strippedPath,
          decoded: decodedPath
        });
        
        const pathExists = existsSync(decodedPath);
        console.log('[IPC] audioReadFile: file exists:', pathExists);
        
        if (pathExists) {
          fullPath = decodedPath;
          console.log('[IPC] audioReadFile: found file:// path:', decodedPath);
        } else {
          console.log('[IPC] audioReadFile: file:// path not found:', decodedPath);
        }
      }
      
      if (!fullPath) {
        const cleanPath = pathInput.startsWith('file://') 
          ? decodeURIComponent(pathInput.replace('file://', ''))
          : pathInput;
        
        const pathsToTry = [
          cleanPath,
          join(cwdPath, cleanPath),
          join(documentsPath, 'Melodex', cleanPath)
        ];
        
        console.log('[IPC] audioReadFile: trying fallback paths:', pathsToTry);
        
        for (const path of pathsToTry) {
          if (existsSync(path)) {
            fullPath = path;
            console.log('[IPC] audioReadFile: found at:', path);
            break;
          }
        }
      }
      
      if (!fullPath) {
        console.error('[IPC] audioReadFile: file not found after checking all paths:', { pathInput });
        return null;
      }
      
      console.log('[IPC] audioReadFile:', { pathInput, fullPath });
      const buffer = await readFile(fullPath);
      console.log('[IPC] audioReadFile success:', { bytes: buffer.byteLength });
      return buffer;
    } catch (error) {
      console.error('[IPC] audioReadFile error:', error);
      return null;
    }
  });
}
