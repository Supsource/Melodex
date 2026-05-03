import { describe, expect, it } from 'vitest';
import {
  barEnergyCurve,
  barExpressiveEnergy,
  generateChordProgression,
  generateBass,
  transposeChordSymbol,
  voiceLead
} from '../src/music/productionMidi';

describe('productionMidi', () => {
  it('transposeChordSymbol handles slash chords', () => {
    expect(transposeChordSymbol('G/B', 2)).toBe('A/C#');
  });

  it('generateChordProgression transposes presets to tonic', () => {
    const p = generateChordProgression('D', true, 'test-seed-1', 'lofi');
    expect(p.length).toBeGreaterThan(0);
    expect(p[0]).toMatch(/^D/);
  });

  it('voiceLead keeps motion bounded when chaining', () => {
    const first = voiceLead(null, [60, 64, 67], 60, 'smooth');
    const second = voiceLead(first, [65, 69, 60], 62, 'smooth');
    expect(second.length).toBeGreaterThan(0);
    let cost = 0;
    const n = Math.min(first.length, second.length);
    for (let i = 0; i < n; i += 1) {
      cost += Math.abs((second[i] ?? 0) - (first[i] ?? 0));
    }
    expect(cost).toBeLessThan(80);
  });

  it('generateBass places root on beat 0', () => {
    const spec = generateBass(0, 36, 43, 35, 'verse', 0.9, 's', 'lofi');
    expect(spec.events.some((e) => e.beat === 0 && e.midi === 36)).toBe(true);
  });

  it('barExpressiveEnergy modulates layering on phrase closure', () => {
    const b3 = barExpressiveEnergy(3);
    const b0 = barExpressiveEnergy(0);
    expect(b3.velocityMul).toBeGreaterThan(0.4);
    expect(b3.layeringBias).toBeGreaterThan(b0.layeringBias);
    expect(barExpressiveEnergy(8).densityMul).toBeGreaterThan(0.5);
  });

  it('barEnergyCurve returns repeatable pattern', () => {
    expect(barEnergyCurve(0)).toBeLessThan(barEnergyCurve(4));
    expect(barEnergyCurve(16)).toBe(barEnergyCurve(8));
  });
});
