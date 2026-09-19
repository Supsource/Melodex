/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  PROJECT_VERSION,
  type IpcResult,
  type MusicProject,
  type ProjectSaveReceipt,
  type Track
} from '../src/common/types';

const bridge = vi.hoisted(() => ({
  saveProject: vi.fn()
}));

vi.mock('@/services/audioEngine', () => ({
  audioEngine: {
    clear: vi.fn(),
    dispose: vi.fn(),
    init: vi.fn(async () => undefined),
    loadProject: vi.fn(async () => undefined),
    syncTrackMixerFromProject: vi.fn(),
    subscribe: vi.fn(() => () => undefined)
  }
}));

vi.mock('@/lib/ipc', () => ({
  hasElectronBridge: () => false,
  getDesktopApi: () => ({
    project: {
      saveProject: bridge.saveProject,
      autoSave: vi.fn()
    },
    audio: {
      readAudioFile: vi.fn(async () => null)
    }
  })
}));

import { useAppStore } from '../src/renderer/hooks/useAppStore';
import { projectHistory } from '../src/services/projectHistory';

function track(id: string, volume = -6): Track {
  return {
    id,
    name: id,
    type: 'piano',
    color: '#ffffff',
    volume,
    pan: 0,
    muted: false,
    solo: false,
    clips: []
  };
}

function project(id: string): MusicProject {
  return {
    version: PROJECT_VERSION,
    id,
    name: id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    bpm: 120,
    key: 'C Major',
    timeSignature: '4/4',
    arrangement: [],
    tracks: [track('track-1'), track('track-2')],
    metadata: {}
  };
}

describe('revisioned project store', () => {
  beforeEach(async () => {
    bridge.saveProject.mockReset();
    projectHistory.reset();
    useAppStore.getState().commitImmediateProject(null);
  });

  it('rejects completion after A -> B -> A adoption', async () => {
    useAppStore.getState().commitImmediateProject(project('project-a'));
    const operation = useAppStore.getState().captureProjectOperation('ai');
    expect(operation).not.toBeNull();

    useAppStore.getState().commitImmediateProject(project('project-b'));
    useAppStore.getState().commitImmediateProject(project('project-a'));
    const currentRevision = useAppStore.getState().projectRevision;

    const staleCandidate = {
      ...operation!.snapshot.project,
      bpm: 99
    };
    expect(await useAppStore.getState().commitPreparedProject(staleCandidate, operation!.token)).toBeNull();
    expect(useAppStore.getState().currentProject?.bpm).toBe(120);
    expect(useAppStore.getState().projectRevision).toEqual(currentRevision);
  });

  it('preserves two independent synchronous mutations', async () => {
    useAppStore.getState().commitImmediateProject(project('project-mutations'));
    const initialRevision = useAppStore.getState().projectRevision!.revision;

    await Promise.all([
      useAppStore.getState().updateProject((current) => ({
        ...current,
        tracks: current.tracks.map((item) => (
          item.id === 'track-1' ? { ...item, volume: -3 } : item
        ))
      })),
      useAppStore.getState().updateProject((current) => ({
        ...current,
        tracks: current.tracks.map((item) => (
          item.id === 'track-2' ? { ...item, pan: 0.5 } : item
        ))
      }))
    ]);

    const state = useAppStore.getState();
    expect(state.projectRevision?.revision).toBe(initialRevision + 2);
    expect(state.currentProject?.tracks.find((item) => item.id === 'track-1')?.volume).toBe(-3);
    expect(state.currentProject?.tracks.find((item) => item.id === 'track-2')?.pan).toBe(0.5);
  });

  it('does not advance for a no-op and rejects identity changes', async () => {
    useAppStore.getState().commitImmediateProject(project('project-identity'));
    const revision = useAppStore.getState().projectRevision;

    expect(await useAppStore.getState().updateProject((current) => current)).toBe(false);
    expect(useAppStore.getState().projectRevision).toEqual(revision);
    await expect(useAppStore.getState().updateProject((current) => ({
      ...current,
      id: 'different-project'
    }))).rejects.toThrow('Project identity cannot change through updateProject()');
    expect(useAppStore.getState().projectRevision).toEqual(revision);
  });

  it('does not adopt an old save snapshot or clear dirty state after a newer edit', async () => {
    const original = { ...project('project-save'), filePath: '/tmp/project-save.musicproj' };
    await useAppStore.getState().adoptPersistedProject(original, 'open');
    const savingRevision = useAppStore.getState().projectRevision!;

    let finishSave!: (result: IpcResult<ProjectSaveReceipt | null>) => void;
    bridge.saveProject.mockReturnValue(new Promise<IpcResult<ProjectSaveReceipt | null>>((resolve) => {
      finishSave = resolve;
    }));

    const saving = useAppStore.getState().saveCurrentProject({ silent: true });
    await useAppStore.getState().updateProject((current) => ({ ...current, bpm: 132 }));
    const editedRevision = useAppStore.getState().projectRevision!;

    finishSave({
      success: true,
      data: {
        savedProject: original,
        revision: savingRevision,
        operationId: bridge.saveProject.mock.calls[0]![0].operation.operationId
      },
      message: 'Saved.'
    });
    expect(await saving).toBe(true);

    const state = useAppStore.getState();
    expect(state.currentProject?.bpm).toBe(132);
    expect(state.projectRevision).toEqual(editedRevision);
    expect(state.persistedRevision).toEqual(savingRevision);
    expect(state.isDirty).toBe(true);
  });
});
