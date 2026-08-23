import { describe, expect, it } from 'vitest';

import { clampSendLevel, defaultAuxBuses, normalizeTrackSends } from '../src/common/mixerSends';

describe('mixerSends', () => {
  it('normalizes missing sends to default buses', () => {
    const buses = defaultAuxBuses();
    const sends = normalizeTrackSends([{ busId: buses[0]!.id, level: 2 }], buses);
    expect(sends).toHaveLength(2);
    expect(sends[0]?.level).toBe(1);
    expect(sends[1]?.level).toBe(0);
    expect(clampSendLevel(-1)).toBe(0);
  });
});
