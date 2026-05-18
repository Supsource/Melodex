import { describe, expect, it } from 'vitest';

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

  it('forces AI primary lead on verse/chorus even when stochastic rules would mute', () => {
    let silentSeed = '';
    for (let i = 0; i < 250; i += 1) {
      const s = `parity-seed-${i}`;
      if (!shouldTrackPlay('lead', 'chorus', s)) {
        silentSeed = s;
        break;
      }
    }
    expect(silentSeed).not.toBe('');
    expect(
      shouldTrackPlay('lead', 'chorus', silentSeed, {
        aiMusicPlanApplied: true,
        primaryMelody: true
      })
    ).toBe(true);
  });
});
