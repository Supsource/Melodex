import { app, dialog, ipcMain, type BrowserWindow } from 'electron';
import { basename, dirname, join } from 'node:path';

import { IPC_CHANNELS, type AIResponse, type IpcResult, type MusicProject } from '../common/types';
import { interpretPrompt } from '../services/aiInterpreter';
import {
  createNewProject,
  exportStems,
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
          name: 'AI Music OS Project',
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

    return ok(currentProject, `Opened ${currentProject.name}.`);
  } catch (error) {
    return failure(currentProject, error, 'Unable to open the selected project.');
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
        name: 'AI Music OS Project',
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

    await saveProject(projectToSave, targetPath);
    currentProject = await loadProject(targetPath);

    return ok(currentProject, `Saved ${currentProject.name}.`);
  } catch (error) {
    return failure(projectToSave, error, 'Unable to save the current project.');
  }
}

async function handleExportStems(
  browserWindow: BrowserWindow,
  project: MusicProject | null
): Promise<IpcResult<null>> {
  const projectToExport = project ?? currentProject;

  if (!projectToExport) {
    return cancelled(null, 'Create or open a project before exporting stems.');
  }

  try {
    const defaultDirectory = projectToExport.filePath
      ? dirname(projectToExport.filePath)
      : app.getPath('music');
    const result = await dialog.showOpenDialog(browserWindow, {
      title: 'Export Stems',
      defaultPath: defaultDirectory,
      properties: ['openDirectory', 'createDirectory']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return cancelled(null, 'Export stems was cancelled.');
    }

    await exportStems(projectToExport);

    const [selectedPath] = result.filePaths;
    const targetLabel = selectedPath ?? basename(defaultDirectory);

    return ok(null, `Stem export is stubbed for now. Target folder: ${targetLabel}.`);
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
    return ok(response, response.provider === 'anthropic' ? 'Interpreted with Anthropic.' : 'Interpreted locally.');
  } catch (error) {
    return failure(null, error, 'Unable to interpret that prompt right now.');
  }
}

export function registerIpcHandlers(browserWindow: BrowserWindow): void {
  ipcMain.removeHandler(IPC_CHANNELS.appGetInfo);
  ipcMain.removeHandler(IPC_CHANNELS.projectNew);
  ipcMain.removeHandler(IPC_CHANNELS.projectOpen);
  ipcMain.removeHandler(IPC_CHANNELS.projectSave);
  ipcMain.removeHandler(IPC_CHANNELS.projectExportStems);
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
  ipcMain.handle(IPC_CHANNELS.projectExportStems, async (_event, project: MusicProject | null) =>
    handleExportStems(browserWindow, project)
  );
  ipcMain.handle(IPC_CHANNELS.aiInterpretPrompt, async (_event, prompt: string, project: MusicProject | null) =>
    handleInterpretPrompt(prompt, project)
  );
}
