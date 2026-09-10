import { describe, expect, it } from 'vitest';

import {
  detachPatternRef,
  duplicatePattern,
  resolveClipNotes,
  upsertPattern
} from '../src/common/patterns';
import type { Clip, MusicProject, Pattern } from '../src/common/types';

function makeProject(overrides: Partial<MusicProject> = {}): MusicProject {
  return {
    version: '1.0.0',
    id: 'proj-1',
    name: 'Test',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    bpm: 140,
    key: 'A Minor',
    timeSignature: '4/4',
    arrangement: [],
    tracks: [],
    metadata: {},
    ...overrides
  } as MusicProject;
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'track-1',
    section: 'verse',
    startBar: 1,
    lengthBars: 1,
    pattern: 'drums',
    notes: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  } as Clip;
}

describe('pattern bank', () => {
  it('resolves notes from patternRef when present', () => {
    const pattern: Pattern = {
      id: 'pat-1',
      name: 'Hats',
      trackType: 'drums',
      lengthBars: 1,
      notes: [
        {
          id: 'n1',
          pitch: 42,
          startTick: 0,
          durationTicks: 120,
          velocity: 100,
          channel: 9
        }
      ]
    };
    const project = makeProject({ patterns: [pattern] });
    const clip = makeClip({ patternRef: 'pat-1', notes: [] });
    expect(resolveClipNotes(clip, project)).toHaveLength(1);
    expect(resolveClipNotes(clip, project)[0]?.pitch).toBe(42);
  });

  it('falls back to inline notes when patternRef is missing', () => {
    const clip = makeClip({
      notes: [
        {
          id: 'n2',
          pitch: 36,
          startTick: 0,
          durationTicks: 120,
          velocity: 110,
          channel: 9
        }
      ]
    });
    expect(resolveClipNotes(clip, makeProject()).map((n) => n.pitch)).toEqual([36]);
  });

  it('upserts and duplicates patterns', () => {
    let project = makeProject();
    const pattern: Pattern = {
      id: 'pat-1',
      name: 'Kick',
      trackType: 'drums',
      lengthBars: 1,
      notes: []
    };
    project = upsertPattern(project, pattern);
    expect(project.patterns).toHaveLength(1);
    project = duplicatePattern(project, 'pat-1');
    expect(project.patterns).toHaveLength(2);
    expect(project.patterns?.[1]?.name).toContain('Copy');
  });

  it('detaches patternRef into inline notes (Make Unique)', () => {
    const pattern: Pattern = {
      id: 'pat-1',
      name: 'Hats',
      trackType: 'drums',
      lengthBars: 1,
      notes: [
        {
          id: 'n1',
          pitch: 42,
          startTick: 0,
          durationTicks: 120,
          velocity: 90,
          channel: 9
        }
      ]
    };
    const clip = makeClip({ id: 'clip-1', patternRef: 'pat-1', notes: [] });
    const project = makeProject({
      patterns: [pattern],
      tracks: [
        {
          id: 'track-1',
          name: 'Drums',
          type: 'drums',
          clips: [clip],
          color: '#ff7a59',
          volume: -3,
          pan: 0,
          muted: false,
          solo: false,
          midiData: { clips: [clip] }
        } as any
      ]
    });

    const next = detachPatternRef(project, 'track-1', 'clip-1');
    const detached = next.tracks[0]?.midiData?.clips[0];
    expect(detached?.patternRef).toBeUndefined();
    expect(next.tracks[0]?.clips[0]?.patternRef).toBeUndefined();
    expect(detached?.notes).toHaveLength(1);
    expect(detached?.notes[0]?.pitch).toBe(42);
    expect(detached?.notes[0]?.id).not.toBe('n1');
  });

  it('Make Unique without patternRef still clones notes', () => {
    const shared = [
      {
        id: 'n1',
        pitch: 60,
        startTick: 0,
        durationTicks: 120,
        velocity: 90,
        channel: 0
      }
    ];
    const clip = makeClip({ id: 'clip-1', notes: shared });
    const project = makeProject({
      tracks: [
        {
          id: 'track-1',
          name: 'Guitar',
          type: 'guitar',
          clips: [clip],
          color: '#888',
          volume: -3,
          pan: 0,
          muted: false,
          solo: false,
          midiData: { clips: [clip] }
        } as any
      ]
    });

    const next = detachPatternRef(project, 'track-1', 'clip-1');
    const unique = next.tracks[0]?.midiData?.clips[0];
    expect(unique?.patternRef).toBeUndefined();
    expect(unique?.notes).not.toBe(shared);
    expect(unique?.notes[0]?.id).not.toBe('n1');
    expect(unique?.notes[0]?.pitch).toBe(60);
  });
});
