import { describe, expect, it } from 'vitest';

import {
  GM_DRUM_CHANNEL_ENTRY,
  GM_MELODIC_INSTRUMENTS,
  getGmMelodicEntry,
  getInstrumentsByFamily,
  resolveSf3MelodicProgram
} from '@common/instruments';
import { defaultInstrumentForTrackType } from '@common/audio';
import { getInstrumentDefinition } from '../src/audio/instruments/instrumentRegistry';

describe('GM melodic instrument catalog', () => {
  it('has exactly 128 programs with unique gmProgram 0–127', () => {
    expect(GM_MELODIC_INSTRUMENTS).toHaveLength(128);
    const seen = new Set<number>();
    for (const entry of GM_MELODIC_INSTRUMENTS) {
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.gmProgram).toBeGreaterThanOrEqual(0);
      expect(entry.gmProgram).toBeLessThanOrEqual(127);
      expect(entry.sf3PresetNumber).toBe(entry.gmProgram);
      expect(seen.has(entry.gmProgram)).toBe(false);
      seen.add(entry.gmProgram);
    }
    expect(seen.size).toBe(128);
  });

  it('indexes match gmProgram order', () => {
    GM_MELODIC_INSTRUMENTS.forEach((entry, index) => {
      expect(entry.gmProgram).toBe(index);
    });
  });

  it('getGmMelodicEntry and resolveSf3MelodicProgram round-trip', () => {
    expect(getGmMelodicEntry(4)?.name).toBe('Electric Piano 1');
    expect(resolveSf3MelodicProgram(4)).toBe(4);
    expect(resolveSf3MelodicProgram(-1)).toBe(0);
    expect(resolveSf3MelodicProgram(999)).toBe(127);
  });
});

describe('getInstrumentsByFamily', () => {
  it('returns piano family entries', () => {
    const pianos = getInstrumentsByFamily('Piano');
    expect(pianos).toHaveLength(8);
    expect(pianos.every((e) => e.family === 'Piano')).toBe(true);
    expect(pianos[0]?.gmProgram).toBe(0);
  });

  it('returns empty array for unknown family', () => {
    expect(getInstrumentsByFamily('NotAFamily')).toEqual([]);
  });
});

describe('GM drum channel entry', () => {
  it('uses MIDI channel 10 (0-based 9) and percussion', () => {
    expect(GM_DRUM_CHANNEL_ENTRY.midiChannelZeroBased).toBe(9);
    expect(GM_DRUM_CHANNEL_ENTRY.isPercussion).toBe(true);
    expect(GM_DRUM_CHANNEL_ENTRY.gmProgram).toBe(0);
    expect(GM_DRUM_CHANNEL_ENTRY.sf3PresetNumber).toBe(0);
    expect(GM_DRUM_CHANNEL_ENTRY.minNote).toBeLessThanOrEqual(35);
    expect(GM_DRUM_CHANNEL_ENTRY.maxNote).toBeGreaterThanOrEqual(81);
  });
});

describe('FX / pad instruments used on FX tracks', () => {
  it('maps fx_pad, tapePad, and fx_riser to an audible GM pad, not rain (96)', () => {
    expect(getInstrumentDefinition('fx_pad')?.programNumber).toBe(89);
    expect(getInstrumentDefinition('tapePad')?.programNumber).toBe(89);
    expect(getInstrumentDefinition('fx_riser')?.programNumber).toBe(89);
    expect(getInstrumentDefinition('fx_pad')?.category).toBe('pads');
    expect(defaultInstrumentForTrackType('fx')).toBe('fx_pad');
  });
});
