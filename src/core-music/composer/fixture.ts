import type { ComposerScore } from './types';

/** Deterministic 8-bar verse cell used for A/B and round-trip tests. */
export const SIMPLE_FIXTURE_SECTION_ID = 'ai-verse-0';

export const SIMPLE_COMPOSER_SCORE: ComposerScore = {
  version: 1,
  tempo: 82,
  key: 'G minor',
  sections: [
    {
      id: SIMPLE_FIXTURE_SECTION_ID,
      name: 'verse',
      order: 0,
      tracks: {
        chords: {
          notation: '[g3,bb3,d4]:4 [eb3,g3,bb3]:4',
          bars: 2,
        },
        bass: {
          notation: 'g2:4 d2:4',
          bars: 2,
        },
        melody: {
          notation: 'g4 bb4 d5 c5',
          bars: 2,
        },
        drums: {
          notation: 'bd:2 sd:2 bd:2 hh:2',
          bars: 2,
        },
      },
    },
  ],
};

export function composerScoreForSections(
  ids: Array<{ id: string; name: 'verse' | 'chorus'; order: number; melody: string }>,
): ComposerScore {
  return {
    version: 1,
    tempo: 90,
    key: 'G minor',
    sections: ids.map((entry) => ({
      id: entry.id,
      name: entry.name,
      order: entry.order,
      tracks: {
        melody: {
          notation: entry.melody,
          bars: 2,
        },
      },
    })),
  };
}
