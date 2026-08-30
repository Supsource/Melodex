import { describe, expect, it } from 'vitest';

import { applyPatchToIntent, interpretNaturalLanguage } from '../src/core-music/patch/PatchEngine';
import type { SectionIntent, SongIntent } from '../src/core-music/types/song';

function section(partial: Partial<SectionIntent> & Pick<SectionIntent, 'id' | 'type' | 'startBar'>): SectionIntent {
  return {
    index: 0,
    length: 8,
    energy: 0.4,
    density: 0.4,
    intensity: 0.4,
    harmonicTension: 0.2,
    dominantRole: 'release',
    transitionIn: null,
    transitionOut: null,
    ...partial
  };
}

function intent(): SongIntent {
  return {
    id: 'song',
    tempo: 100,
    key: 'C Major',
    tonic: 0,
    isMinor: false,
    scale: [0, 2, 4, 5, 7, 9, 11],
    timeSignature: [4, 4],
    emotionalArc: 'steady',
    sections: [
      section({ id: 'verse', type: 'verse', startBar: 1, index: 0 }),
      section({ id: 'chorus', type: 'chorus', startBar: 9, index: 1 })
    ],
    motifs: [],
    instrumentRoles: [
      {
        trackId: 't-melody',
        name: 'Lead',
        type: 'lead',
        gmProgram: 80,
        role: 'melody',
        octave: 5,
        densityMultiplier: 0.5
      }
    ],
    transitions: [],
    energyCurve: [],
    totalBars: 16,
    seed: 1,
    genre: 'lofi',
    mood: 'chill'
  };
}

describe('edit locality — make the chorus more energetic (PatchEngine, not Tansen)', () => {
  it('increases chorus energy/density and leaves verse + BPM + key unchanged', () => {
    const parsed = interpretNaturalLanguage('make the chorus more energetic');
    expect(parsed).not.toBeNull();
    expect(parsed!.patches.some((p) => p.type === 'section_patch' && p.sectionId === 'chorus')).toBe(true);

    const before = intent();
    const verseBefore = structuredClone(before.sections[0]);
    let after = before;
    for (const patch of parsed!.patches) {
      after = applyPatchToIntent(after, patch);
    }

    const verse = after.sections.find((s) => s.id === 'verse')!;
    const chorus = after.sections.find((s) => s.id === 'chorus')!;
    expect(JSON.stringify(verse)).toBe(JSON.stringify(verseBefore));
    expect(chorus.energy).toBeGreaterThan(before.sections[1]!.energy);
    expect(chorus.density).toBeGreaterThan(before.sections[1]!.density);
    expect(after.tempo).toBe(100);
    expect(after.key).toBe('C Major');
    expect(after.instrumentRoles[0]?.trackId).toBe('t-melody');
  });
});
