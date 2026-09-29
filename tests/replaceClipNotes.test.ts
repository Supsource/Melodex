import { describe, expect, it } from 'vitest';

import { replaceClipNotesInProject } from '../src/common/replaceClipNotes';
import type { MidiClip, MusicProject, Track } from '../src/common/types';
import { PROJECT_VERSION } from '../src/common/types';

const NAME = 'Simple Melody';

function makeClip(id: string, startBar: number, notesPitch: number): MidiClip {
  return {
    id,
    trackId: 'track-a',
    startBar,
    lengthBars: 2,
    section: 'verse',
    pattern: NAME,
    notes: [
      { id: `n-${id}`, pitch: notesPitch, startTick: 0, durationTicks: 480, velocity: 100, channel: 0 }
    ],
    updatedAt: '2026-09-04T00:00:00.000Z'
  };
}

function project(): MusicProject {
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
    midiData: { clips: [makeClip('clip-a', 1, 60), makeClip('clip-b', 5, 72)] }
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

describe('replaceClipNotesInProject', () => {
  it('mutates only clipId A when two clips share the display name Simple Melody', () => {
    const result = replaceClipNotesInProject(project(), 'track-a', 'clip-a', [
      { pitch: 64, startTick: 0, durationTicks: 240, velocity: 80 }
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const clips = result.project.tracks[0]?.midiData?.clips ?? [];
    const a = clips.find((c) => c.id === 'clip-a');
    const b = clips.find((c) => c.id === 'clip-b');
    expect(a?.pattern).toBe(NAME);
    expect(b?.pattern).toBe(NAME);
    expect(a?.notes[0]?.pitch).toBe(64);
    expect(b?.notes[0]?.pitch).toBe(72);
    expect(a?.startBar).toBe(1);
    expect(a?.lengthBars).toBe(2);
    expect(b?.startBar).toBe(5);
    expect(b?.lengthBars).toBe(2);
  });

  it('does not pick another clip when trackId or clipId is wrong', () => {
    const missingTrack = replaceClipNotesInProject(project(), 'other-track', 'clip-a', [
      { pitch: 64, startTick: 0, durationTicks: 240, velocity: 80 }
    ]);
    expect(missingTrack.ok).toBe(false);
    const missingClip = replaceClipNotesInProject(project(), 'track-a', 'clip-missing', [
      { pitch: 64, startTick: 0, durationTicks: 240, velocity: 80 }
    ]);
    expect(missingClip.ok).toBe(false);
    expect(project().tracks[0]?.midiData?.clips[0]?.notes[0]?.pitch).toBe(60);
  });

  it('rejects invalid pitch and notes that start after the clip', () => {
    const pitch = replaceClipNotesInProject(project(), 'track-a', 'clip-a', [
      { pitch: 200, startTick: 0, durationTicks: 240, velocity: 80 }
    ]);
    expect(pitch.ok).toBe(false);
    const overflow = replaceClipNotesInProject(project(), 'track-a', 'clip-a', [
      { pitch: 64, startTick: 999999, durationTicks: 480, velocity: 80 }
    ]);
    expect(overflow.ok).toBe(false);
  });
});
