import { describe, expect, it } from 'vitest';

import {
  MUSIC_PLAN_SCHEMA,
  parseMusicalIntentFromUnknown
} from '../src/services/musicPlan';

describe('musicalIntent from musicPlan', () => {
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
