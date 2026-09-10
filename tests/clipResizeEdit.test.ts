import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import { getClipLength, getClipStartBar } from '../src/common/project';
import { getTrackClips } from '../src/common/tracks';
import { barsToTicks } from '../src/common/clips';
import { previewMusicalEdit } from '../src/music-ops/pipeline';
import {
  inferSectionTypeFromPrompt,
  parseBarRangeFromPrompt,
  parseClipExtentFromPrompt
} from '../src/music-ops/scope';
import { parseMusicalEditProposal } from '../src/music-ops/schema';
import { describeExecutedMutation } from '../src/music-ops/proposalSummary';
import type { MusicalEditProposal } from '../src/music-ops/types';

function note(id: string, pitch: number, startTick: number, durationTicks = 480, velocity = 80): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks, velocity, channel: 0 };
}

function namedTrack(
  id: string,
  name: string,
  type: Track['type'],
  clips: Array<{
    id?: string;
    sectionId: string;
    section: 'intro' | 'verse' | 'chorus';
    startBar: number;
    length: number;
    notes: MidiNoteEvent[];
  }>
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
    midiData: {
      clips: clips.map((clip) => ({
        id: clip.id ?? `clip-${id}-${clip.sectionId}`,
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
  };
}

function arrangementProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'proj-clip-resize',
    name: 'Clip Resize Fixture',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 32,
    arrangement: [
      { id: 'sec-intro', type: 'intro', startBar: 1, length: 14 },
      { id: 'sec-verse', type: 'verse', startBar: 15, length: 8 },
      { id: 'sec-chorus', type: 'chorus', startBar: 23, length: 8 }
    ],
    tracks: [
      namedTrack('tr-piano', 'Ambient Piano Verse', 'piano', [
        {
          id: 'clip-piano-intro',
          sectionId: 'sec-intro',
          section: 'intro',
          startBar: 2,
          length: 4,
          notes: [note('p1', 60, 0, 1920), note('p2', 64, 1920, 1920)]
        }
      ]),
      namedTrack('tr-brass', 'Brass Motif Stab', 'brass', [
        {
          id: 'clip-brass-intro',
          sectionId: 'sec-intro',
          section: 'intro',
          startBar: 1,
          length: 5,
          notes: [note('b1', 67, 0, 240), note('b2', 71, 1920, 240)]
        }
      ])
    ],
    metadata: {}
  };
}

describe('clip extend language', () => {
  it('parses till 14 and from 1 to 14', () => {
    expect(parseBarRangeFromPrompt('till 14')).toEqual({ startBar: 1, endBar: 15 });
    expect(parseBarRangeFromPrompt('from 1 to 14')).toEqual({ startBar: 1, endBar: 15 });
    expect(parseClipExtentFromPrompt('make the ambient piano verse, long till 14')).toEqual({
      endBar: 15
    });
    expect(parseClipExtentFromPrompt('make it long from 1 to 14')).toEqual({
      startBar: 1,
      endBar: 15
    });
  });

  it('does not treat a track name containing verse as the verse section', () => {
    const project = arrangementProject();
    expect(inferSectionTypeFromPrompt('make the ambient piano verse, long till 14', project)).toBeUndefined();
    expect(inferSectionTypeFromPrompt('darker verse', project)).toBe('verse');
  });
});

describe('previewMusicalEdit clip resize', () => {
  it('extends a brass stab from 1 to 14 instead of scaling note duration', () => {
    const project = arrangementProject();
    const proposal: MusicalEditProposal = {
      explanation: 'Extending Brass Motif Stab across the intro.',
      intent: 'lengthen brass',
      scope: { trackIds: ['tr-brass'] },
      constraints: [],
      changes: [{
        kind: 'changeDuration',
        trackId: 'tr-brass',
        durationScale: 2.8
      }]
    };
    const preview = previewMusicalEdit(
      project,
      proposal,
      'Take the brass motif stab and make it long from 1 to 14'
    );
    expect(preview.status).toBe('preview');
    expect(preview.mutations.some((mutation) => mutation.type === 'resizeClip')).toBe(true);
    expect(preview.mutations.some((mutation) => (
      mutation.type === 'modifyNotes' && 'durationScale' in mutation
    ))).toBe(false);
    const clip = getTrackClips(preview.proposedProject.tracks.find((track) => track.id === 'tr-brass')!)[0]!;
    expect(getClipStartBar(clip)).toBe(1);
    expect(getClipLength(clip)).toBe(14);
    expect(clip.notes.some((entry) => entry.startTick >= barsToTicks(5))).toBe(true);
    expect(describeExecutedMutation(preview.mutations.find((mutation) => mutation.type === 'resizeClip')!))
      .toBe('Clip length bars 1–14');
  });

  it('extends Ambient Piano Verse till 14 without spawning a verse clip', () => {
    const project = arrangementProject();
    const proposal: MusicalEditProposal = {
      explanation: 'Extending Ambient Piano Verse through the intro.',
      intent: 'lengthen piano',
      scope: { sectionTypes: ['verse'] },
      constraints: [],
      changes: [{
        kind: 'generatePattern',
        targetMode: 'reuse',
        trackId: 'tr-piano',
        trackType: 'piano',
        patternType: 'ostinato',
        barRange: { startBar: 15, endBar: 19 }
      }]
    };
    const preview = previewMusicalEdit(
      project,
      proposal,
      'make the ambient piano verse, long till 14'
    );
    expect(preview.status).toBe('preview');
    expect(preview.mutations.every((mutation) => mutation.type === 'resizeClip')).toBe(true);
    const clips = getTrackClips(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!);
    expect(clips).toHaveLength(1);
    expect(getClipStartBar(clips[0]!)).toBe(2);
    expect(getClipStartBar(clips[0]!) + getClipLength(clips[0]!)).toBe(15);
    expect(clips.some((clip) => getClipStartBar(clip) >= 15)).toBe(false);
  });

  it('accepts resizeClip in the planner schema', () => {
    const parsed = parseMusicalEditProposal({
      explanation: 'Lengthen the brass clip',
      intent: 'resize brass',
      scope: {},
      constraints: [],
      changes: [{
        kind: 'resizeClip',
        trackId: 'tr-brass',
        barRange: { startBar: 1, endBar: 15 }
      }]
    });
    expect(parsed.changes[0]?.kind).toBe('resizeClip');
  });
});
