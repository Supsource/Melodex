import { describe, expect, it } from 'vitest';
import { executeDawTool, ToolFailure, type DawToolContext } from '../src/renderer/services/dawToolExecutor';
import { createProject } from '../src/services/aiPlan';
import { placeTrackNotes } from '../src/services/midiAnalysis';
import { computeVerifiedDiff } from '../src/services/verifiedDiff';
import type { MusicProject } from '../src/common/types';

function harness(initial: MusicProject) {
  let project = initial;
  const ctx = {
    getProject: () => project,
    getTurnBaseline: () => initial,
    getStatusLine: () => '',
    updateProject: async (fn: (p: MusicProject) => MusicProject) => {
      project = fn(project);
      return true;
    },
    addTrack: async () => {},
    getSelectedClipIds: () => new Set<string>()
  } as unknown as DawToolContext;
  return { ctx, get: () => project };
}

async function beat() {
  const h = harness(createProject({ name: 't' }));
  await executeDawTool('build_project_skeleton', { intent: 'x', bpm: 90, style: 'hiphop' }, h.ctx);
  return harness(h.get());
}

describe('transform_midi: enforced preservation', () => {
  it('changes pitches while rhythm is verified identical', async () => {
    const h = await beat();
    const before = h.get();
    const bass = before.tracks.find((t) => t.type === 'bass')!;
    const out = await executeDawTool(
      'transform_midi',
      { trackId: bass.id, startBar: 5, endBar: 12, operations: [{ op: 'set_pitches', pitches: [33, 33, 36, 40] }], preserve: ['rhythm', 'note_count', 'outside_target'] },
      h.ctx
    );
    expect(out).toMatch(/constraints: rhythm preserved/);
    const d = computeVerifiedDiff(before, h.get()).tracks.find((t) => t.trackId === bass.id)!;
    expect(d.rhythmPreserved).toBe(true);
    expect(d.changedBarRanges[0]![0]).toBeGreaterThanOrEqual(5);
    expect(placeTrackNotes(h.get(), h.get().tracks.find((t) => t.id === bass.id)!, { startBar: 5, endBar: 5 }).every((n) => [33, 36, 40].includes(n.pitch))).toBe(true);
  });

  it('fails and applies nothing when the preserved property would change', async () => {
    const h = await beat();
    const before = h.get();
    const bass = before.tracks.find((t) => t.type === 'bass')!;
    await expect(
      executeDawTool('transform_midi', { trackId: bass.id, startBar: 5, endBar: 8, operations: [{ op: 'nudge', ticks: 0 }, { op: 'remove' }], preserve: ['note_count'] }, h.ctx)
    ).rejects.toBeInstanceOf(ToolFailure);
    expect(h.get()).toBe(before);
  });

  it('fails a no-op instead of reporting success', async () => {
    const h = await beat();
    const bass = h.get().tracks.find((t) => t.type === 'bass')!;
    await expect(executeDawTool('transform_midi', { trackId: bass.id, operations: [{ op: 'transpose', semitones: 0 }] }, h.ctx)).rejects.toThrow(/no difference/);
  });

  it('revert_working_changes restores the turn baseline', async () => {
    const h = await beat();
    const base = h.get();
    const bass = base.tracks.find((t) => t.type === 'bass')!;
    await executeDawTool('transform_midi', { trackId: bass.id, operations: [{ op: 'transpose', semitones: 7 }] }, h.ctx);
    expect(h.get()).not.toBe(base);
    // the harness baseline is the pre-transform project
    const h2 = harness(base);
    await executeDawTool('transform_midi', { trackId: bass.id, operations: [{ op: 'transpose', semitones: 7 }] }, h2.ctx);
    await executeDawTool('revert_working_changes', {}, h2.ctx);
    expect(h2.get()).toBe(base);
  });

  it('returns compact measured facts, not note dumps', async () => {
    const h = await beat();
    const bass = h.get().tracks.find((t) => t.type === 'bass')!;
    const out = await executeDawTool(
      'transform_midi',
      { trackId: bass.id, startBar: 5, endBar: 8, operations: [{ op: 'transpose', semitones: 12 }], preserve: ['rhythm'] },
      h.ctx
    );
    expect(out).toMatch(/notes: \d+ → \d+/);
    expect(out).toMatch(/pitch range: \d+(–\d+)? → \d+(–\d+)?/);
    expect(out).toMatch(/constraints: rhythm preserved; pitch changed/);
    expect(out).not.toMatch(/Bar \d+:/);
    expect(out.length).toBeLessThan(700);
  });

  it('quantize changes rhythm while preserving pitch; set_durations changes length only', async () => {
    const h = await beat();
    const bass = h.get().tracks.find((t) => t.type === 'bass')!;
    const q = await executeDawTool(
      'transform_midi',
      { trackId: bass.id, startBar: 5, endBar: 12, operations: [{ op: 'quantize', gridTicks: 960, strength: 1 }], preserve: ['pitch', 'note_count'] },
      h.ctx
    ).catch((e) => String(e.message));
    // Either it changed rhythm with pitches identical, or every note already sat on the grid (honest refusal).
    expect(q).toMatch(/constraints: rhythm changed; pitch preserved|Nothing applied/);
    const d = await executeDawTool(
      'transform_midi',
      { trackId: bass.id, startBar: 5, endBar: 12, operations: [{ op: 'set_durations', beats: [0.25] }], preserve: ['pitch', 'note_count'] },
      h.ctx
    ).catch((e) => String(e.message));
    expect(d).toMatch(/duration \(beats\): .* → 0\.25|Nothing applied/);
  });

  it('clipIds limits the selection to the given clips', async () => {
    const h = await beat();
    const bass = h.get().tracks.find((t) => t.type === 'bass')!;
    const clip = (bass.midiData?.clips ?? bass.clips)!.find((c) => (c.notes?.length ?? 0) > 0)!;
    const out = await executeDawTool(
      'transform_midi',
      { trackId: bass.id, clipIds: [clip.id], operations: [{ op: 'transpose', semitones: 12 }], preserve: ['rhythm'] },
      h.ctx
    );
    expect(out).toMatch(new RegExp(`Transformed ${clip.notes.length} note\\(s\\)`));
    await expect(
      executeDawTool('transform_midi', { trackId: bass.id, clipIds: ['nope'], operations: [{ op: 'transpose', semitones: 1 }] }, h.ctx)
    ).rejects.toBeInstanceOf(ToolFailure);
  });
});
