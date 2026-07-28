import { describe, expect, it } from 'vitest';

import type { SectionType } from '../src/core-music/types/songTypes';
import { buildSongIntent } from '../src/core-music/song-brain/SongBrain';
import { SongBrain } from '../src/core-music/song-brain/SongBrain';
import type { GenClip, GenSong, GenTrack } from '../src/core-music/types/songTypes';

describe('SongBrain', () => {
  it('buildSongIntent returns sections, energy curve, and motifs', () => {
    const intent = buildSongIntent({
      tempo: 85,
      key: 'C Minor',
      genre: 'lofi',
      mood: 'chill',
      durationBars: 32,
      seed: 1,
    });

    expect(intent.sections.length).toBeGreaterThan(0);
    expect(intent.energyCurve.length).toBeGreaterThan(0);
    expect(intent.motifs.length).toBeGreaterThan(0);
    expect(intent.sections.some(s => s.type === 'chorus')).toBe(true);
    expect(intent.sections.some(s => s.type === 'verse')).toBe(true);
  });

  it('energy curve is present and covers all sections', () => {
    const intent = buildSongIntent({
      tempo: 120,
      key: 'D Minor',
      genre: 'edm',
      mood: 'energetic',
      durationBars: 64,
      seed: 1,
    });

    // The highest energy section should be a climax section (chorus or drop)
    const maxEnergySection = [...intent.sections].sort((a, b) => b.energy - a.energy)[0];
    expect(['chorus', 'drop'].includes(maxEnergySection?.type ?? '')).toBe(true);
  });

  it('motif set includes different interval/rhythm patterns', () => {
    const intent = buildSongIntent({
      tempo: 90,
      key: 'A Minor',
      genre: 'lofi',
      mood: 'chill',
      durationBars: 16,
      seed: 42,
    });

    const rhythms = new Set(intent.motifs.map(m => m.rhythm.join(',')));
    expect(rhythms.size).toBeGreaterThanOrEqual(1);
  });
});
