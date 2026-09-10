import { describe, expect, it } from 'vitest';

import { barsToTicks } from '../src/common/clips';
import { getProjectContentDurationBars, getProjectContentEndBar0, getProjectLength } from '../src/common/project';
import { musicalBarsToSeconds } from '../src/common/timeCoordinates';
import { PROJECT_VERSION, type MusicProject, type Track } from '../src/common/types';

function noteAt(startTick: number, durationTicks: number) {
  return {
    id: `n_${startTick}`,
    pitch: 60,
    startTick,
    durationTicks,
    velocity: 96,
    channel: 0
  };
}

function midiTrack(clips: Track['clips']): Track {
  return {
    id: 't1',
    name: 'Piano',
    type: 'piano',
    clips,
    color: '#fff',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    midiData: { clips }
  };
}

function project(partial: Partial<MusicProject> & Pick<MusicProject, 'arrangement' | 'tracks'>): MusicProject {
  const now = new Date().toISOString();
  return {
    version: PROJECT_VERSION,
    id: 'p',
    name: 'Test',
    createdAt: now,
    updatedAt: now,
    bpm: 85,
    key: 'C Major',
    timeSignature: '4/4',
    metadata: {},
    ...partial
  };
}

describe('getProjectContentEndBar0', () => {
  it('an 8-bar clip starting at bar 1 has content end bar0 = 8', () => {
    const p = project({
      arrangement: [{ id: 's1', type: 'verse', startBar: 1, length: 8 }],
      tracks: [
        midiTrack([
          {
            id: 'c1',
            trackId: 't1',
            startBar: 1,
            lengthBars: 8,
            length: 8,
            section: 'verse',
            pattern: 'x',
            updatedAt: 't',
            notes: [noteAt(0, barsToTicks(1))]
          }
        ])
      ]
    });
    expect(getProjectContentEndBar0(p)).toBe(8);
    expect(getProjectContentDurationBars(p)).toBe(8);
    // 1-based exclusive arrangement end — must stay 9.
    expect(getProjectLength(p)).toBe(9);
  });

  it('notes cannot extend content end past the clip window', () => {
    const p = project({
      arrangement: [{ id: 's1', type: 'verse', startBar: 1, length: 8 }],
      tracks: [
        midiTrack([
          {
            id: 'c1',
            trackId: 't1',
            startBar: 1,
            lengthBars: 8,
            length: 8,
            section: 'verse',
            pattern: 'x',
            updatedAt: 't',
            notes: [noteAt(0, barsToTicks(32))]
          }
        ])
      ]
    });
    // Clip window is authoritative: note tails are ignored for duration.
    expect(getProjectContentEndBar0(p)).toBe(8);
    expect(getProjectLength(p)).toBe(9);
  });

  it('notes ending earlier than the clip do not shorten the project', () => {
    const p = project({
      arrangement: [{ id: 's1', type: 'verse', startBar: 1, length: 8 }],
      tracks: [
        midiTrack([
          {
            id: 'c1',
            trackId: 't1',
            startBar: 1,
            lengthBars: 8,
            length: 8,
            section: 'verse',
            pattern: 'x',
            updatedAt: 't',
            notes: [noteAt(0, barsToTicks(0.25))]
          }
        ])
      ]
    });
    expect(getProjectContentEndBar0(p)).toBe(8);
    expect(getProjectLength(p)).toBe(9);
  });

  it('a section gap remains part of the timeline duration', () => {
    const p = project({
      arrangement: [
        { id: 's1', type: 'verse', startBar: 1, length: 4 },
        { id: 's2', type: 'chorus', startBar: 9, length: 8 }
      ],
      tracks: []
    });
    expect(getProjectContentEndBar0(p)).toBe(16);
    // Packed/fabricated exclusive end — do not "fix" getProjectLength.
    expect(getProjectLength(p)).toBe(15);
  });

  it('a clip extending beyond the arrangement extends the content end', () => {
    const p = project({
      arrangement: [{ id: 's1', type: 'verse', startBar: 1, length: 8 }],
      tracks: [
        midiTrack([
          {
            id: 'c1',
            trackId: 't1',
            startBar: 20,
            lengthBars: 4,
            length: 4,
            section: 'verse',
            pattern: 'x',
            updatedAt: 't',
            notes: []
          }
        ])
      ]
    });
    expect(getProjectContentEndBar0(p)).toBe(23);
    expect(getProjectLength(p)).toBe(9);
  });

  it('empty arrangement uses durationBars as a count (not exclusive-end minus one)', () => {
    const p = project({
      arrangement: [],
      tracks: [],
      durationBars: 16
    });
    expect(getProjectContentEndBar0(p)).toBe(16);
    // Fabricated exclusive end (not 15 = durationBars-1). Leave getProjectLength alone.
    expect(getProjectLength(p)).toBe(21);
  });

  it('does not change getProjectLength', () => {
    const p = project({
      arrangement: [{ id: 's1', type: 'verse', startBar: 1, length: 8 }],
      tracks: []
    });
    expect(getProjectLength(p)).toBe(9);
  });
});

describe('content duration seconds', () => {
  it('8 bars at 85 BPM 4/4', () => {
    expect(musicalBarsToSeconds(8, 85, 4)).toBeCloseTo((8 * 4 * 60) / 85, 5);
  });

  it('16 bars at 85 BPM 4/4', () => {
    expect(musicalBarsToSeconds(16, 85, 4)).toBeCloseTo((16 * 4 * 60) / 85, 5);
  });

  it('8 bars at 85 BPM 3/4', () => {
    expect(musicalBarsToSeconds(8, 85, 3)).toBeCloseTo((8 * 3 * 60) / 85, 5);
  });
});
