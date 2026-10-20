/**
 * Phase 2/3 acceptance tests for the new Copilot inspect_/analyze_/undo_ tools.
 *
 * These tests build REAL MusicProject fixtures and invoke the executor exactly
 * the way the agent loop invokes it (`executeDawTool(name, input, ctx)`). They
 * exercise the read-only tools end-to-end — no LLM in the loop, no mocked
 * musical analysis — so we can assert the executor produces truthful text that
 * the agent can reason from.
 */
import { describe, expect, it } from 'vitest';

import type { LastAiOperation } from '../src/services/aiOperationRecord';
import type { MidiNoteEvent, MusicProject, Track } from '../src/common/types';
import { PROJECT_VERSION } from '../src/common/types';
import { executeDawTool, type DawToolContext } from '../src/renderer/services/dawToolExecutor';

// ---------------------------------------------------------------------------
// Fixture helpers — same shape as `tests/aiOperationRecord.test.ts`.
// ---------------------------------------------------------------------------

function note(id: string, pitch: number, startTick: number, velocity = 90): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks: 480, velocity, channel: 0 };
}

function track(
  id: string,
  name: string,
  type: Track['type'],
  clips: Array<{
    id: string;
    sectionId: string;
    section: 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro';
    startBar: number;
    length: number;
    notes: MidiNoteEvent[];
  }>,
  role?: string
): Track {
  return {
    id,
    name,
    type,
    color: '#888',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    ...(role ? { role } : {}),
    midiData: {
      clips: clips.map((clip) => ({
        id: clip.id,
        trackId: id,
        sectionId: clip.sectionId,
        section: clip.section,
        startBar: clip.startBar,
        lengthBars: clip.length,
        length: clip.length,
        pattern: `${id}-${clip.section}`,
        notes: clip.notes,
        updatedAt: '2020-01-01T00:00:00.000Z'
      }))
    }
  } as unknown as Track;
}

/**
 * A realistic 32-bar project:
 * - Bass: extremely repetitive (same single note on every downbeat for 8 bars).
 * - Piano: chord tones across verse-1 (harmonically dense).
 * - Drums: varied hits in chorus (rhythmically diverse).
 * Two verse sections (id-first, so section-membership is unambiguous).
 */
function fixtureProject(): MusicProject {
  const bassNotes: MidiNoteEvent[] = [];
  for (let bar = 0; bar < 8; bar += 1) {
    bassNotes.push(note(`b-${bar}`, 36, bar * 1920)); // identical pitch, one hit per bar
  }
  const pianoNotes: MidiNoteEvent[] = [
    note('p-1', 60, 0),
    note('p-2', 64, 480),
    note('p-3', 67, 960),
    note('p-4', 72, 1440),
    note('p-5', 60, 1920),
    note('p-6', 64, 2400),
    note('p-7', 67, 2880),
    note('p-8', 72, 3360)
  ];
  const drumNotes: MidiNoteEvent[] = [
    note('d-1', 36, 0),   // kick on 1
    note('d-2', 42, 240), // hat on 1-and
    note('d-3', 38, 960), // snare on 3
    note('d-4', 42, 1200),
    note('d-5', 36, 1920),
    note('d-6', 38, 2880)
  ];
  return {
    version: PROJECT_VERSION,
    id: 'proj-fixture',
    name: 'InspectionFixture',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 92,
    key: 'C Minor',
    timeSignature: '4/4',
    durationBars: 32,
    arrangement: [
      { id: 'sec-intro', type: 'intro', startBar: 1, length: 4 },
      { id: 'sec-verse-1', type: 'verse', startBar: 5, length: 8 },
      { id: 'sec-chorus', type: 'chorus', startBar: 13, length: 8 },
      { id: 'sec-verse-2', type: 'verse', startBar: 21, length: 8 }
    ],
    tracks: [
      track('tr-bass', 'Bass', 'bass', [
        { id: 'clip-bass-v1', sectionId: 'sec-verse-1', section: 'verse', startBar: 5, length: 8, notes: bassNotes }
      ], 'bass'),
      track('tr-piano', 'Piano', 'piano', [
        { id: 'clip-piano-v1', sectionId: 'sec-verse-1', section: 'verse', startBar: 5, length: 8, notes: pianoNotes }
      ], 'chords'),
      track('tr-drums', 'Drums', 'drums', [
        { id: 'clip-drums-ch', sectionId: 'sec-chorus', section: 'chorus', startBar: 13, length: 8, notes: drumNotes }
      ], 'drums')
    ],
    metadata: {}
  } as unknown as MusicProject;
}

function contextFor(project: MusicProject, overrides: Partial<DawToolContext> = {}): DawToolContext {
  return {
    getProject: () => project,
    updateProject: async () => true,
    addTrack: async () => undefined,
    exportStems: async () => 'stub',
    getSelectedClipIds: () => new Set<string>(),
    getSelectedTrackId: () => null,
    getFocusedSectionId: () => null,
    getPlayheadBar: () => 1,
    getLastAiOperation: () => null,
    undoLastOperation: async () => true,
    ...overrides
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('inspect_project', () => {
  it('prints bpm, key, sections with ids, and tracks with ids and clip counts', async () => {
    const project = fixtureProject();
    const text = await executeDawTool('inspect_project', {}, contextFor(project));
    expect(text).toMatch(/BPM: 92/);
    expect(text).toMatch(/C Minor/);
    expect(text).toMatch(/\[sec-verse-1\] verse/);
    expect(text).toMatch(/\[sec-chorus\] chorus/);
    expect(text).toMatch(/\[tr-bass\] "Bass"/);
    expect(text).toMatch(/\[tr-piano\] "Piano"/);
    expect(text).toMatch(/\[tr-drums\] "Drums"/);
  });

  it('includes the phase-3 focused-section, selected-track, and recent-operation context when present', async () => {
    const project = fixtureProject();
    project.metadata = {
      ...project.metadata,
      copilotFocusedSectionId: 'sec-verse-2',
      copilotSelectedTrackId: 'tr-bass',
      copilotRecentUserMessages: ['make the bass less repetitive'],
      copilotRecentOperation: 'affected tracks: Bass [tr-bass]'
    } as MusicProject['metadata'];
    const text = await executeDawTool('inspect_project', {}, contextFor(project));
    expect(text).toMatch(/Focused section: \[sec-verse-2\]/);
    expect(text).toMatch(/Selected track: \[tr-bass\]/);
    expect(text).toMatch(/RECENT USER MESSAGES/);
    expect(text).toMatch(/RECENT AI OPERATION/);
  });
});

describe('inspect_track', () => {
  it('resolves by trackId and returns real clip and note counts', async () => {
    const project = fixtureProject();
    const text = await executeDawTool('inspect_track', { trackId: 'tr-bass' }, contextFor(project));
    expect(text).toMatch(/Track \[tr-bass\] "Bass"/);
    expect(text).toMatch(/1 clip/);
    expect(text).toMatch(/8 notes total/);
    expect(text).toMatch(/Pitch range: MIDI 36–36/);
  });

  it('resolves by natural-language trackQuery', async () => {
    const project = fixtureProject();
    const text = await executeDawTool('inspect_track', { trackQuery: 'the piano' }, contextFor(project));
    expect(text).toMatch(/Track \[tr-piano\] "Piano"/);
    expect(text).toMatch(/8 notes total/);
  });

  it('returns an honest failure when neither id nor query matches', async () => {
    const project = fixtureProject();
    await expect(
      executeDawTool('inspect_track', { trackQuery: 'the accordion' }, contextFor(project))
    ).rejects.toThrow(/No track matches/);
  });
});

describe('inspect_section', () => {
  it('returns only the tracks that actually have notes in that section', async () => {
    const project = fixtureProject();
    const text = await executeDawTool('inspect_section', { sectionId: 'sec-verse-1' }, contextFor(project));
    expect(text).toMatch(/verse \(bars 5–12\)/);
    expect(text).toMatch(/\[tr-bass\]/);
    expect(text).toMatch(/\[tr-piano\]/);
    expect(text).not.toMatch(/\[tr-drums\]/); // drums are in the chorus only
  });

  it('does not guess between sections: an ambiguous name fails and lists candidates with ids', async () => {
    const project = fixtureProject();
    await expect(
      executeDawTool('inspect_section', { sectionQuery: 'verse' }, contextFor(project))
    ).rejects.toThrow(/several sections; pass sectionId/);
  });
});

describe('inspect_selection', () => {
  it('surfaces selected track, focused section, and playhead from the store callbacks', async () => {
    const project = fixtureProject();
    const ctx = contextFor(project, {
      getSelectedTrackId: () => 'tr-piano',
      getFocusedSectionId: () => 'sec-chorus',
      getPlayheadBar: () => 14.25,
      getSelectedClipIds: () => new Set(['clip-piano-v1'])
    });
    const text = await executeDawTool('inspect_selection', {}, ctx);
    expect(text).toMatch(/Selected track: \[tr-piano\] "Piano"/);
    expect(text).toMatch(/Focused section: \[sec-chorus\]/);
    expect(text).toMatch(/Playhead: bar 14\.25/);
    expect(text).toMatch(/Selected clips: clip-piano-v1/);
  });
});

describe('inspect_recent_change', () => {
  it('returns "no recent" when no LastAiOperation is set', async () => {
    const project = fixtureProject();
    const text = await executeDawTool('inspect_recent_change', {}, contextFor(project));
    expect(text).toMatch(/No recent AI operation/);
  });

  it('returns the formatted recent operation when the store has one', async () => {
    const project = fixtureProject();
    const lastOp: LastAiOperation = {
      id: 'op-1',
      prompt: 'add a bass',
      summary: ['added Bass'],
      affectedTrackIds: ['tr-bass'],
      affectedTrackNames: ['Bass'],
      affectedSectionIds: ['sec-verse-1'],
      affectedSectionTypes: ['verse'],
      affectedClipIds: ['clip-bass-v1'],
      actionTypes: ['add_instrument'],
      createdAt: new Date('2020-01-01T00:00:00Z').toISOString()
    };
    const ctx = contextFor(project, { getLastAiOperation: () => lastOp });
    const text = await executeDawTool('inspect_recent_change', {}, ctx);
    expect(text).toMatch(/Bass/);
    expect(text).toMatch(/tr-bass/);
  });
});

describe('analyze_track_repetition', () => {
  it('flags the extremely-repetitive bass with low bar-loop uniqueness', async () => {
    const project = fixtureProject();
    const text = await executeDawTool('analyze_track_repetition', { trackId: 'tr-bass' }, contextFor(project));
    expect(text).toMatch(/Distinct pitches: 1/);
    // 8 identical (pitch, startTick % ticksPerBar) pairs → 1 distinct pattern → 1/8 = 12.5% ≈ 13%
    expect(text).toMatch(/Bar-loop uniqueness: 1[23]%/);
    // Analyst hint should call out the bar-loop domination.
    expect(text).toMatch(/bar pattern/i);
  });

  it('does not flag the piano as repetitive (varied pitches)', async () => {
    const project = fixtureProject();
    const text = await executeDawTool('analyze_track_repetition', { trackId: 'tr-piano' }, contextFor(project));
    expect(text).toMatch(/Distinct pitches: 4/);
  });
});

describe('analyze_note_density', () => {
  it('reports per-bar note counts using real note startTicks', async () => {
    const project = fixtureProject();
    const text = await executeDawTool('analyze_note_density', { trackId: 'tr-bass' }, contextFor(project));
    // 8 bass hits across 8 consecutive bars → avg 1.0/bar
    expect(text).toMatch(/avg=1\.0/);
    expect(text).toMatch(/8 active bar/);
  });
});

describe('analyze_rhythm', () => {
  it('produces a 16-step hit map from real onsets and picks up beat 1 for the bass', async () => {
    const project = fixtureProject();
    const text = await executeDawTool('analyze_rhythm', { trackId: 'tr-bass' }, contextFor(project));
    expect(text).toMatch(/Onset grid \(16 steps\/bar/);
    // Bass hits only on downbeat (step 1); grid should start with `x` then 15 dots.
    expect(text).toMatch(/x\.{15}/);
  });
});

describe('analyze_harmony', () => {
  it('reports bass root and harmonic centre per bar from real MIDI', async () => {
    const project = fixtureProject();
    const text = await executeDawTool('analyze_harmony', { sectionId: 'sec-verse-1' }, contextFor(project));
    expect(text).toMatch(/Harmonic outline/);
    // Bass is C (MIDI 36 → PC 0)
    expect(text).toMatch(/bass root C/);
    // Piano centre is C (four Cs and four other tones; 60 shows up twice)
    expect(text).toMatch(/harmony centre/);
  });
});

describe('compare_sections', () => {
  it('reports which tracks are unique to each section and shared', async () => {
    const project = fixtureProject();
    const text = await executeDawTool(
      'compare_sections',
      { sectionAId: 'sec-verse-1', sectionBId: 'sec-chorus' },
      contextFor(project)
    );
    expect(text).toMatch(/Comparing verse \(bars 5–12\) vs chorus \(bars 13–20\)/);
    expect(text).toMatch(/Only in verse: Bass, Piano/);
    expect(text).toMatch(/Only in chorus: Drums/);
  });
});

describe('undo_last_agent_op', () => {
  it('invokes the wired undoLastOperation callback and reports success', async () => {
    const project = fixtureProject();
    let called = 0;
    const ctx = contextFor(project, {
      undoLastOperation: async () => {
        called += 1;
        return true;
      }
    });
    const text = await executeDawTool('undo_last_agent_op', {}, ctx);
    expect(called).toBe(1);
    expect(text).toMatch(/Undid/);
  });

  it('reports "nothing to undo" when the callback returns false', async () => {
    const project = fixtureProject();
    const ctx = contextFor(project, { undoLastOperation: async () => false });
    await expect(executeDawTool('undo_last_agent_op', {}, ctx)).rejects.toThrow(/Nothing to undo/);
  });
});
