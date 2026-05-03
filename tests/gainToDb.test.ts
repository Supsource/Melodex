import { describe, expect, it } from 'vitest';
import { dbToGain, gainToDb } from '@common/audioRender';

describe('gainToDb / dbToGain', () => {
  it('round-trips around 0 dB', () => {
    expect(gainToDb(dbToGain(0))).toBeCloseTo(0, 5);
  });

  it('maps gain 0.1 to ~-20 dB', () => {
    expect(gainToDb(0.1)).toBeCloseTo(-20, 5);
  });

  it('clamps tiny linear to floor dB', () => {
    expect(gainToDb(0)).toBeLessThan(-90);
  });
});
