import { describe, expect, it } from 'vitest';

import { getInstrumentDefinition } from '../src/audio/instruments/instrumentRegistry';
import { defaultInstrumentForTrackType } from '../src/common/audio';
import { PROJECT_VERSION, type MusicProject, type Track, type TrackType } from '../src/common/types';
import { getTrackClips } from '../src/common/tracks';
import { trackTypeFromLabel } from '../src/common/trackDisplay';
import { previewMusicalEdit } from '../src/music-ops/pipeline';
import type { MusicalEditProposal } from '../src/music-ops/types';

function project(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'proj-track-type-resolve',
    name: 'Track type resolve',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 96,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 8,
    arrangement: [{ id: 'sec-intro', type: 'intro', startBar: 1, length: 8 }],
    tracks: [],
    metadata: {}
  };
}

function proposal(trackType: string, trackName?: string): MusicalEditProposal {
  return {
    explanation: `Add ${trackName ?? trackType}.`,
    intent: 'add instrument',
    scope: {},
    constraints: [],
    changes: [{
      kind: 'generatePattern',
      targetMode: 'create',
      trackType: trackType as TrackType,
      ...(trackName ? { trackName } : {}),
      patternType: 'arpeggiated',
      barRange: { startBar: 1, endBar: 5 }
    }]
  };
}

function createdTrack(base: MusicProject, trackType: string, trackName?: string): Track {
  const before = JSON.stringify(base);
  const preview = previewMusicalEdit(base, proposal(trackType, trackName));
  expect(JSON.stringify(base)).toBe(before);
  expect(preview.status).toBe('preview');
  expect(preview.proposedProject.tracks).toHaveLength(1);
  const track = preview.proposedProject.tracks[0]!;
  expect(getTrackClips(track).some((clip) => clip.notes.length > 0)).toBe(true);
  return track;
}

describe('generatePattern generic trackType', () => {
  it('resolves trackType string plus trackName Sitar through the instrument registry', () => {
    expect(trackTypeFromLabel('Sitar')).toBe('sitar');
    expect(getInstrumentDefinition('sitar')?.id).toBe('sitar');

    const track = createdTrack(project(), 'string', 'Sitar');
    expect(track.type).toBe('sitar');
    expect(track.name).toBe('Sitar');
    expect(track.instrumentId).toBe('sitar');
  });

  it('resolves Piano, Bass, and Drums from the track name', () => {
    const piano = createdTrack(project(), 'string', 'Piano');
    expect(piano.type).toBe('piano');
    expect(piano.instrumentId).toBe(defaultInstrumentForTrackType('piano'));

    const bass = createdTrack(project(), 'string', 'Bass');
    expect(bass.type).toBe('bass');
    expect(bass.instrumentId).toBe(defaultInstrumentForTrackType('bass'));

    const drums = createdTrack(project(), 'string', 'Drums');
    expect(drums.type).toBe('drums');
    expect(drums.instrumentId).toBe(defaultInstrumentForTrackType('drums'));
  });

  it('keeps the project unchanged when the track name is not a known instrument', () => {
    const base = project();
    const before = JSON.stringify(base);
    const preview = previewMusicalEdit(base, proposal('string', 'Not An Instrument'));
    expect(preview.status).toBe('invalid');
    expect(preview.compileError).toMatch(/valid trackType, not string/);
    expect(preview.proposedProject.tracks).toHaveLength(0);
    expect(JSON.stringify(base)).toBe(before);
    expect(trackTypeFromLabel('Not An Instrument')).toBeUndefined();
    expect(trackTypeFromLabel('string')).toBeUndefined();
  });

  it('keeps a direct sitar track type on the existing generatePattern path', () => {
    const track = createdTrack(project(), 'sitar', 'Sitar');
    expect(track.type).toBe('sitar');
    expect(track.instrumentId).toBe(defaultInstrumentForTrackType('sitar'));
  });
});
