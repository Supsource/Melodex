import { app, dialog, ipcMain, type BrowserWindow } from 'electron';
import { basename, dirname, join, parse } from 'node:path';
import { randomUUID } from 'node:crypto';

import { IPC_CHANNELS, type IpcResult, type ProjectSummary } from '../common/types';
import {
  createEmptyProjectSummary,
  createProjectSummaryFromPath
} from '../services/projectService';

let currentProject: ProjectSummary | null = null;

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

async function handleNewProject(): Promise<IpcResult<ProjectSummary | null>> {
  currentProject = createEmptyProjectSummary({
    id: randomUUID(),
    name: 'Untitled Project'
  });

  return ok(currentProject, 'Started a new project.');
}

async function handleOpenProject(browserWindow: BrowserWindow): Promise<IpcResult<ProjectSummary | null>> {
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
      return cancelled(null, 'Open project was cancelled.');
    }

    const [selectedPath] = result.filePaths;

    if (!selectedPath) {
      return cancelled(null, 'Open project was cancelled.');
    }

    currentProject = createProjectSummaryFromPath(selectedPath);

    return ok(currentProject, `Opened ${currentProject.name}.`);
  } catch (error) {
    return failure(null, error, 'Unable to open the selected project.');
  }
}

async function handleSaveProject(browserWindow: BrowserWindow): Promise<IpcResult<ProjectSummary | null>> {
  try {
    const defaultName = currentProject?.filePath
      ? basename(currentProject.filePath)
      : `${currentProject?.name ?? 'untitled-project'}.musicproj`;
    const defaultDirectory = currentProject?.filePath
      ? dirname(currentProject.filePath)
      : app.getPath('documents');

    const result = await dialog.showSaveDialog(browserWindow, {
      title: 'Save Project',
      defaultPath: join(defaultDirectory, defaultName),
      filters: [
        {
          name: 'AI Music OS Project',
          extensions: ['musicproj']
        }
      ]
    });

    if (result.canceled || !result.filePath) {
      return cancelled(currentProject, 'Save project was cancelled.');
    }

    const nextProject =
      currentProject === null
        ? createProjectSummaryFromPath(result.filePath)
        : {
            ...currentProject,
            filePath: result.filePath,
            updatedAt: new Date().toISOString(),
            name: parse(result.filePath).name
          };

    currentProject = nextProject;

    return ok(currentProject, `Saved ${currentProject.name}.`);
  } catch (error) {
    return failure(currentProject, error, 'Unable to save the current project.');
  }
}

async function handleExportStems(browserWindow: BrowserWindow): Promise<IpcResult<null>> {
  try {
    const result = await dialog.showOpenDialog(browserWindow, {
      title: 'Export Stems',
      defaultPath: app.getPath('music'),
      properties: ['openDirectory', 'createDirectory']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return cancelled(null, 'Export stems was cancelled.');
    }

    const [selectedPath] = result.filePaths;

    if (!selectedPath) {
      return cancelled(null, 'Export stems was cancelled.');
    }

    return ok(null, `Stem export placeholder is armed for ${selectedPath}.`);
  } catch (error) {
    return failure(null, error, 'Unable to prepare stem export.');
  }
}

export function registerIpcHandlers(browserWindow: BrowserWindow): void {
  ipcMain.removeHandler(IPC_CHANNELS.appGetInfo);
  ipcMain.removeHandler(IPC_CHANNELS.projectNew);
  ipcMain.removeHandler(IPC_CHANNELS.projectOpen);
  ipcMain.removeHandler(IPC_CHANNELS.projectSave);
  ipcMain.removeHandler(IPC_CHANNELS.projectExportStems);

  ipcMain.handle(IPC_CHANNELS.appGetInfo, async () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform
  }));

  ipcMain.handle(IPC_CHANNELS.projectNew, async () => handleNewProject());
  ipcMain.handle(IPC_CHANNELS.projectOpen, async () => handleOpenProject(browserWindow));
  ipcMain.handle(IPC_CHANNELS.projectSave, async () => handleSaveProject(browserWindow));
  ipcMain.handle(IPC_CHANNELS.projectExportStems, async () => handleExportStems(browserWindow));
}
