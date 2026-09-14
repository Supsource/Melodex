import { describe, expect, it } from 'vitest';

import { resolveEditableClipNotes } from '../src/common/clipEditorNotes';
import { barsToTicks } from '../src/common/clips';
import {
  drumEditorRows,
  MIDI_PPQ,
  barsToTick,
  clipStart0,
  filterValidNotes,
  midiToY,
  pitchToNoteName,
  quantizeDurationTicksToGrid,
  quantizeStartTickToGrid,
  quantizeStartTimeToGridTicks,
  tickToBars,
  tickToX,
  xToTick,
  yToMidi
} from '../src/common/midiViewLayout';
import type { Clip, MidiNoteEvent, MusicProject, Pattern } from '../src/common/types';

describe('midiViewLayout', () => {
  it('pitchToNoteName matches sharp spelling', () => {
    expect(pitchToNoteName(60)).toBe('C4');
    expect(pitchToNoteName(66)).toBe('F#4');
  });

  it('adds extra drum rows for off-kit pitches instead of hiding them', () => {
    const rows = drumEditorRows([36, 60, 64, 36]);
    expect(rows.slice(0, 3).map((row) => row.pitch)).toEqual([36, 38, 42]);
    expect(rows.map((row) => row.pitch)).toContain(60);
    expect(rows.map((row) => row.pitch)).toContain(64);
    expect(rows.find((row) => row.pitch === 60)?.label).toBe('C4');
  });

  it('barsToTick and tickToBars round-trip at 4/4', () => {
    const b = 4;
    expect(barsToTick(1, b)).toBe(1 * b * MIDI_PPQ);
    expect(tickToBars(1920, b)).toBeCloseTo(1, 8);
  });

  it('quantizeStartTimeToGridTicks snaps to nearest grid step', () => {
    const beatsPerBar = 4;
    const snapBars = 0.25; // quarter-bar in 4/4 = quarter note
    const q = quantizeStartTimeToGridTicks(1.09, snapBars, beatsPerBar);
    expect(q).toBeCloseTo(1, 5);
    const q2 = quantizeStartTimeToGridTicks(1.13, snapBars, beatsPerBar);
    expect(q2).toBeCloseTo(1.25, 5);
  });

  it('quantizeStartTickToGrid snaps PPQ ticks', () => {
    const beatsPerBar = 4;
    const snapBars = 0.25;
    const gridTicks = snapBars * beatsPerBar * MIDI_PPQ;
    expect(quantizeStartTickToGrid(Math.round(1.09 * gridTicks), snapBars, beatsPerBar)).toBe(Math.round(1 * gridTicks));
  });

  it('quantizeDurationTicksToGrid enforces minimum grid length', () => {
    const beatsPerBar = 4;
    const snapBars = 0.25;
    expect(quantizeDurationTicksToGrid(10, snapBars, beatsPerBar)).toBeGreaterThanOrEqual(
      snapBars * beatsPerBar * MIDI_PPQ
    );
  });

  it('midiToY / yToMidi and tickToX / xToTick round-trip', () => {
    expect(yToMidi(midiToY(60))).toBe(60);
    expect(yToMidi(midiToY(0))).toBe(0);
    expect(yToMidi(midiToY(127))).toBe(127);
    const px = 200;
    expect(xToTick(tickToX(1920, px, 4), px, 4)).toBeCloseTo(1920, 5);
    expect(xToTick(tickToX(1440, px, 3), px, 3)).toBeCloseTo(1440, 5);
  });

  it('filterValidNotes keeps midi-only notes and fills a default channel', () => {
    const kept = filterValidNotes([
      {
        id: 'midi-only',
        midi: 64,
        startTick: 0,
        durationTicks: 240,
        velocity: 80
      } as MidiNoteEvent
    ]);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.pitch).toBe(64);
    expect(kept[0]?.channel).toBe(0);
  });

  it('filterValidNotes rewrites colliding note ids', () => {
    const kept = filterValidNotes(
      Array.from({ length: 6 }, (_, i) => ({
        id: '353245:chords-ai',
        pitch: 60 + i,
        startTick: i * 480,
        durationTicks: 240,
        velocity: 80,
        channel: 0
      }))
    );
    expect(new Set(kept.map((n) => n.id)).size).toBe(6);
  });

  it('resolveEditableClipNotes heals ticks and matches the audible count', () => {
    const clip = {
      id: 'clip-heal',
      trackId: 't',
      startBar: 5,
      lengthBars: 4,
      length: 4,
      section: 'verse',
      pattern: 'piano',
      notes: [
        {
          id: 'n_abs',
          pitch: 60,
          startTick: barsToTicks(4.5),
          durationTicks: barsToTicks(0.25),
          time: 4.5,
          duration: 0.25,
          velocity: 96,
          channel: 0
        }
      ],
      updatedAt: ''
    } as Clip;
    const resolved = resolveEditableClipNotes(clip, null, 4);
    expect(resolved).toHaveLength(1);
    expect(resolved[0]?.startTick).toBe(barsToTicks(0.5));
  });

  it('resolveEditableClipNotes counts pattern-bank notes when clip.notes is empty', () => {
    const bankNotes: MidiNoteEvent[] = [
      {
        id: 'bn1',
        pitch: 36,
        startTick: 0,
        durationTicks: 120,
        velocity: 100,
        channel: 9
      },
      {
        id: 'bn2',
        pitch: 42,
        startTick: 240,
        durationTicks: 120,
        velocity: 90,
        channel: 9
      }
    ];
    const pattern: Pattern = {
      id: 'pat-1',
      name: 'Hats',
      trackType: 'drums',
      lengthBars: 1,
      notes: bankNotes
    };
    const clip = {
      id: 'clip-pat',
      trackId: 't',
      startBar: 1,
      lengthBars: 1,
      length: 1,
      section: 'verse',
      pattern: 'drums',
      patternRef: 'pat-1',
      notes: [],
      updatedAt: ''
    } as Clip;
    const project = { patterns: [pattern] } as Pick<MusicProject, 'patterns'>;
    expect(clip.notes).toHaveLength(0);
    const resolved = resolveEditableClipNotes(clip, project, 4);
    expect(resolved).toHaveLength(2);
    const quantized = resolved.map((note) => ({
      ...note,
      startTick: quantizeStartTickToGrid(note.startTick, 0.25, 4),
      durationTicks: quantizeDurationTicksToGrid(note.durationTicks, 0.25, 4)
    }));
    expect(quantized).toHaveLength(2);
    expect(quantized[0]?.startTick).toBe(0);
  });

  it('clipStart0 is 0-based so chord tint matches the bar on the grid', () => {
    expect(clipStart0({ startBar: 5 })).toBe(4);
    expect(clipStart0({ startBar: 1 })).toBe(0);
  });
});
