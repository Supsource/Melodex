import { describe, expect, it } from 'vitest';

import {
  MAX_MUSICAL_ATTACHMENTS,
  addMusicalAttachment,
  evaluateTrackCompatibility,
  formatAttachedObjectsBlock,
  parseMusicalDragPayload,
  promptAttachmentIdentity,
  resolveTimelineClipAttachment
} from '../src/common/musicalContext';
import type { MidiClip, MusicProject, Track } from '../src/common/types';
import { PROJECT_VERSION } from '../src/common/types';

function clip(overrides: Partial<MidiClip> & Pick<MidiClip, 'id' | 'trackId'>): MidiClip {
  return {
    startBar: 1,
    lengthBars: 4,
    section: 'verse',
    pattern: 'lead',
    notes: [],
    updatedAt: '2026-09-04T00:00:00.000Z',
    ...overrides
  };
}

function projectWithClips(clips: MidiClip[]): MusicProject {
  const track: Track = {
    id: 'track-a',
    name: 'Lead',
    type: 'lead',
    clips: [],
    color: '#fff',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    midiData: { clips }
  };
  return {
    version: PROJECT_VERSION,
    id: 'p1',
    name: 'Test',
    createdAt: '2026-09-04T00:00:00.000Z',
    updatedAt: '2026-09-04T00:00:00.000Z',
    bpm: 120,
    key: 'C Major',
    timeSignature: '4/4',
    durationBars: 32,
    arrangement: [],
    tracks: [track],
    metadata: {}
  };
}

describe('parseMusicalDragPayload', () => {
  it('accepts legacy library midiclip payloads', () => {
    expect(parseMusicalDragPayload({ type: 'midiclip', id: 'lead-simple-motif' })).toEqual({
      version: 1,
      kind: 'midi_clip',
      source: 'library',
      id: 'lead-simple-motif',
      name: 'lead-simple-motif'
    });
  });

  it('parses timeline v1 payloads and requires trackId', () => {
    expect(
      parseMusicalDragPayload({
        version: 1,
        kind: 'midi_clip',
        source: 'timeline',
        id: 'clip-a',
        trackId: 'track-a',
        name: 'Simple Melody'
      })
    ).toMatchObject({ source: 'timeline', id: 'clip-a', trackId: 'track-a' });
    expect(
      parseMusicalDragPayload({
        version: 1,
        kind: 'midi_clip',
        source: 'timeline',
        id: 'clip-a',
        name: 'Simple Melody'
      })
    ).toBeNull();
  });

  it('rejects garbage', () => {
    expect(parseMusicalDragPayload(null)).toBeNull();
    expect(parseMusicalDragPayload({ kind: 'sample' })).toBeNull();
    expect(parseMusicalDragPayload({ version: 1, kind: 'midi_clip', source: 'library' })).toBeNull();
  });
});

describe('addMusicalAttachment', () => {
  it('enforces MAX_MUSICAL_ATTACHMENTS and replaces duplicates', () => {
    let next = [] as ReturnType<typeof addMusicalAttachment>;
    for (let i = 0; i < MAX_MUSICAL_ATTACHMENTS + 2; i += 1) {
      next = addMusicalAttachment(next, {
        kind: 'midi_clip',
        source: 'library',
        id: `id-${i}`,
        name: `Clip ${i}`
      });
    }
    expect(next).toHaveLength(MAX_MUSICAL_ATTACHMENTS);
    expect(next[0]?.id).toBe('id-2');

    const replaced = addMusicalAttachment(next, {
      kind: 'midi_clip',
      source: 'library',
      id: 'id-3',
      name: 'Renamed'
    });
    expect(replaced).toHaveLength(MAX_MUSICAL_ATTACHMENTS);
    expect(replaced.filter((item) => item.id === 'id-3')).toHaveLength(1);
    expect(replaced.find((item) => item.id === 'id-3')?.name).toBe('Renamed');
  });
});

describe('evaluateTrackCompatibility', () => {
  it('returns a mismatch reason without being an insert gate', () => {
    const result = evaluateTrackCompatibility({
      libraryCategory: 'Drums',
      targetTrackType: 'piano'
    });
    expect(result.compatible).toBe(false);
    expect(result.reason).toMatch(/Drum MIDI/i);
    expect(evaluateTrackCompatibility({ libraryCategory: 'Chords', targetTrackType: 'piano' }).compatible).toBe(
      true
    );
  });
});

describe('identity-first timeline resolve', () => {
  it('resolves live notes by clipId+trackId, not display name', () => {
    const sharedName = 'Simple Melody';
    const project = projectWithClips([
      clip({
        id: 'clip-a',
        trackId: 'track-a',
        pattern: sharedName,
        notes: [{ id: 'n1', pitch: 60, startTick: 0, durationTicks: 240, velocity: 100, channel: 0 }]
      }),
      clip({
        id: 'clip-b',
        trackId: 'track-a',
        startBar: 5,
        pattern: sharedName,
        notes: [{ id: 'n2', pitch: 72, startTick: 0, durationTicks: 240, velocity: 90, channel: 0 }]
      })
    ]);

    const attachment = promptAttachmentIdentity({
      kind: 'midi_clip',
      source: 'timeline',
      id: 'clip-a',
      trackId: 'track-a',
      name: sharedName
    });
    expect('notes' in attachment).toBe(false);

    project.tracks[0]!.midiData!.clips[0]!.notes = [
      { id: 'live', pitch: 64, startTick: 0, durationTicks: 120, velocity: 110, channel: 0 }
    ];

    const resolved = resolveTimelineClipAttachment(
      { kind: 'midi_clip', source: 'timeline', id: 'clip-a', trackId: 'track-a', name: sharedName },
      project
    );
    expect(resolved?.notes[0]?.pitch).toBe(64);
    expect(resolved?.id).toBe('clip-a');

    const block = formatAttachedObjectsBlock([resolved!]);
    expect(block).toContain('clipId=clip-a');
    expect(block).toContain('trackId=track-a');
    expect(block).not.toContain('clipId=clip-b');
    expect(block).toContain('Do not match this object by display name');
    expect(block).not.toMatch(/notes=\[/);
  });
});
