import { describe, expect, it } from 'vitest';

import { applyDropouts } from '../src/services/dropoutEngine';
import { shouldTrackPlay } from '../src/services/arrangementActivity';
import { resolveTrackContinuityTier } from '../src/musicEngine/trackContinuity';

describe('trackContinuity', () => {
  it('resolveTrackContinuityTier maps bass/sub_bass/pads/piano as foundation', () => {
    expect(resolveTrackContinuityTier({ type: 'sub_bass' })).toBe('foundation');
    expect(resolveTrackContinuityTier({ type: 'pads' })).toBe('foundation');
    expect(resolveTrackContinuityTier({ type: 'electric_piano' })).toBe('foundation');
  });

  it('explicit continuityTier overrides type', () => {
    expect(
      resolveTrackContinuityTier({ type: 'piano', continuityTier: 'lead' })
    ).toBe('lead');
  });

  it('shouldTrackPlay keeps foundation in verse/chorus for any seed string', () => {
    expect(shouldTrackPlay('sub_bass', 'verse', 'a')).toBe(true);
    expect(shouldTrackPlay('pads', 'chorus', 'z')).toBe(true);
    expect(shouldTrackPlay('electric_piano', 'verse', 'rnd')).toBe(true);
    expect(shouldTrackPlay('bass', 'bridge', '')).toBe(true);
  });

  it('applyDropouts does not gouge foundations or groove tracks', () => {
    const notes = Array.from({ length: 40 }, (_, i) => ({
      id: String(i),
      pitch: 'C4',
      midi: 60,
      time: i * 0.25,
      duration: 0.18,
      velocity: 0.8
    }));
    expect(applyDropouts(notes, 'verse', 'dense', 'sub_bass').length).toBe(notes.length);
    expect(applyDropouts(notes, 'verse', 'dense', 'drums').length).toBe(notes.length);
  });
});
