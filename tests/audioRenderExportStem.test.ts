import { describe, expect, it } from 'vitest';

import { exportStemFileBase, transportTimeToSeconds } from '../src/common/audioRender';

describe('exportStemFileBase', () => {
  it('builds sanitized project_track base', () => {
    expect(exportStemFileBase('My Song!', 'Kick #1')).toBe('my-song_kick-1');
  });
});

describe('transportTimeToSeconds', () => {
  it('maps 2.5 bars at 85 BPM to sample 311294 at 44.1 kHz', () => {
    const seconds = transportTimeToSeconds('2:2:0', 85);
    expect(Math.round(seconds * 44_100)).toBe(311294);
  });
});
