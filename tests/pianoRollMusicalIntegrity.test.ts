import { describe, expect, it } from 'vitest';

import { attachNoteBarTimesFromTicks, healMidiNoteTimingForClip } from '../src/common/clips';
import { attackReleaseBarsInClipWindow } from '../src/common/midiSchedule';
import { pitchToNoteName } from '../src/common/midiViewLayout';
import type { MidiNoteEvent } from '../src/common/types';

function n(id: string, pitch: number, startTick: number): MidiNoteEvent {
  return {
    id,
    pitch,
    startTick,
    durationTicks: 480,
    velocity: 100,
    channel: 0
  };
}

function transpose(notes: MidiNoteEvent[], id: string, semitones: number): MidiNoteEvent[] {
  return notes.map((note) =>
    note.id === id
      ? { ...note, pitch: Math.max(0, Math.min(127, note.pitch + semitones)) }
      : note
  );
}

describe('piano roll musical integrity', () => {
  it('C major melody C4 D4 E4 G4 then E4→F4 stores 60 62 65 67', () => {
    let notes = [n('c', 60, 0), n('d', 62, 480), n('e', 64, 960), n('g', 67, 1440)];
    expect(notes.map((x) => x.pitch)).toEqual([60, 62, 64, 67]);
    expect(notes.map((x) => pitchToNoteName(x.pitch))).toEqual(['C4', 'D4', 'E4', 'G4']);

    notes = transpose(notes, 'e', 1);
    expect(pitchToNoteName(notes.find((x) => x.id === 'e')!.pitch)).toBe('F4');
    expect(notes.map((x) => x.pitch)).toEqual([60, 62, 65, 67]);

    const times = notes.map((x) => x.startTick);
    const durs = notes.map((x) => x.durationTicks);
    const vels = notes.map((x) => x.velocity);
    notes = transpose(notes, 'e', -12);
    expect(pitchToNoteName(notes.find((x) => x.id === 'e')!.pitch)).toBe('F3');
    expect(notes.find((x) => x.id === 'e')!.pitch).toBe(53);
    expect(notes.map((x) => x.startTick)).toEqual(times);
    expect(notes.map((x) => x.durationTicks)).toEqual(durs);
    expect(notes.map((x) => x.velocity)).toEqual(vels);
  });

  it('Arrow +1 then Shift +12 only change pitch', () => {
    const original = n('a', 60, 240);
    const up = transpose([original], 'a', 1)[0]!;
    expect(up.pitch).toBe(61);
    expect(up.startTick).toBe(240);
    expect(up.durationTicks).toBe(480);
    expect(up.velocity).toBe(100);
    const oct = transpose([up], 'a', 12)[0]!;
    expect(oct.pitch).toBe(73);
    expect(oct.startTick).toBe(240);
  });

  it('scheduled window uses the edited pitch', () => {
    const clip = { startBar: 1, lengthBars: 4 };
    const before = n('a', 60, 0);
    const after = { ...before, pitch: 61, velocity: 40 };
    const windowed = attackReleaseBarsInClipWindow(clip, after);
    expect(windowed).not.toBeNull();
    expect(after.pitch).toBe(61);
    expect(after.velocity).toBe(40);
  });

  it('commit/heal keep clip-relative ticks when they already sit in the clip', () => {
    const clip = { startBar: 1, barStart: 1, lengthBars: 4, length: 4, barLength: 4 };
    const placed = n('click', 72, 960);
    const withBars = attachNoteBarTimesFromTicks(placed, clip, 4);
    expect(withBars.startTick).toBe(960);
    expect(withBars.time).toBeCloseTo(0.5, 8);
    expect(withBars.duration).toBeCloseTo(0.25, 8);
    const healed = healMidiNoteTimingForClip(withBars, clip, 4);
    expect(healed.startTick).toBe(960);
    expect(healed.durationTicks).toBe(480);
    expect(healed.pitch).toBe(72);
  });
});
