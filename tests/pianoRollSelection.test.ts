import { describe, expect, it } from 'vitest';

import type { MidiNoteEvent } from '../src/common/types';
import { noteIdsInMarquee } from '../src/renderer/components/timeline/pianoRoll/pianoRollSelection';

describe('pianoRollSelection', () => {
  it('hits notes whose blocks intersect the marquee', () => {
    const notes: MidiNoteEvent[] = [
      { id: 'a', pitch: 60, startTick: 0, durationTicks: 480, velocity: 100, channel: 0 },
      { id: 'b', pitch: 72, startTick: 4800, durationTicks: 480, velocity: 100, channel: 0 }
    ];
    const ids = noteIdsInMarquee(notes, { x: 0, y: 0, w: 80, h: 2000 }, 160, 4, 24);
    expect(ids).toContain('a');
    expect(ids).not.toContain('b');
  });
});
