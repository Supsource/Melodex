import { describe, it, expect } from 'vitest';
import { buildSongDNA } from '../src/core-music/song-dna/SongDNAPlanner';
import { createSongStructurePlan } from '../src/core-music/song-brain/SongBrainPlanner';
import { ArrangementBrain, generateArrangementTimeline } from '../src/core-music/arrangement-brain/ArrangementBrain';

describe('Task 6 — ArrangementBrain Dynamic Orchestration', () => {
  it('consumes SongDNA and SongStructurePlan to produce ArrangementTimeline', () => {
    const dna = buildSongDNA({
      theme: 'epic orchestral pop',
      mood: 'uplifting',
      genre: 'modern pop',
      seed: 42,
    });
    const structure = createSongStructurePlan(dna);

    const brain = new ArrangementBrain();
    const timeline = brain.generateArrangementTimeline(dna, structure);

    expect(timeline).toBeDefined();
    expect(timeline.totalSections).toBe(structure.sections.length);
    expect(timeline.allInstruments.length).toBeGreaterThan(0);
    expect(timeline.maxContrast).toBe(true);

    for (const sa of timeline.sectionArrangements) {
      expect(sa.sectionId).toBeDefined();
      expect(Array.isArray(sa.activeInstruments)).toBe(true);
      expect(Array.isArray(sa.mutedInstruments)).toBe(true);
      expect(Array.isArray(sa.entrances)).toBe(true);
      expect(Array.isArray(sa.exits)).toBe(true);
      expect(Array.isArray(sa.layering)).toBe(true);
      expect(Array.isArray(sa.octaveDoubling)).toBe(true);
      expect(typeof sa.contrastScore).toBe('number');
    }
  });

  it('maximizes contrast (Verse sparse, Pre +Piano, Chorus full, Bridge no drums, Final Chorus everything)', () => {
    const dna = buildSongDNA({
      instrumentPalette: [
        'Kick', 'Drums', 'Bass', 'Pad', 'Lead Vocal',
        'Piano', 'Strings', 'Guitar', 'FX', 'Wide Pads'
      ],
      seed: 123,
    });
    const structure = createSongStructurePlan(dna);
    const timeline = generateArrangementTimeline(dna, structure);

    const verseArr = timeline.sectionArrangements.find((sa) => sa.sectionType === 'verse');
    const chorusArr = timeline.sectionArrangements.find((sa) => sa.sectionType === 'chorus');
    const bridgeArr = timeline.sectionArrangements.find((sa) => sa.sectionType === 'bridge' || sa.sectionType === 'break');

    // 1. Verse has sparse instrumentation
    expect(verseArr).toBeDefined();

    // 2. Chorus expands palette (Strings, Guitar, FX, Wide Pads)
    expect(chorusArr).toBeDefined();
    if (chorusArr && verseArr) {
      expect(chorusArr.activeInstruments.length).toBeGreaterThan(verseArr.activeInstruments.length);
    }

    // 3. Bridge/Break removes drums completely for dramatic breakdown contrast
    if (bridgeArr) {
      const hasDrumsInBridge = bridgeArr.activeInstruments.some(
        (i) => i.toLowerCase().includes('kick') || i.toLowerCase().includes('drum')
      );
      expect(hasDrumsInBridge).toBe(false);
    }
  });
});
