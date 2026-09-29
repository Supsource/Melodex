import { describe, expect, it } from 'vitest';

import {
  applyGroove,
  LOFI_CONFIG,
  PUNJABI_CONFIG
} from '../src/musicEngine/genreEngine';
import type { MidiNoteEvent } from '../src/common/types';

function mkNote(time: number, midi: number): MidiNoteEvent {
  return {
    id: `n-${midi}-${time}`,
    time,
    duration: 0.25,
    midi,
    velocity: 0.7,
    pitch: 'C4'
  };
}

describe('genreEngine', () => {
  it('applyGroove is deterministic for same seed and notes', () => {
    const notes: MidiNoteEvent[] = [mkNote(0, 60), mkNote(0.5, 64), mkNote(1, 67)];
    const a = applyGroove(notes, LOFI_CONFIG, 'tok:t1:verse');
    const b = applyGroove(notes, LOFI_CONFIG, 'tok:t1:verse');
    expect(a.map((n) => n.time)).toEqual(b.map((n) => n.time));
  });

  it('applyGroove differs between lofi and punjabi swing', () => {
    const notes: MidiNoteEvent[] = [mkNote(0, 36), mkNote(0.125, 42)];
    const l = applyGroove(notes, LOFI_CONFIG, 'seed:x');
    const p = applyGroove(notes, PUNJABI_CONFIG, 'seed:x');
    expect(l[1]!.time).not.toBeCloseTo(p[1]!.time, 4);
  });
});
