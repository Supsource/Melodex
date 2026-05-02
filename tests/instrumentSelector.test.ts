import { describe, expect, it } from 'vitest';

import { getGmMelodicEntry } from '@common/instruments';
import {
  applyGmCatalogToTrackPlans,
  selectInstrumentsForPrompt
} from '../src/composition/instrumentSelector';

function expectValidGmEntries(entries: ReturnType<typeof selectInstrumentsForPrompt>): void {
  expect(entries.length).toBeGreaterThan(0);
  for (const e of entries) {
    expect(e.gmProgram).toBeGreaterThanOrEqual(0);
    expect(e.gmProgram).toBeLessThanOrEqual(127);
    expect(getGmMelodicEntry(e.gmProgram)?.id).toBe(e.id);
  }
}

describe('selectInstrumentsForPrompt', () => {
  it('lo-fi chill at slow tempo favors piano 0, Rhodes 4, electric bass 33, string ensemble 48', () => {
    const picks = selectInstrumentsForPrompt('lofi', 'chill', 82);
    expectValidGmEntries(picks);
    const programs = new Set(picks.map((p) => p.gmProgram));
    expect(programs.has(0)).toBe(true);
    expect(programs.has(4)).toBe(true);
    expect(programs.has(33)).toBe(true);
    expect(programs.has(48)).toBe(true);
  });

  it('cinematic orchestral includes strings, choir, brass, timpani', () => {
    const picks = selectInstrumentsForPrompt('cinematic orchestral', 'focused', 100);
    expectValidGmEntries(picks);
    const programs = picks.map((p) => p.gmProgram);
    expect(programs).toContain(52);
    expect(programs).toContain(47);
    expect(programs.some((n) => n >= 40 && n <= 43)).toBe(true);
    expect(programs.some((n) => n >= 56 && n <= 61)).toBe(true);
  });

  it('edm uses saw leads and synth bass', () => {
    const picks = selectInstrumentsForPrompt('edm', 'energetic', 128);
    expectValidGmEntries(picks);
    expect(picks.some((e) => e.gmProgram === 81 || e.gmProgram === 82)).toBe(true);
    expect(picks.some((e) => e.family === 'Bass')).toBe(true);
  });

  it('jazz includes acoustic grand and upright-style bass program', () => {
    const picks = selectInstrumentsForPrompt('jazz', 'chill', 96);
    expectValidGmEntries(picks);
    expect(picks.map((p) => p.gmProgram)).toContain(0);
    expect(picks.map((p) => p.gmProgram)).toContain(32);
  });

  it('hip-hop includes Rhodes-like and 808-style programs', () => {
    const picks = selectInstrumentsForPrompt('hiphop', 'focused', 90);
    expectValidGmEntries(picks);
    const programs = new Set(picks.map((p) => p.gmProgram));
    expect(programs.has(4)).toBe(true);
    expect(programs.has(38)).toBe(true);
  });

  it('applyGmCatalogToTrackPlans sets gmProgram 0 and drum pitch range for rhythm tracks', () => {
    const plans = applyGmCatalogToTrackPlans(
      [
        {
          id: '1',
          name: 'Drums',
          type: 'drums',
          layer: 'rhythm',
          instrumentId: 'drum_lofi',
          volume: -3,
          pan: 0,
          sections: ['verse'],
          density: 0.7,
          intensity: 0.8,
          midiRange: [36, 38]
        }
      ],
      'lofi',
      'chill',
      90
    );
    expect(plans).toHaveLength(1);
    const p = plans[0]!;
    expect(p.gmProgram).toBe(0);
    expect(p.midiRange[0]).toBe(35);
    expect(p.midiRange[1]).toBe(81);
  });
});
