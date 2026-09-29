import { describe, expect, it } from 'vitest';
import { executeDawTool, ToolFailure, type DawToolContext } from '../src/renderer/services/dawToolExecutor';
import { createProject } from '../src/services/aiPlan';
import type { MusicProject } from '../src/common/types';

function ctxFor(initial: MusicProject) {
  let project = initial;
  const ctx = {
    getProject: () => project,
    getStatusLine: () => '',
    updateProject: async (fn: (p: MusicProject) => MusicProject) => {
      project = fn(project);
      return true;
    },
    addTrack: async () => {},
    exportStems: async () => '',
    getSelectedClipIds: () => new Set<string>(),
    getSelectedTrackId: () => null,
    getFocusedSectionId: () => null,
    getPlayheadBar: () => 1,
    getLastAiOperation: () => null,
    undoLastOperation: async () => false
  } as unknown as DawToolContext;
  return { ctx, get: () => project };
}

describe('build_project_skeleton', () => {
  it('builds real tracks with real notes on an empty project', async () => {
    const { ctx, get } = ctxFor(createProject({ name: 't' }));
    const out = await executeDawTool(
      'build_project_skeleton',
      { intent: 'dark R&B beat', bpm: 90, key: 'A', scale: 'minor', style: 'hiphop' },
      ctx
    );
    expect(get().tracks.length).toBeGreaterThan(0);
    expect(get().bpm).toBe(90);
    expect(out).toMatch(/Built skeleton: \d+ tracks/);
  });

  it('refuses on a non-empty project instead of faking success', async () => {
    const { ctx } = ctxFor(createProject({ name: 't' }));
    await executeDawTool('build_project_skeleton', { intent: 'x' }, ctx);
    await expect(executeDawTool('build_project_skeleton', { intent: 'x' }, ctx)).rejects.toBeInstanceOf(ToolFailure);
  });
});
