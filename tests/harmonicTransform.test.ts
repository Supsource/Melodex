import { describe, expect, it } from 'vitest';
import {
  SYMBOLIC_PROGRESSION_PRESETS,
  applySectionHarmonicTransforms,
  pickSymbolicPresetProgression,
  sectionTransformStrength
} from '../src/music/harmonicTransform';

describe('harmonicTransform', () => {
  it('caps symbolic presets per genre at ≤10 loops', () => {
    for (const [genre, presets] of Object.entries(SYMBOLIC_PROGRESSION_PRESETS)) {
      expect(presets.length, genre).toBeLessThanOrEqual(10);
    }
  });

  it('pickSymbolicPresetProgression is deterministic for fixed token', () => {
    const once = pickSymbolicPresetProgression('G', 'token-a', 'lofi');
    const repeat = pickSymbolicPresetProgression('G', 'token-a', 'lofi');
    expect(repeat).toEqual(once);
    expect(once.length).toBeGreaterThan(0);
    expect(once[0] ?? '').toMatch(/^G/);
  });

  it('sectionTransformStrength ranks chorus above intro', () => {
    expect(sectionTransformStrength('chorus')).toBeGreaterThan(sectionTransformStrength('intro'));
  });

  it('applySectionHarmonicTransforms is deterministic', () => {
    const base = ['Am7', 'Dm7', 'G7', 'Cmaj7'];
    const a = applySectionHarmonicTransforms({
      base,
      section: 'bridge',
      tonic: 'C',
      isMinor: false,
      seed: 'determinism-fixture'
    });
    const b = applySectionHarmonicTransforms({
      base,
      section: 'bridge',
      tonic: 'C',
      isMinor: false,
      seed: 'determinism-fixture'
    });
    expect(b.progression).toEqual(a.progression);
    expect(b.slotsPerBar).toBe(a.slotsPerBar);
  });

  it('respects allowTransforms: false', () => {
    const base = ['Fmaj7', 'Em7', 'Dm7', 'Cm7'];
    const r = applySectionHarmonicTransforms({
      base,
      section: 'chorus',
      tonic: 'F',
      isMinor: false,
      seed: 'locked',
      allowTransforms: false
    });
    expect(r.progression).toEqual(base);
    expect(r.slotsPerBar).toBe(1);
  });
});
