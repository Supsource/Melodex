import { describe, expect, it } from 'vitest';

import {
  MUSIC_PLAN_SCHEMA,
  buildMusicalIntentFromPlan,
  parseMusicalIntentFromUnknown
} from '../src/services/musicPlan';

describe('musicalIntent from musicPlan', () => {
  it('parses expressive + voicingMotion into a single intent', () => {
    const plan = MUSIC_PLAN_SCHEMA.parse({
      tempo: 90,
      key: 'C minor',
      genre: 'lofi',
      mood: 'chill',
      structure: [{ section: 'verse', bars: 16 }],
      harmony: {
        progression: ['Cm7', 'Fm7'],
        rhythmPattern: 'syncopated',
        voicingMotion: 'smooth'
      },
      tracks: [
        { type: 'drums', density: 0.5 },
        { type: 'bass' },
        { type: 'chords', voicing: 'jazzy' },
        { type: 'melody', presence: 'medium' }
      ],
      expressive: {
        melodicContour: 'wave',
        melodicRole: 'hook',
        chordToneBias: 0.8,
        phraseLengthBars: 4,
        repetitionVsVariation: 0.7,
        dynamicArc: 'lift_to_chorus'
      }
    });

    const intent = buildMusicalIntentFromPlan(plan);
    expect(intent?.voicingMotion).toBe('smooth');
    expect(intent?.melodicRole).toBe('hook');
    expect(intent?.chordToneBias).toBe(0.8);
    expect(intent?.repetitionVsVariation).toBe(0.7);
  });

  it('parseMusicalIntentFromUnknown accepts partial objects', () => {
    const raw = { melodicContour: 'arch', chordToneBias: 0.5 } as unknown;
    const intent = parseMusicalIntentFromUnknown(raw);
    expect(intent?.melodicContour).toBe('arch');
    expect(intent?.chordToneBias).toBe(0.5);
  });

  it('parseMusicalIntentFromUnknown rejects invalid enums', () => {
    expect(parseMusicalIntentFromUnknown({ melodicContour: 'invalid' } as unknown)).toBeUndefined();
  });
});
