import { describe, expect, it } from 'vitest';

import type { Clip, MusicProject, Track } from '../src/common/types';
import { resizeClipInProject } from '../src/services/projectMutation';

function clip(partial: Partial<Clip> & Pick<Clip, 'id' | 'startBar' | 'lengthBars'>): Clip {
  return {
    trackId: 't1',
    section: 'verse',
    pattern: 'keys',
    notes: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    length: partial.lengthBars,
    ...partial
  };
}

function project(clips: Clip[]): MusicProject {
  const track: Track = {
    id: 't1',
    name: 'Keys',
    type: 'piano',
    color: '#fff',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    clips,
    midiData: { clips }
  };
  return {
    id: 'p1',
    name: 'T',
    bpm: 88,
    key: 'C',
    timeSignature: '4/4',
    tracks: [track],
    metadata: {},
    durationBars: 32
  } as MusicProject;
}

describe('resizeClipInProject', () => {
  it('allows sub-bar right-edge resize', () => {
    const p = project([clip({ id: 'a', startBar: 4, lengthBars: 4 })]);
    const next = resizeClipInProject(p, 't1', 'a', 4, 0.25);
    const resized = next.tracks[0]?.midiData?.clips[0];
    expect(resized?.startBar).toBe(4);
    expect(resized?.lengthBars).toBeCloseTo(0.25, 6);
  });

  it('allows left-edge resize without a 1-bar gap to the next clip', () => {
    const p = project([
      clip({ id: 'a', startBar: 1, lengthBars: 4 }),
      clip({ id: 'b', startBar: 5, lengthBars: 4 })
    ]);
    const next = resizeClipInProject(p, 't1', 'a', 1, 3.5);
    const resized = next.tracks[0]?.midiData?.clips.find((c) => c.id === 'a');
    expect(resized?.startBar).toBe(1);
    expect(resized?.lengthBars).toBeCloseTo(3.5, 6);
  });

  it('does not overlap the following clip', () => {
    const p = project([
      clip({ id: 'a', startBar: 1, lengthBars: 2 }),
      clip({ id: 'b', startBar: 4, lengthBars: 2 })
    ]);
    const next = resizeClipInProject(p, 't1', 'a', 1, 8);
    const resized = next.tracks[0]?.midiData?.clips.find((c) => c.id === 'a');
    expect((resized?.startBar ?? 0) + (resized?.lengthBars ?? 0)).toBeLessThanOrEqual(4 + 1e-9);
  });
});
