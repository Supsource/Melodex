import { describe, expect, it } from 'vitest';

import {
  CLIP_NO_LONGER_AVAILABLE,
  addMusicalAttachment,
  buildTimelineClipDragPayload,
  explicitClipsFromResolved,
  formatAttachedObjectsBlock,
  formatTimelineClipChipLabel,
  parseMusicalDragPayload,
  pruneStaleMusicalAttachments,
  promptAttachmentFromDrag,
  resolveTimelineClipAttachment,
  timelineAttachmentChipLabel
} from '../src/common/musicalContext';
import { PROJECT_VERSION, type MidiClip, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import { getTrackClips } from '../src/common/tracks';
import { applyMutations } from '../src/music-ops/apply';
import { buildEditContext, formatEditContextForPlanner } from '../src/music-ops/context';
import { bindProposalToExplicitClips } from '../src/music-ops/explicitClips';
import { previewMusicalEdit } from '../src/music-ops/pipeline';
import { verifyConstraints } from '../src/music-ops/verify';
import type { MusicalEditProposal } from '../src/music-ops/types';

function note(id: string, pitch: number, startTick = 0): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks: 240, velocity: 100, channel: 0 };
}

function midiClip(overrides: Partial<MidiClip> & Pick<MidiClip, 'id' | 'trackId'>): MidiClip {
  return {
    startBar: 1,
    lengthBars: 8,
    section: 'verse',
    pattern: 'drums',
    notes: [note(`${overrides.id}-n1`, 36)],
    updatedAt: '2026-09-04T00:00:00.000Z',
    ...overrides
  };
}

function drumsProject(): MusicProject {
  const clips = [
    midiClip({ id: 'clip-a', trackId: 'track-drums', startBar: 1, lengthBars: 8, notes: [note('a1', 36), note('a2', 42, 480)] }),
    midiClip({ id: 'clip-b', trackId: 'track-drums', startBar: 12, lengthBars: 11, section: 'verse', notes: [note('b1', 36), note('b2', 42, 240), note('b3', 38, 480)] }),
    midiClip({ id: 'clip-c', trackId: 'track-drums', startBar: 24, lengthBars: 9, notes: [note('c1', 36)] })
  ];
  const drums: Track = {
    id: 'track-drums',
    name: 'Dusty Drums',
    type: 'drums',
    color: '#c45',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: { clips }
  };
  const bass: Track = {
    id: 'track-bass',
    name: 'Lo-Fi Sub Bass',
    type: 'bass',
    color: '#48c',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: {
      clips: [
        midiClip({
          id: 'clip-bass',
          trackId: 'track-bass',
          startBar: 12,
          lengthBars: 11,
          notes: [note('bass1', 36)]
        })
      ]
    }
  };
  const guitar: Track = {
    id: 'track-guitar',
    name: 'Jazz Guitar',
    type: 'guitar',
    color: '#ca4',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: {
      clips: [
        midiClip({
          id: 'clip-guitar',
          trackId: 'track-guitar',
          startBar: 12,
          lengthBars: 11,
          notes: [note('g1', 64)]
        })
      ]
    }
  };
  return {
    version: PROJECT_VERSION,
    id: 'p-clip-context',
    name: 'Clip Context',
    createdAt: '2026-09-04T00:00:00.000Z',
    updatedAt: '2026-09-04T00:00:00.000Z',
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 32,
    arrangement: [{ id: 'sec-verse', type: 'verse', startBar: 12, length: 11 }],
    tracks: [drums, bass, guitar],
    metadata: {}
  };
}

function densityProposal(trackId = 'track-drums'): MusicalEditProposal {
  return {
    explanation: 'Make the groove less repetitive',
    intent: 'sparser drums',
    scope: { trackIds: [trackId] },
    constraints: [],
    changes: [{ kind: 'changeDensity', density: 'sparser', trackId }]
  };
}

function clipNotes(project: MusicProject, trackId: string, clipId: string): MidiNoteEvent[] {
  const track = project.tracks.find((row) => row.id === trackId);
  const clip = track ? getTrackClips(track).find((row) => row.id === clipId) : undefined;
  return clip?.notes ?? [];
}

function signature(notes: MidiNoteEvent[]): string {
  return notes.map((note) => `${note.id}:${note.pitch}:${note.startTick}:${note.velocity}`).join('|');
}

describe('timeline clip drag payload', () => {
  it('includes clip id, track id, track name, and bar range', () => {
    const payload = buildTimelineClipDragPayload({
      clipId: 'clip-b',
      trackId: 'track-drums',
      trackName: 'Dusty Drums',
      startBar: 12,
      lengthBars: 11,
      section: 'verse',
      noteCount: 3
    });
    expect(payload).toMatchObject({
      version: 1,
      kind: 'midi_clip',
      source: 'timeline',
      id: 'clip-b',
      trackId: 'track-drums',
      name: 'Dusty Drums',
      metadata: {
        trackName: 'Dusty Drums',
        startBar: 12,
        endBar: 23,
        bars: 11,
        section: 'verse'
      }
    });
    const parsed = parseMusicalDragPayload(payload);
    expect(parsed).toMatchObject({ id: 'clip-b', trackId: 'track-drums' });
    expect(parsed && 'metadata' in parsed ? parsed.metadata : undefined).toMatchObject({
      startBar: 12,
      endBar: 23,
      trackName: 'Dusty Drums'
    });
  });
});

describe('composer clip chips', () => {
  it('formats track name, optional section, and inclusive bars', () => {
    expect(formatTimelineClipChipLabel({
      trackName: 'Dusty Drums',
      startBar: 12,
      endBarInclusive: 22
    })).toBe('Dusty Drums · Bars 12–22');
    expect(formatTimelineClipChipLabel({
      trackName: 'Dusty Drums',
      startBar: 12,
      endBarInclusive: 22,
      section: 'verse'
    })).toBe('Dusty Drums · Verse · Bars 12–22');
  });

  it('dedupes the same clip and keeps multiple distinct clips', () => {
    const drums = promptAttachmentFromDrag(buildTimelineClipDragPayload({
      clipId: 'clip-b',
      trackId: 'track-drums',
      trackName: 'Dusty Drums',
      startBar: 12,
      lengthBars: 11
    }));
    const bass = promptAttachmentFromDrag(buildTimelineClipDragPayload({
      clipId: 'clip-bass',
      trackId: 'track-bass',
      trackName: 'Lo-Fi Sub Bass',
      startBar: 12,
      lengthBars: 11
    }));
    const once = addMusicalAttachment([], drums);
    const dup = addMusicalAttachment(once, drums);
    expect(dup).toHaveLength(1);
    const both = addMusicalAttachment(dup, bass);
    expect(both).toHaveLength(2);
    const removed = both.filter((_, index) => index !== 1);
    expect(removed).toHaveLength(1);
    expect(removed[0]?.id).toBe('clip-b');
  });

  it('labels chips from the live project', () => {
    const project = drumsProject();
    const attachment = promptAttachmentFromDrag(buildTimelineClipDragPayload({
      clipId: 'clip-b',
      trackId: 'track-drums',
      trackName: 'Dusty Drums',
      startBar: 12,
      lengthBars: 11,
      section: 'verse'
    }));
    expect(attachment.source).toBe('timeline');
    if (attachment.source !== 'timeline') {
      return;
    }
    expect(timelineAttachmentChipLabel(attachment, project)).toBe('Dusty Drums · Verse · Bars 12–22');
  });
});

describe('explicit clip context', () => {
  it('reaches EditContext without being prefixed onto the user prompt', () => {
    const project = drumsProject();
    const resolved = resolveTimelineClipAttachment(
      { kind: 'midi_clip', source: 'timeline', id: 'clip-b', trackId: 'track-drums', name: 'Dusty Drums' },
      project
    );
    expect(resolved).toBeTruthy();
    const explicit = explicitClipsFromResolved([resolved!]);
    expect(explicit[0]).toMatchObject({
      clipId: 'clip-b',
      trackId: 'track-drums',
      startBar: 12,
      endBar: 23
    });
    const context = buildEditContext(project, {
      selectedClipIds: ['clip-b'],
      explicitClips: explicit
    });
    const formatted = formatEditContextForPlanner(context);
    expect(formatted).toContain('EXPLICIT CLIPS');
    expect(formatted).toContain('clipId=clip-b');
    expect(formatAttachedObjectsBlock([])).toBe('');
  });
});

describe('clip-scoped local edits', () => {
  it('modifies only the attached clip on a track with siblings', () => {
    const project = drumsProject();
    const resolved = resolveTimelineClipAttachment(
      { kind: 'midi_clip', source: 'timeline', id: 'clip-b', trackId: 'track-drums', name: 'Dusty Drums' },
      project
    )!;
    const preview = previewMusicalEdit(project, densityProposal(), 'make this less repetitive', [resolved]);
    expect(preview.status).toBe('preview');
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-a')))
      .toBe(signature(clipNotes(project, 'track-drums', 'clip-a')));
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-c')))
      .toBe(signature(clipNotes(project, 'track-drums', 'clip-c')));
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-b')))
      .not.toBe(signature(clipNotes(project, 'track-drums', 'clip-b')));
    expect(preview.proposedProject.bpm).toBe(85);
  });

  it('fails verification when a whole-track mutation changes a sibling clip', () => {
    const project = drumsProject();
    const mutated = applyMutations(project, [{
      type: 'changeDensity',
      trackId: 'track-drums',
      mode: 'sparser',
      barRange: { startBar: 1, endBar: 33 }
    }]);
    const reports = verifyConstraints(project, mutated, [{
      type: 'ONLY_CHANGE_CLIPS',
      clipIds: ['clip-b']
    }]);
    expect(reports[0]?.status).toBe('FAILED');
  });

  it('limits a three-clip request to those clips', () => {
    const project = drumsProject();
    const attachments = [
      resolveTimelineClipAttachment(
        { kind: 'midi_clip', source: 'timeline', id: 'clip-b', trackId: 'track-drums', name: 'Dusty Drums' },
        project
      )!,
      resolveTimelineClipAttachment(
        { kind: 'midi_clip', source: 'timeline', id: 'clip-bass', trackId: 'track-bass', name: 'Lo-Fi Sub Bass' },
        project
      )!,
      resolveTimelineClipAttachment(
        { kind: 'midi_clip', source: 'timeline', id: 'clip-guitar', trackId: 'track-guitar', name: 'Jazz Guitar' },
        project
      )!
    ];
    const preview = previewMusicalEdit(
      project,
      {
        explanation: 'Blend the parts',
        intent: 'work together',
        scope: {},
        constraints: [],
        changes: [{ kind: 'changeVelocity', velocityDelta: -12 }]
      },
      'make these three work together better',
      attachments
    );
    expect(preview.status).toBe('preview');
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-a')))
      .toBe(signature(clipNotes(project, 'track-drums', 'clip-a')));
    expect(clipNotes(preview.proposedProject, 'track-drums', 'clip-b')[0]?.velocity).toBe(88);
    expect(clipNotes(preview.proposedProject, 'track-bass', 'clip-bass')[0]?.velocity).toBe(88);
    expect(clipNotes(preview.proposedProject, 'track-guitar', 'clip-guitar')[0]?.velocity).toBe(88);
  });

  it('leaves notes alone for a tempo change with a clip attached', () => {
    const project = drumsProject();
    const resolved = resolveTimelineClipAttachment(
      { kind: 'midi_clip', source: 'timeline', id: 'clip-b', trackId: 'track-drums', name: 'Dusty Drums' },
      project
    )!;
    const preview = previewMusicalEdit(
      project,
      {
        explanation: 'Set tempo to 90',
        intent: 'tempo',
        scope: {},
        constraints: [],
        changes: [{ kind: 'setTempo', tempo: 90 }]
      },
      'change the tempo to 90 BPM',
      [resolved]
    );
    expect(preview.status).toBe('preview');
    expect(preview.proposedProject.bpm).toBe(90);
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-b')))
      .toBe(signature(clipNotes(project, 'track-drums', 'clip-b')));
  });

  it('leaves notes alone for a key change with a clip attached', () => {
    const project = drumsProject();
    const resolved = resolveTimelineClipAttachment(
      { kind: 'midi_clip', source: 'timeline', id: 'clip-b', trackId: 'track-drums', name: 'Dusty Drums' },
      project
    )!;
    const preview = previewMusicalEdit(
      project,
      {
        explanation: 'Set key to D Minor',
        intent: 'key',
        scope: {},
        constraints: [],
        changes: [{ kind: 'setKey', key: 'D Minor' }]
      },
      'change the key to D minor',
      [resolved]
    );
    expect(preview.status).toBe('preview');
    expect(preview.proposedProject.key).toBe('D Minor');
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-b')))
      .toBe(signature(clipNotes(project, 'track-drums', 'clip-b')));
  });

  it('can add a track while a clip is attached', () => {
    const project = drumsProject();
    const resolved = resolveTimelineClipAttachment(
      { kind: 'midi_clip', source: 'timeline', id: 'clip-b', trackId: 'track-drums', name: 'Dusty Drums' },
      project
    )!;
    const preview = previewMusicalEdit(
      project,
      {
        explanation: 'Add a bass track',
        intent: 'add track',
        scope: {},
        constraints: [],
        changes: [{ kind: 'addTrack', trackType: 'bass', trackName: 'New Bass' }]
      },
      'add a new bass track',
      [resolved]
    );
    expect(preview.status).toBe('preview');
    expect(preview.proposedProject.tracks.some((track) => track.name === 'New Bass')).toBe(true);
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-b')))
      .toBe(signature(clipNotes(project, 'track-drums', 'clip-b')));
  });

  it('does not clip-constrain a prompt that names a different track', () => {
    const project = drumsProject();
    const explicit = explicitClipsFromResolved([
      resolveTimelineClipAttachment(
        { kind: 'midi_clip', source: 'timeline', id: 'clip-b', trackId: 'track-drums', name: 'Dusty Drums' },
        project
      )!
    ]);
    const bound = bindProposalToExplicitClips(
      'make the jazz guitar quieter',
      {
        explanation: 'quieter guitar',
        intent: 'velocity',
        scope: {},
        constraints: [],
        changes: [{ kind: 'changeVelocity', velocityDelta: -10, trackId: 'track-guitar' }]
      },
      explicit,
      project
    );
    expect(bound.constraints.some((constraint) => constraint.type === 'ONLY_CHANGE_CLIPS')).toBe(false);
    expect(bound.changes[0]).toMatchObject({ trackId: 'track-guitar' });
    expect(bound.changes[0]?.clipId).toBeUndefined();
  });

  it('does not rewrite an overlapping sibling clip', () => {
    const project = drumsProject();
    const overlapping = midiClip({
      id: 'clip-overlap',
      trackId: 'track-drums',
      startBar: 10,
      lengthBars: 16,
      notes: [note('o1', 36), note('o2', 42, 480)]
    });
    project.tracks[0] = {
      ...project.tracks[0]!,
      midiData: {
        clips: [...getTrackClips(project.tracks[0]!), overlapping]
      }
    };
    const resolved = resolveTimelineClipAttachment(
      { kind: 'midi_clip', source: 'timeline', id: 'clip-b', trackId: 'track-drums', name: 'Dusty Drums' },
      project
    )!;
    const preview = previewMusicalEdit(project, densityProposal(), 'make this less repetitive', [resolved]);
    expect(preview.status).toBe('preview');
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-overlap')))
      .toBe(signature(clipNotes(project, 'track-drums', 'clip-overlap')));
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-b')))
      .not.toBe(signature(clipNotes(project, 'track-drums', 'clip-b')));
  });

  it('existing prompts without clip context still edit the named track', () => {
    const project = drumsProject();
    const preview = previewMusicalEdit(project, densityProposal(), 'make the drums less busy');
    expect(preview.status).toBe('preview');
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-a')))
      .not.toBe(signature(clipNotes(project, 'track-drums', 'clip-a')));
  });

  it('does not mutate unrelated clips when the attached clip is gone', () => {
    const project = drumsProject();
    const preview = previewMusicalEdit(
      project,
      densityProposal(),
      'make this less repetitive',
      [{
        kind: 'midi_clip',
        source: 'timeline',
        id: 'missing-clip',
        trackId: 'track-drums',
        name: 'Dusty Drums',
        bars: 11,
        notes: []
      }]
    );
    expect(preview.status).toBe('invalid');
    expect(preview.compileError).toBe(CLIP_NO_LONGER_AVAILABLE);
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-a')))
      .toBe(signature(clipNotes(project, 'track-drums', 'clip-a')));
    expect(signature(clipNotes(preview.proposedProject, 'track-drums', 'clip-b')))
      .toBe(signature(clipNotes(project, 'track-drums', 'clip-b')));
  });

  it('drops stale attachments when a clip is deleted', () => {
    const project = drumsProject();
    const attachments = [
      promptAttachmentFromDrag(buildTimelineClipDragPayload({
        clipId: 'clip-b',
        trackId: 'track-drums',
        trackName: 'Dusty Drums',
        startBar: 12,
        lengthBars: 11
      })),
      promptAttachmentFromDrag(buildTimelineClipDragPayload({
        clipId: 'clip-bass',
        trackId: 'track-bass',
        trackName: 'Lo-Fi Sub Bass',
        startBar: 12,
        lengthBars: 11
      }))
    ];
    const withoutDrums: MusicProject = {
      ...project,
      tracks: project.tracks.map((track) => (
        track.id === 'track-drums'
          ? { ...track, midiData: { ...track.midiData, clips: getTrackClips(track).filter((clip) => clip.id !== 'clip-b') } }
          : track
      ))
    };
    const pruned = pruneStaleMusicalAttachments(attachments, withoutDrums);
    expect(pruned.map((item) => item.id)).toEqual(['clip-bass']);
  });
});
