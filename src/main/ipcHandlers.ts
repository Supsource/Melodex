import { app, dialog, ipcMain, type BrowserWindow } from 'electron';
import { basename, dirname, join } from 'node:path';

import { hasPlayableContent } from '../common/playback';
import {
  IPC_CHANNELS,
  type AIResponse,
  type ExportMasterFormat,
  type ExportProjectOptions,
  type ExportProjectResult,
  type IpcResult,
  type MusicProject,
  type ProjectMeta
} from '../common/types';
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
  try {
    currentProject = await createNewProject('Untitled Project');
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

export function registerIpcHandlers(browserWindow: BrowserWindow): void {
  ipcMain.removeHandler(IPC_CHANNELS.appGetInfo);
  ipcMain.removeHandler(IPC_CHANNELS.projectNew);
  ipcMain.removeHandler(IPC_CHANNELS.projectOpen);
  ipcMain.removeHandler(IPC_CHANNELS.projectSave);
  ipcMain.removeHandler(IPC_CHANNELS.projectExport);
  ipcMain.removeHandler(IPC_CHANNELS.projectListRecent);
  ipcMain.removeHandler(IPC_CHANNELS.projectOpenPath);
  ipcMain.removeHandler(IPC_CHANNELS.aiInterpretPrompt);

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
}
