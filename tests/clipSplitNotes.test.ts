import { describe, expect, it } from 'vitest';

import { barsToTicks, noteTimelineStartBars } from '../src/common/clips';
import { PROJECT_VERSION, type MidiClip, type MusicProject } from '../src/common/types';
import { splitMidiClip } from '../src/services/clipEditor';

function project(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p',
    name: 'Split',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 65,
    tracks: [],
    arrangement: [{ id: 's1', type: 'intro', startBar: 1, length: 65 }],
    metadata: {}
  };
}

describe('split MIDI clips', () => {
  it('does not replay earlier notes on the right-hand clip', () => {
    const startBar = 1.6765625;
    const splitBar = 32;
    const leftLength = splitBar - startBar;
    const earlyTick = 480;
    const lateTick = barsToTicks(leftLength) + 960;
    const clip: MidiClip = {
      id: 'clip-1',
      trackId: 'tr',
      sectionId: 's1',
      section: 'intro',
      startBar,
      length: 62,
      lengthBars: 62,
      barStart: startBar,
      barLength: 62,
      pattern: 'lyria-midi',
      name: 'Electric Guitar',
      kind: 'midi',
      muted: false,
      notes: [
        { id: 'early', pitch: 40, startTick: earlyTick, durationTicks: 480, velocity: 100, channel: 0 },
        { id: 'late', pitch: 64, startTick: lateTick, durationTicks: 480, velocity: 90, channel: 0 }
      ],
      updatedAt: '2026-09-25T07:02:28.000Z'
    };
    const before = noteTimelineStartBars(clip, clip.notes[1]!);
    const parts = splitMidiClip(project(), clip, splitBar);
    expect(parts).not.toBeNull();
    const [left, right] = parts!;
    expect(left.notes.map((note) => note.id)).toEqual(['early']);
    expect(right.notes.map((note) => note.id)).toEqual(['late']);
    expect(right.startBar).toBe(splitBar);
    expect(noteTimelineStartBars(right, right.notes[0]!)).toBeCloseTo(before, 5);
    expect(right.notes[0]?.pitch).toBe(64);
    expect(right.notes[0]?.velocity).toBe(90);
    expect(right.notes[0]?.durationTicks).toBe(480);
  });
});
