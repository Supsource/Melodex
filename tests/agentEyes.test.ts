import { describe, expect, it } from 'vitest';
import { executeDawTool, ToolFailure, type DawToolContext } from '../src/renderer/services/dawToolExecutor';
import { createProject } from '../src/services/aiPlan';
import { computeVerifiedDiff } from '../src/services/verifiedDiff';
import { placeTrackNotes } from '../src/services/midiAnalysis';
import { getTrackClips } from '../src/common/tracks';
import type { MusicProject } from '../src/common/types';
import { fixtureBeat, harness } from './helpers/midiFixture';

function ctxFor(initial: MusicProject) {
  let project = initial;
  const baseline = initial;
  const ctx = {
    getProject: () => project,
    getStatusLine: () => '',
    getTurnBaseline: () => baseline,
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

async function builtProject() {
  const p = await fixtureBeat(16);
  return p;
}

describe('agent eyes: real MIDI, not summaries', () => {
  it('inspect_midi lists actual pitches with bar and beat positions', async () => {
    const project = await builtProject();
    const bass = project.tracks.find((t) => t.type === 'bass')!;
    const { ctx } = ctxFor(project);
    const text = await executeDawTool('inspect_midi', { trackId: bass.id, startBar: 5, endBar: 6 }, ctx);
    expect(text).toMatch(/Bar 5: /);
    expect(text).toMatch(/[A-G]#?\d@\d/); // e.g. A1@1(2,96)
    const placed = placeTrackNotes(project, bass, { startBar: 5, endBar: 6 });
    expect(text).toContain(`${placed.length} note(s)`);
  });

  it('analysis tools return numbers computed from the notes', async () => {
    const project = await builtProject();
    const bass = project.tracks.find((t) => t.type === 'bass')!;
    const kit = project.tracks.find((t) => t.type === 'drums')!;
    const { ctx } = ctxFor(project);
    expect(await executeDawTool('analyze_pitch_motion', { trackId: bass.id }, ctx)).toMatch(/intervals: repeated/);
    expect(await executeDawTool('analyze_range_velocity', { trackId: bass.id }, ctx)).toMatch(/velocity min/);
    expect(await executeDawTool('analyze_section_energy', {}, ctx)).toMatch(/notes \(/);
    expect(await executeDawTool('compare_tracks', { trackAId: bass.id, trackBId: kit.id }, ctx)).toMatch(/shared \d+/);
  });

  it('refuses to guess an ambiguous track name and lists candidates', async () => {
    const project = await builtProject();
    const { ctx } = ctxFor(project);
    await expect(executeDawTool('inspect_midi', { trackQuery: 'zzz-no-such' }, ctx)).rejects.toBeInstanceOf(ToolFailure);
  });
});

describe('verified diff: derived from the projects, not from model claims', () => {
  it('reports the exact bars and notes that changed and what was preserved', async () => {
    const before = await builtProject();
    const bass = before.tracks.find((t) => t.type === 'bass')!;
    const clip = getTrackClips(bass).find((c) => {
      const ticks = c.lengthBars * 4 * 480;
      return c.notes.length > 2 && c.notes.every((n) => n.startTick + n.durationTicks <= ticks);
    })!;
    const shifted = clip.notes.map((n, i) => (i % 2 === 0 ? { ...n, pitch: n.pitch + 5 } : n));
    const { ctx, get } = ctxFor(before);
    await executeDawTool('replaceClipNotes', { trackId: bass.id, clipId: clip.id, notes: shifted }, ctx);
    const after = get();
    const diff = computeVerifiedDiff(before, after);
    const d = diff.tracks.find((t) => t.trackId === bass.id)!;
    expect(d.status).toBe('changed');
    expect(d.rhythmPreserved).toBe(true);
    expect(d.pitchesPreserved).toBe(false);
    expect(d.notesAdded).toBeGreaterThan(0);
    const clipStart = clip.startBar ?? clip.barStart ?? 1;
    expect(d.changedBarRanges[0]![0]).toBeGreaterThanOrEqual(clipStart);
    expect(diff.lines.join(' ')).toMatch(/rhythm identical/);
    // Only the edited track appears.
    expect(diff.tracks.map((t) => t.trackId)).toEqual([bass.id]);
  });

  it('reports nothing for an unchanged project', async () => {
    const p = await builtProject();
    expect(computeVerifiedDiff(p, p).lines).toEqual([]);
  });

  it('inspect_working_diff compares against the turn baseline', async () => {
    const before = await builtProject();
    const { ctx } = ctxFor(before);
    await executeDawTool('setTempo', { bpm: 100 }, ctx);
    expect(await executeDawTool('inspect_working_diff', {}, ctx)).toMatch(/Tempo 90 → 100 BPM/);
  });
});

describe('write_midi and honest generation', () => {
  it('writes composed notes into a new clip and reads them back', async () => {
    const h = ctxFor(createProject({ name: 'w' }));
    h.ctx.addTrack = async () => {};
    let project = h.get();
    const track = {
      ...(await builtProject()).tracks.find((t) => t.type === 'bass')!,
      id: 'trk-new',
      name: 'Sad Guitar',
      midiData: { clips: [] },
      clips: []
    };
    const empty = ctxFor({ ...project, tracks: [track as never] });
    const out = await executeDawTool(
      'write_midi',
      { trackId: 'trk-new', startBar: 7, lengthBars: 2, notes: [{ bar: 7, beat: 1, pitch: 57, durationBeats: 2 }, { bar: 8, beat: 3, pitch: 60, durationBeats: 1, velocity: 80 }] },
      empty.ctx
    );
    expect(out).toMatch(/notes confirmed in project: 2 \(submitted 2\)/);
    project = empty.get();
    expect(placeTrackNotes(project, project.tracks[0]!, { startBar: 7, endBar: 8 })).toHaveLength(2);
    await expect(
      executeDawTool('write_midi', { trackId: 'trk-new', startBar: 8, lengthBars: 2, notes: [{ bar: 8, beat: 1, pitch: 57, durationBeats: 1 }] }, empty.ctx)
    ).rejects.toBeInstanceOf(ToolFailure);
    await expect(
      executeDawTool('write_midi', { trackId: 'trk-new', startBar: 20, lengthBars: 2, notes: [{ bar: 30, beat: 1, pitch: 57, durationBeats: 1 }] }, empty.ctx)
    ).rejects.toBeInstanceOf(ToolFailure);
  });

  it('generate_midi + place_generated_midi put real provider notes on a fresh track and report real counts', async () => {
    const built = await builtProject();
    const h = harness(built);
    const gen = await executeDawTool('generate_midi', { prompt: 'x', bars: 4, mode: 'create' }, h.ctx);
    const id = /candidate: (gen-\w+)/.exec(gen)![1]!;
    const before = h.get();
    const out = await executeDawTool('place_generated_midi', { candidateId: id, placements: [{ part: 1, startBar: 17, newTrack: { name: 'Sitar', type: 'piano' } }] }, h.ctx);
    expect(out).toMatch(/[1-9]\d* notes confirmed/);
    const after = h.get();
    const t = after.tracks.find((x) => x.name === 'Sitar')!;
    expect(placeTrackNotes(after, t, { startBar: 17, endBar: 20 }).length).toBeGreaterThan(0);
    expect(computeVerifiedDiff(before, after).lines.join(' ')).not.toMatch(/Kit|Bass/);
  });

  it('refuses to overwrite in create mode, and restores the project', async () => {
    const built = await builtProject();
    const h = harness(built);
    const gen = await executeDawTool('generate_midi', { prompt: 'x', bars: 4, mode: 'create' }, h.ctx);
    const id = /candidate: (gen-\w+)/.exec(gen)![1]!;
    const bass = built.tracks.find((t) => t.name === 'Bass')!;
    await expect(executeDawTool('place_generated_midi', { candidateId: id, placements: [{ part: 1, trackId: bass.id, startBar: 1 }] }, h.ctx)).rejects.toBeInstanceOf(ToolFailure);
    expect(h.get()).toBe(built);
  });

  it('returns a plain tool error when Text2MIDI is unavailable and does not touch the project', async () => {
    const { FakeMidiProvider } = await import('./helpers/midiFixture');
    const h = harness(createProject({ name: 't' }), {}, new FakeMidiProvider('sidecar not running'));
    await expect(executeDawTool('generate_midi', { prompt: 'x', bars: 4 }, h.ctx)).rejects.toThrow(/Text2MIDI is unavailable/);
    expect(h.get().tracks.length).toBe(0);
  });
});
