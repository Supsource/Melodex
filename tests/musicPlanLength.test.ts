import { describe, expect, it } from 'vitest';

import {
  barsForDurationMinutesFourFour,
  scaleStructureToTargetBars,
  structureBarSum
} from '../src/services/musicPlan';

describe('musicPlan length scaling', () => {
  it('maps ~3 minutes at 85 BPM to ~64 bars in 4/4', () => {
    expect(barsForDurationMinutesFourFour(85, 3)).toBe(64);
  });

  it('hits an exact scaled bar budget', () => {
    const scaled = scaleStructureToTargetBars(
      [
        { section: 'intro', bars: 6 },
        { section: 'verse', bars: 8 },
        { section: 'chorus', bars: 8 },
        { section: 'outro', bars: 6 }
      ],
      64
    );
    expect(structureBarSum(scaled)).toBe(64);
    expect(scaled.every((e) => e.bars >= 2)).toBe(true);
  });
});
