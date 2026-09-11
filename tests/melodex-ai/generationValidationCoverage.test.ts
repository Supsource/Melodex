import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, PPQ, type MusicProject, type Track } from '../../src/common/types';
import { validateGeneratedProject } from '../../src/melodex-ai/generation-validation';

const TICKS_PER_BAR = PPQ * 4;

function note(id: string, pitch: number, startTick: number, durationTicks = 240) {
  return { id, pitch, startTick, durationTicks, velocity: 80, channel: 0 };
}

function track(partial: Partial<Track> & Pick<Track, 'id' | 'name' | 'type'>): Track {
  return {
    clips: [],
    color: '#888',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    midiData: { clips: [] },
    ...partial,
  };
}

function projectWithTracks(tracks: Track[], durationBars: number): MusicProject {
  const now = '2026-01-01T00:00:00.000Z';
  return {
    version: PROJECT_VERSION,
    id: 'val-test',
    name: 'Validation fixture',
    createdAt: now,
    updatedAt: now,
    bpm: 85,
    key: 'A minor',
    timeSignature: '4/4',
    arrangement: [
      { id: 'intro', type: 'intro', startBar: 1, length: Math.max(1, Math.floor(durationBars / 4)) },
      { id: 'verse', type: 'verse', startBar: 1, length: durationBars },
    ],
    tracks,
    metadata: {},
    durationBars,
  };
}

function clipNotesThroughBar(trackId: string, lastBar: number, extra?: { empty?: boolean }) {
  const notes = extra?.empty
    ? []
    : [
        note(`${trackId}-a`, 36, 0),
        note(`${trackId}-b`, 48, TICKS_PER_BAR * Math.max(0, lastBar - 1)),
      ];
  return [
    {
      id: `${trackId}-clip`,
      trackId,
      section: 'verse' as const,
      startBar: 1,
      lengthBars: Math.max(lastBar, 1),
      pattern: 'clip',
      notes,
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];
}

function fourRoleTracks(lastBar: number, emptyIds: string[] = []): Track[] {
  const specs: Array<{ id: string; name: string; type: Track['type']; pitch: number }> = [
    { id: 'drums', name: 'Drums', type: 'drums', pitch: 36 },
    { id: 'bass', name: 'Bass', type: 'bass', pitch: 36 },
    { id: 'chords', name: 'Piano', type: 'piano', pitch: 60 },
    { id: 'pads', name: 'Pads', type: 'pads', pitch: 48 },
  ];
  return specs.map((s) => {
    const empty = emptyIds.includes(s.id);
    const clips = clipNotesThroughBar(s.id, lastBar, { empty });
    if (!empty) {
      clips[0]!.notes = [
        note(`${s.id}-a`, s.pitch, 0),
        note(`${s.id}-b`, s.pitch, TICKS_PER_BAR * Math.max(0, lastBar - 1)),
      ];
    }
    return track({
      id: s.id,
      name: s.name,
      type: s.type,
      clips,
      midiData: { clips },
    });
  });
}

describe('generation coverage validation', () => {
  it('marks expected 68 bars with notes only through bar 16 as unhealthy', () => {
    const report = validateGeneratedProject(projectWithTracks(fourRoleTracks(16), 24), {
      expectedBars: 68,
      minTracks: 3,
    });
    expect(report.healthy).toBe(false);
    expect(report.failedChecks).toContain('insufficient_coverage');
    expect(report.metrics.coveredBars).toBeLessThanOrEqual(16);
  });

  it('marks expected 64 bars with notes through the arrangement as healthy', () => {
    const report = validateGeneratedProject(projectWithTracks(fourRoleTracks(64), 64), {
      expectedBars: 64,
      minTracks: 3,
    });
    expect(report.metrics.coveredBars).toBeGreaterThanOrEqual(32);
    expect(report.failedChecks).not.toContain('insufficient_coverage');
    expect(report.failedChecks).not.toContain('empty_tracks');
    expect(report.failedChecks).not.toContain('zero_notes');
    expect(report.healthy).toBe(true);
  });

  it('marks empty tracks as unhealthy', () => {
    const tracks = fourRoleTracks(64);
    tracks[0] = track({
      id: 'drums',
      name: 'Drums',
      type: 'drums',
      clips: [],
      midiData: { clips: [] },
    });
    const report = validateGeneratedProject(projectWithTracks(tracks, 64), {
      expectedBars: 64,
      minTracks: 3,
    });
    expect(report.healthy).toBe(false);
    expect(report.failedChecks).toContain('empty_tracks');
  });

  it('marks tracks with clips but no notes as unhealthy', () => {
    const report = validateGeneratedProject(projectWithTracks(fourRoleTracks(64, ['bass']), 64), {
      expectedBars: 64,
      minTracks: 3,
    });
    expect(report.healthy).toBe(false);
    expect(report.failedChecks).toContain('empty_tracks');
    expect(report.metrics.emptyTrackCount).toBeGreaterThan(0);
  });

  it('marks metadata-only output as unhealthy', () => {
    const report = validateGeneratedProject(
      projectWithTracks(
        [
          track({
            id: 't1',
            name: 'Lead',
            type: 'lead',
            clips: [],
            midiData: { clips: [] },
          }),
        ],
        8,
      ),
      { minTracks: 1 },
    );
    expect(report.healthy).toBe(false);
    expect(report.failedChecks).toContain('zero_notes');
  });
});
