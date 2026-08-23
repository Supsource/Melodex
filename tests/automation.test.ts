import { describe, expect, it } from 'vitest';

import {
  interpolateAutomation,
  sampleAutomationLane,
  defaultLane,
  volumeUnitToGain,
  filterUnitToHz
} from '../src/common/automation';

describe('automation', () => {
  it('interpolates linearly between points', () => {
    expect(interpolateAutomation([{ tick: 0, value: 0 }, { tick: 100, value: 1 }], 50, 'linear')).toBeCloseTo(0.5);
    expect(interpolateAutomation([{ tick: 0, value: 0 }, { tick: 100, value: 1 }], 50, 'step')).toBe(0);
  });

  it('samples a lane and maps volume/filter units', () => {
    const lane = defaultLane('tr1', 'volume');
    const samples = sampleAutomationLane(lane, 0, 480, 240);
    expect(samples.length).toBeGreaterThan(1);
    expect(volumeUnitToGain(0)).toBe(0);
    expect(volumeUnitToGain(1)).toBeGreaterThan(volumeUnitToGain(0.5));
    expect(filterUnitToHz(0)).toBeCloseTo(80, 0);
    expect(filterUnitToHz(1)).toBeCloseTo(12000, 0);
  });
});
