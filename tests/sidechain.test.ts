import { describe, expect, it } from 'vitest';

import { duckingGainAt, defaultKickSidechain } from '../src/common/sidechain';

describe('sidechain', () => {
  it('ducks after a hit then recovers', () => {
    const route = defaultKickSidechain('kick', 'bass');
    const hits = [{ timeSeconds: 0 }];
    expect(duckingGainAt(-0.1, hits, route)).toBe(1);
    const ducked = duckingGainAt(0.012, hits, route);
    expect(ducked).toBeLessThan(0.7);
    const recovered = duckingGainAt(1.5, hits, route);
    expect(recovered).toBeGreaterThan(0.9);
  });
});
