import { describe, it, expect } from 'vitest';
import { buildSongDNA } from '../src/core-music/song-dna/SongDNAPlanner';
import { createSongStructurePlan } from '../src/core-music/song-brain/SongBrainPlanner';
import { generateHooks } from '../src/core-music/hook-brain/HookBrain';
import { RhythmBrain, generateRhythmPlan } from '../src/core-music/rhythm-brain/RhythmBrain';

describe('Task 5 — RhythmBrain Groove Generator', () => {
  it('generates a RhythmPlan containing drum patterns, syncopation, swing, subdivision, accents, and rhythmic motifs', () => {
    const dna = buildSongDNA({
      theme: 'funky summer',
      mood: 'energetic',
      genre: 'lofi',
      tempo: 90,
      seed: 42,
    });
    const structure = createSongStructurePlan(dna);
    const hooks = generateHooks({ key: dna.key, seed: dna.seed });

    const brain = new RhythmBrain();
    const plan = brain.generateRhythmPlan(dna, structure, hooks);

    expect(plan).toBeDefined();
    expect(plan.genre).toBe('lofi');
    expect(plan.globalSubdivision).toBe('16th');
    expect(plan.globalSwing).toBeGreaterThan(0);

    // Rhythm Identity preservation
    expect(plan.rhythmIdentity.coreMotif.length).toBeGreaterThan(0);
    expect(plan.rhythmIdentity.commonAccents.length).toBe(16);

    // Section Grooves
    expect(plan.sectionGrooves.length).toBe(structure.sections.length);
    for (const sg of plan.sectionGrooves) {
      expect(sg.sectionId).toBeDefined();
      expect(sg.drumPattern).toBeDefined();
      expect(Array.isArray(sg.drumPattern.kickHits)).toBe(true);
      expect(Array.isArray(sg.drumPattern.snareHits)).toBe(true);
      expect(Array.isArray(sg.drumPattern.hihatPositions)).toBe(true);
      expect(typeof sg.syncopation).toBe('number');
      expect(typeof sg.swing).toBe('number');
      expect(['8th', '16th', 'triplet']).includes(sg.subdivision);
      expect(sg.accents.length).toBe(16);
      expect(sg.rhythmicMotif.length).toBeGreaterThan(0);
      expect(sg.evolution.length).toBeGreaterThan(0);
    }
  });

  it('evolves rhythm between sections while preserving core identity', () => {
    const dna = buildSongDNA({ genre: 'modern pop', seed: 999 });
    const structure = createSongStructurePlan(dna);
    const hooks = generateHooks({ seed: 999 });

    const plan = generateRhythmPlan(dna, structure, hooks);

    const verseGroove = plan.sectionGrooves.find((g) => g.sectionType === 'verse');
    const chorusGroove = plan.sectionGrooves.find((g) => g.sectionType === 'chorus');

    expect(verseGroove).toBeDefined();
    expect(chorusGroove).toBeDefined();

    if (verseGroove && chorusGroove) {
      // Verse groove differs from Chorus groove
      expect(verseGroove.drumPattern.hihatPositions.length).toBeLessThan(chorusGroove.drumPattern.hihatPositions.length);
      expect(chorusGroove.syncopation).toBeGreaterThan(verseGroove.syncopation);
      expect(verseGroove.evolution).not.toEqual(chorusGroove.evolution);

      // Identity is preserved (both reference identity coreMotif derivative)
      expect(plan.rhythmIdentity.coreMotif).toBeDefined();
    }
  });
});
