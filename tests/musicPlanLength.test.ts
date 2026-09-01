import { describe, expect, it } from 'vitest';

import type { MusicAction } from '../src/common/types';
import {
  barsForDurationMinutesFourFour,
  scaleStructureToTargetBars,
  structureBarSum,
  validateAndExpandMusicPlansActions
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

  it('does not stretch structure when durationMinutes is omitted', () => {
    const actions: MusicAction[] = [{
      type: 'create_song',
      parameters: {
        musicPlan: {
          tempo: 90,
          key: 'C Major',
          genre: 'cinematic',
          mood: 'emotional',
          structure: [
            { section: 'intro', bars: 4 },
            { section: 'verse', bars: 8 },
            { section: 'chorus', bars: 16 }
          ],
          harmony: {
            progression: ['Dm', 'Bb', 'F', 'C'],
            rhythmPattern: 'on-the-beat'
          },
          tracks: [
            { type: 'drums' },
            { type: 'bass' },
            { type: 'chords' },
            { type: 'melody' }
          ]
        }
      }
    }];

    validateAndExpandMusicPlansActions(actions);
    const plan = actions[0]?.parameters.musicPlan as { structure: Array<{ bars: number }> };
    expect(plan.structure.map((entry) => entry.bars)).toEqual([4, 8, 16]);
    expect(actions[0]?.parameters.lengthBars).toBe(28);
  });
});
