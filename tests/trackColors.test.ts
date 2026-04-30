import { describe, expect, it } from 'vitest';

import { TRACK_COLORS, trackColorFor } from '../src/common/trackColors';

describe('trackColors', () => {
  it('returns deterministic color for known track types', () => {
    expect(trackColorFor('drums')).toBe(TRACK_COLORS.drums);
    expect(trackColorFor('bass')).toBe(TRACK_COLORS.bass);
    expect(trackColorFor('pads')).toBe(TRACK_COLORS.pads);
  });

  it('keeps related families visually grouped', () => {
    expect(TRACK_COLORS.lead).toBe(TRACK_COLORS.vocals);
    expect(TRACK_COLORS.piano).toBe(TRACK_COLORS.organ);
  });
});
