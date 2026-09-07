import { app } from 'electron';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';

import type { ProjectMeta } from '../common/types';

export class RecentProjectOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecentProjectOpenError';
  }
}

export function resolveRecentProjectPath(entry: ProjectMeta): string {
  const filePath = entry.filePath?.trim();
  if (!filePath) {
    throw new RecentProjectOpenError('Project file not found.');
  }
  if (!existsSync(filePath)) {
    throw new RecentProjectOpenError('Project file not found.');
  }
  return filePath;
}

const RECENT_PROJECTS_FILE = 'recent-projects.json';
const MAX_RECENT_PROJECTS = 10;
const THUMBNAILS_SUBDIR = 'thumbnails';

interface RecentProjectsData {
  projects: ProjectMeta[];
}

function getRecentProjectsPath(): string {
  const userDataPath = app.getPath('userData');
  return join(userDataPath, RECENT_PROJECTS_FILE);
}

async function ensureDir(path: string): Promise<void> {
  const dir = dirname(path);
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
}

export async function loadRecentProjects(): Promise<ProjectMeta[]> {
  try {
    const filePath = getRecentProjectsPath();
    if (!existsSync(filePath)) {
      return [];
    }
    const data = await readFile(filePath, 'utf-8');
    const parsed = JSON.parse(data) as RecentProjectsData;
    return parsed.projects ?? [];
  } catch {
    return [];
  }
}

export async function saveRecentProjects(projects: ProjectMeta[]): Promise<void> {
  try {
    const filePath = getRecentProjectsPath();
    await ensureDir(dirname(filePath));
    const data: RecentProjectsData = {
      projects: projects.slice(0, MAX_RECENT_PROJECTS)
    };
    await writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
  } catch {
    // Silently fail - recent projects are not critical
  }
}

export async function addRecentProject(project: ProjectMeta): Promise<ProjectMeta[]> {
  const recent = await loadRecentProjects();
  const filtered = recent.filter((p) => {
    if (p.id === project.id) {
      return false;
    }
    if (project.filePath && p.filePath === project.filePath) {
      return false;
    }
    return true;
  });
  const updated = [project, ...filtered].slice(0, MAX_RECENT_PROJECTS);
  await saveRecentProjects(updated);
  return updated;
}

export async function removeRecentProject(projectId: string): Promise<ProjectMeta[]> {
  const recent = await loadRecentProjects();
  const updated = recent.filter((p) => p.id !== projectId);
  await saveRecentProjects(updated);
  return updated;
}

export async function saveThumbnailBuffer(projectId: string, buffer: Buffer): Promise<string> {
  const dir = join(app.getPath('userData'), THUMBNAILS_SUBDIR);
  await mkdir(dir, { recursive: true });
  const filename = `${projectId}_thumb.png`;
  const fullPath = join(dir, filename);
  await writeFile(fullPath, buffer);
  return fullPath;
}

export async function attachThumbnailToRecent(projectId: string, thumbnailPath: string): Promise<ProjectMeta[]> {
  const recent = await loadRecentProjects();
  const ix = recent.findIndex((p) => p.id === projectId);
  if (ix === -1) {
    return recent;
  }
  const updated = [...recent];
  updated[ix] = { ...updated[ix]!, thumbnailPath };
  await saveRecentProjects(updated);
  return updated;
}
