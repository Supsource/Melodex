import { describe, expect, it } from 'vitest';

import { detachPatternRef } from '../src/common/patterns';
import { getPrimaryClipsUnmerged, normalizeTrackClips } from '../src/common/project';
import { getTrackClips } from '../src/common/tracks';
import { PROJECT_VERSION, type Clip, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import { deleteClipsInProject } from '../src/services/projectMutation';

function note(id: string, pitch = 60): MidiNoteEvent {
  return { id, pitch, startTick: 0, durationTicks: 240, velocity: 80, channel: 0 };
}

function clip(id: string, extras: Partial<Clip> = {}): Clip {
  return {
    id,
    trackId: 'tr-gtr',
    section: 'verse',
    startBar: 1,
    lengthBars: 2,
    pattern: 'ambient-ballad-eighths',
    notes: [note('n1')],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...extras
  } as Clip;
}

function trackWith(clips: Clip[], midiClips?: Clip[]): Track {
  return {
    id: 'tr-gtr',
    name: 'Guitar',
    type: 'guitar',
    color: '#888',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    clips,
    midiData: { clips: midiClips ?? clips }
  };
}

function projectWith(track: Track): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'proj-clip-menu',
    name: 'Clip Menu',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4',
    arrangement: [],
    tracks: [track],
    metadata: {}
  };
}

describe('clip menu delete', () => {
  it('keeps an empty midiData.clips list canonical so last-clip delete is not restored', () => {
    const only = clip('clip-only');
    const stale = {
      ...trackWith([only], []),
      clips: [only]
    };
    expect(getPrimaryClipsUnmerged(stale)).toEqual([]);
  });

  it('deletes the last clip on a track and survives normalizeTrackClips', () => {
    const only = clip('clip-only');
    const project = projectWith(trackWith([only], [only]));
    const deleted = deleteClipsInProject(project, ['clip-only']);
    const raw = deleted.tracks[0]!;
    expect(raw.clips).toEqual([]);
    expect(raw.midiData?.clips).toEqual([]);
    expect(getPrimaryClipsUnmerged(raw)).toEqual([]);

    const normalized = normalizeTrackClips(raw, deleted);
    expect(normalized.clips).toEqual([]);
    expect(normalized.midiData?.clips).toEqual([]);
    expect(getPrimaryClipsUnmerged(normalized)).toEqual([]);
  });
});

describe('clip menu Make Unique', () => {
  it('clones inline notes when the clip has no patternRef so shared arrays detach', () => {
    const shared = [note('shared')];
    const a = clip('clip-a', { notes: shared });
    const b = clip('clip-b', { notes: shared, startBar: 5 });
    const project = projectWith(trackWith([a, b]));

    const next = detachPatternRef(project, 'tr-gtr', 'clip-a');
    const unique = getTrackClips(next.tracks[0]!).find((c) => c.id === 'clip-a');
    const other = getTrackClips(next.tracks[0]!).find((c) => c.id === 'clip-b');

    expect(unique?.patternRef).toBeUndefined();
    expect(unique?.notes).not.toBe(shared);
    expect(unique?.notes[0]?.id).not.toBe('shared');
    expect(unique?.notes[0]?.pitch).toBe(60);
    expect(other?.notes).toBe(shared);
    expect(other?.notes[0]?.id).toBe('shared');
  });
});
