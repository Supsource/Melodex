import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type MidiClip, type MusicProject, type Track } from '../src/common/types';
import {
  notesForClipPreview,
  previewPitchBounds,
  resolveClipMidiPreview
} from '../src/renderer/components/timeline/clipPreviewNotes';

function note(id: string, pitch: number) {
  return { id, pitch, startTick: 0, durationTicks: 240, velocity: 96, channel: 0 };
}

function clip(overrides: Partial<MidiClip> & Pick<MidiClip, 'id' | 'notes'>): MidiClip {
  return {
    trackId: 'tr1',
    section: 'verse',
    startBar: 5,
    lengthBars: 4,
    pattern: 'midi',
    updatedAt: '2020-01-01T00:00:00.000Z',
    ...overrides
  };
}

function projectWithClip(c: MidiClip, extra?: Partial<MusicProject>): MusicProject {
  const track: Track = {
    id: 'tr1',
    name: 'Keys',
    type: 'piano',
    clips: [c],
    color: '#7C3AED',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    midiData: { clips: [c] }
  };
  return {
    version: PROJECT_VERSION,
    id: 'proj-preview-notes',
    name: 'Preview',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 85,
    key: 'C Minor',
    timeSignature: '4/4',
    durationBars: 16,
    arrangement: [],
    tracks: [track],
    metadata: {},
    ...extra
  };
}

describe('resolveClipMidiPreview', () => {
  const live = clip({ id: 'c1', notes: [note('n1', 72), note('n2', 76)] });
  const proposed = clip({
    id: 'c1',
    notes: [note('n1', 60), note('n2', 64)]
  });

  it('uses proposed notes and live pitch freeze for modified clips in preview', () => {
    const result = resolveClipMidiPreview({
      clip: live,
      pending: {
        status: 'preview',
        proposedProject: projectWithClip(proposed),
        affected: { clipIdsModified: ['c1'] }
      }
    });
    expect(result.notes.map((n) => n.pitch)).toEqual([60, 64]);
    expect(result.freezePitchRange).toBe(true);
    expect(result.noteRangeMin).toBe(72);
    expect(result.noteRangeMax).toBe(76);
  });

  it('keeps live notes after Keep (no pending overlay)', () => {
    const result = resolveClipMidiPreview({ clip: proposed, pending: null });
    expect(result.notes.map((n) => n.pitch)).toEqual([60, 64]);
    expect(result.freezePitchRange).toBe(false);
  });

  it('freezes pre-edit pitch range after Keep while highlight session is active', () => {
    const result = resolveClipMidiPreview({
      clip: proposed,
      pending: null,
      sessionFreeze: { min: 72, max: 76 },
      highlightActive: true
    });
    expect(result.notes.map((n) => n.pitch)).toEqual([60, 64]);
    expect(result.freezePitchRange).toBe(true);
    expect(result.noteRangeMin).toBe(72);
    expect(result.noteRangeMax).toBe(76);
  });

  it('does not swap notes for ghost added clips', () => {
    const result = resolveClipMidiPreview({
      clip: proposed,
      isGhost: true,
      pending: {
        status: 'preview',
        proposedProject: projectWithClip(proposed),
        affected: { clipIdsModified: ['c1'] }
      }
    });
    expect(result.notes.map((n) => n.pitch)).toEqual([60, 64]);
    expect(result.freezePitchRange).toBe(false);
  });

  it('resolves proposed inline notes even when the live clip still has a patternRef', () => {
    const bankNotes = [note('bank', 48)];
    const rewritten = [note('arp1', 60), note('arp2', 64), note('arp3', 67)];
    const liveClip = clip({
      id: 'c1',
      notes: bankNotes,
      patternRef: 'pat-old'
    });
    const proposedClip = clip({ id: 'c1', notes: rewritten });
    const liveProject = projectWithClip(liveClip, {
      patterns: [{ id: 'pat-old', name: 'Old', trackType: 'piano', lengthBars: 4, notes: [note('bank', 40)] }]
    });
    const pending = {
      status: 'preview',
      proposedProject: projectWithClip(proposedClip),
      affected: { clipIdsModified: ['c1'] }
    };
    const helperNotes = notesForClipPreview({ clip: liveClip, liveProject, pending });
    const thumb = resolveClipMidiPreview({ clip: liveClip, liveProject, pending });
    expect(helperNotes.map((n) => n.pitch)).toEqual([60, 64, 67]);
    expect(thumb.notes.map((n) => n.pitch)).toEqual([60, 64, 67]);
    expect(thumb.noteRangeMin).toBe(40);
    expect(thumb.noteRangeMax).toBe(40);
  });
});

describe('previewPitchBounds', () => {
  it('freezes to live range so an octave down does not auto-fit', () => {
    const frozen = previewPitchBounds({
      dataMin: 60,
      dataMax: 64,
      noteRangeMin: 72,
      noteRangeMax: 76,
      freezePitchRange: true
    });
    expect(frozen).toEqual({ minMidi: 72, maxMidi: 76 });
    const fitted = previewPitchBounds({
      dataMin: 60,
      dataMax: 64,
      freezePitchRange: false
    });
    expect(fitted).toEqual({ minMidi: 60, maxMidi: 64 });
    const frozenShift = previewPitchBounds({
      dataMin: 48,
      dataMax: 52,
      noteRangeMin: 72,
      noteRangeMax: 76,
      freezePitchRange: true
    });
    expect(frozenShift.minMidi).toBe(72);
    expect(frozenShift.maxMidi).toBe(76);
  });
});
