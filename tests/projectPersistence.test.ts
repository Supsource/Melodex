import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => join(tmpdir(), `melodex-persist-${name}`)
  }
}));

import type { ProjectMeta } from '../src/common/types';
import { resolveRecentProjectPath, RecentProjectOpenError } from '../src/main/recentProjects';
import {
  createAndSaveNewProject,
  createDefaultTrack,
  createNewProject,
  loadProject,
  saveProject
} from '../src/services/projectService';

describe('project persistence', () => {
  it('createAndSaveNewProject writes a .musicproj that loadProject restores', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-new-'));
    try {
      const outPath = join(dir, 'My Song.musicproj');
      const created = await createAndSaveNewProject(outPath, { bpm: 92, key: 'D Minor' });
      expect(existsSync(outPath)).toBe(true);
      expect(created.filePath).toBe(outPath);
      expect(created.name).toBe('My Song');
      expect(created.bpm).toBe(92);
      expect(created.tracks).toHaveLength(0);

      const loaded = await loadProject(outPath);
      expect(loaded.id).toBe(created.id);
      expect(loaded.name).toBe('My Song');
      expect(loaded.bpm).toBe(92);
      expect(loaded.key).toBe('D Minor');
      expect(loaded.filePath).toBe(outPath);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('round-trips tracks after save so recent path open is not empty', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-round-'));
    try {
      const outPath = join(dir, 'Filled.musicproj');
      const created = await createAndSaveNewProject(outPath);
      const track = createDefaultTrack('piano');
      const withTrack = { ...created, tracks: [track] };
      await saveProject(withTrack, outPath, { appendHistorySnapshot: false });
      const loaded = await loadProject(outPath);
      expect(loaded.tracks).toHaveLength(1);
      expect(loaded.tracks[0]?.type).toBe('piano');
      expect(loaded.tracks[0]?.id).toBe(track.id);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects an empty project name', async () => {
    await expect(createAndSaveNewProject('/tmp/.musicproj')).rejects.toThrow(/name cannot be empty/i);
  });

  it('loadProject fails on a missing file instead of returning an empty project', async () => {
    await expect(loadProject(join(tmpdir(), 'missing-melodex.musicproj'))).rejects.toThrow();
  });

  it('atomically replaces an existing project without leaving temporary files', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-atomic-'));
    try {
      const outPath = join(dir, 'Atomic.musicproj');
      const original = await createNewProject('Original');
      await saveProject(original, outPath, { appendHistorySnapshot: false });
      const originalBytes = await readFile(outPath);

      await saveProject(
        { ...original, name: 'Replacement', bpm: 137 },
        outPath,
        { appendHistorySnapshot: false }
      );

      const loaded = await loadProject(outPath);
      expect(loaded.name).toBe('Replacement');
      expect(loaded.bpm).toBe(137);
      expect(await readFile(outPath)).not.toEqual(originalBytes);
      expect((await readdir(dir)).filter((name) => name.endsWith('.tmp'))).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('leaves the previous project untouched when validation fails before replacement', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-atomic-invalid-'));
    try {
      const outPath = join(dir, 'Safe.musicproj');
      const original = await createNewProject('Safe');
      await saveProject(original, outPath, { appendHistorySnapshot: false });
      const originalBytes = await readFile(outPath);

      await expect(saveProject(
        { ...original, tracks: [{ broken: true }] } as unknown as typeof original,
        outPath,
        { appendHistorySnapshot: false }
      )).rejects.toThrow();

      expect(await readFile(outPath)).toEqual(originalBytes);
      expect((await loadProject(outPath)).name).toBe('Safe');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('recent project path resolution', () => {
  it('throws when filePath is missing so projectData cannot hydrate an empty project', () => {
    const entry: ProjectMeta = {
      id: 'p1',
      name: 'Untitled Project',
      bpm: 85,
      key: 'A Minor',
      durationBars: 16,
      lastOpenedAt: new Date().toISOString(),
      projectData: JSON.stringify({ tracks: [] })
    };
    expect(() => resolveRecentProjectPath(entry)).toThrow(RecentProjectOpenError);
    expect(() => resolveRecentProjectPath(entry)).toThrow(/Project file not found/);
  });

  it('throws when the file is missing', () => {
    const entry: ProjectMeta = {
      id: 'p2',
      name: 'Gone',
      bpm: 85,
      key: 'A Minor',
      durationBars: 16,
      lastOpenedAt: new Date().toISOString(),
      filePath: join(tmpdir(), 'does-not-exist-melodex.musicproj')
    };
    expect(() => resolveRecentProjectPath(entry)).toThrow(/Project file not found/);
  });

  it('returns the path when the file exists', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-recent-'));
    try {
      const filePath = join(dir, 'exists.musicproj');
      await writeFile(filePath, 'zip');
      const entry: ProjectMeta = {
        id: 'p3',
        name: 'Exists',
        bpm: 85,
        key: 'A Minor',
        durationBars: 16,
        lastOpenedAt: new Date().toISOString(),
        filePath
      };
      expect(resolveRecentProjectPath(entry)).toBe(filePath);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('createNewProject in-memory', () => {
  it('does not set filePath until persist', async () => {
    const project = await createNewProject('Scratch');
    expect(project.filePath).toBeUndefined();
    expect(project.tracks).toHaveLength(0);
  });
});

describe('close handshake IPC', () => {
  it('registers named close-request and confirm-close channels', async () => {
    const { IPC_CHANNELS } = await import('../src/common/types');
    expect(IPC_CHANNELS.appCloseRequest).toBe('app:close-request');
    expect(IPC_CHANNELS.appConfirmClose).toBe('app:confirm-close');
  });
});
