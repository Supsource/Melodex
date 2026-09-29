import { describe, expect, it } from 'vitest';
import { executeDawTool, ToolFailure, type DawToolContext } from '../src/renderer/services/dawToolExecutor';
import { createProject } from '../src/services/aiPlan';
import { placeTrackNotes } from '../src/services/midiAnalysis';
import { buildProjectSnapshot } from '../src/common/aiCopilotShared';
import { describeProtection, type Protection } from '../src/services/protections';
import type { MusicProject } from '../src/common/types';

function harness(initial: MusicProject) {
  let project = initial;
  let protections: Protection[] = [];
  const ctx = {
    getProject: () => project,
    getTurnBaseline: () => initial,
    getStatusLine: () => '',
    updateProject: async (fn: (p: MusicProject) => MusicProject) => { project = fn(project); return true; },
    addTrack: async () => {},
    getSelectedClipIds: () => new Set<string>(),
    getProtections: () => protections,
    setProtections: (n: Protection[]) => { protections = n; }
  } as unknown as DawToolContext;
  return { ctx, get: () => project, prot: () => protections };
}

async function beat() {
  const h = harness(createProject({ name: 't' }));
  await executeDawTool('build_project_skeleton', { intent: 'x', bpm: 90, style: 'hiphop' }, h.ctx);
  return harness(h.get());
}

describe('protect_scope: mechanical enforcement of agent-chosen constraints', () => {
  it('refuses and rolls back changes to a protected track, allows others', async () => {
    const h = await beat();
    const drums = h.get().tracks.find((t) => t.type === 'drums')!;
    const bass = h.get().tracks.find((t) => t.type === 'bass')!;
    await executeDawTool('protect_scope', { trackId: drums.id, note: 'user said leave the drums' }, h.ctx);
    const before = h.get();
    await expect(
      executeDawTool('transform_midi', { trackId: drums.id, startBar: 5, endBar: 8, operations: [{ op: 'velocity', mode: 'add', value: -20 }] }, h.ctx)
    ).rejects.toBeInstanceOf(ToolFailure);
    expect(h.get()).toBe(before);
    await expect(executeDawTool('removeTrack', { trackId: drums.id }, h.ctx)).rejects.toBeInstanceOf(ToolFailure);
    await expect(executeDawTool('setTrackMix', { trackId: drums.id, volume: -20 }, h.ctx)).rejects.toBeInstanceOf(ToolFailure);
    expect(h.get().tracks.some((t) => t.id === drums.id)).toBe(true);
    // Other tracks still editable.
    await executeDawTool('transform_midi', { trackId: bass.id, startBar: 5, endBar: 8, operations: [{ op: 'transpose', semitones: 12 }] }, h.ctx);
    expect(placeTrackNotes(h.get(), h.get().tracks.find((t) => t.id === bass.id)!, { startBar: 5, endBar: 8 }).length).toBeGreaterThan(0);
  });

  it('protects a bar range across all tracks but allows edits after it', async () => {
    const h = await beat();
    const bass = h.get().tracks.find((t) => t.type === 'bass')!;
    await executeDawTool('protect_scope', { startBar: 1, endBar: 16 }, h.ctx);
    await expect(
      executeDawTool('transform_midi', { trackId: bass.id, startBar: 5, endBar: 8, operations: [{ op: 'transpose', semitones: 12 }] }, h.ctx)
    ).rejects.toThrow(/Refused and rolled back/);
    await executeDawTool('transform_midi', { trackId: bass.id, startBar: 17, endBar: 24, operations: [{ op: 'transpose', semitones: 12 }] }, h.ctx);
  });

  it('is listed in the project snapshot and can be cleared', async () => {
    const h = await beat();
    const drums = h.get().tracks.find((t) => t.type === 'drums')!;
    await executeDawTool('protect_scope', { trackId: drums.id }, h.ctx);
    const snap = buildProjectSnapshot({ ...h.get(), metadata: { ...h.get().metadata, copilotProtections: h.prot().map(describeProtection) as never } });
    expect(snap).toMatch(/PROTECTED SCOPES/);
    expect(snap).toContain(drums.name);
    await executeDawTool('clear_protection', {}, h.ctx);
    expect(h.prot()).toHaveLength(0);
    await executeDawTool('setTrackMix', { trackId: drums.id, volume: -12 }, h.ctx);
  });

  it('needs a target', async () => {
    const h = await beat();
    await expect(executeDawTool('protect_scope', {}, h.ctx)).rejects.toBeInstanceOf(ToolFailure);
  });
});
