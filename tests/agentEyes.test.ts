import { describe, expect, it } from 'vitest';
import { executeDawTool, ToolFailure, type DawToolContext } from '../src/renderer/services/dawToolExecutor';
import { createProject } from '../src/services/aiPlan';
import { computeVerifiedDiff } from '../src/services/verifiedDiff';
import { placeTrackNotes } from '../src/services/midiAnalysis';
import { getTrackClips } from '../src/common/tracks';
import type { MusicProject } from '../src/common/types';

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
  const empty = ctxFor(createProject({ name: 't' }));
  await executeDawTool('build_project_skeleton', { intent: 'test beat', bpm: 90, key: 'A', scale: 'minor', style: 'hiphop' }, empty.ctx);
  return empty.get();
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

  it('generateMIDI populates a freshly created empty track from the engine and reports real counts', async () => {
    const built = await builtProject();
    const fresh = { ...built.tracks.find((t) => t.type === 'piano')!, id: 'fresh', name: 'Sitar', clips: [], midiData: { clips: [] } } as never;
    const h = ctxFor({ ...built, tracks: [...built.tracks, fresh] });
    const before = h.get();
    const out = await executeDawTool('generateMIDI', { trackId: 'fresh', startBar: 5, lengthBars: 8, prompt: 'x' }, h.ctx);
    expect(out).toMatch(/notes confirmed in project: [1-9]\d*/);
    const after = h.get();
    const t = after.tracks.find((x) => x.id === 'fresh')!;
    expect(placeTrackNotes(after, t, { startBar: 5, endBar: 12 }).length).toBeGreaterThan(0);
    // other tracks untouched
    const diff = computeVerifiedDiff(before, after).lines.join(' ');
    expect(diff).not.toMatch(/808|Bass|Kit/);
  });
});
