import { describe, expect, it } from 'vitest';

import { normalizedMidiSignature } from '../src/common/midiSignatures';
import { PPQ, type MidiNoteEvent } from '../src/common/types';

function note(pitch: number, startTick: number, durationTicks: number, channel = 0): MidiNoteEvent {
  return {
    id: 'n',
    pitch,
    startTick,
    durationTicks,
    velocity: 100,
    channel
  };
}

describe('midiSignatures', () => {
  it('is invariant to transposition for melodic clips', () => {
    const original = [note(60, 0, 480), note(64, 480, 480), note(67, 960, 480)];
    const transposed = [note(72, 0, 480), note(76, 480, 480), note(79, 960, 480)];
    expect(normalizedMidiSignature(original)).toBe(normalizedMidiSignature(transposed));
  });

  it('is invariant to global time shift', () => {
    const shifted = [note(60, 1920, 480), note(64, 2400, 480)];
    const base = [note(60, 0, 480), note(64, 480, 480)];
    expect(normalizedMidiSignature(shifted)).toBe(normalizedMidiSignature(base));
  });

  it('keeps drum pitches absolute', () => {
    const drums = [note(36, 0, PPQ, 9), note(38, PPQ * 2, PPQ, 9)];
    const signature = normalizedMidiSignature(drums);
    expect(signature).toContain('36:');
    expect(signature).toContain('38:');
  });

  it('detects materially different patterns', () => {
    const left = [note(60, 0, 480), note(64, 480, 480)];
    const right = [note(60, 0, 480), note(65, 480, 480)];
    expect(normalizedMidiSignature(left)).not.toBe(normalizedMidiSignature(right));
  });
});
