import { describe, it, expect } from 'vitest';
import { buildSongDNA } from '../src/core-music/song-dna/SongDNAPlanner';
import { createSongStructurePlan } from '../src/core-music/song-brain/SongBrainPlanner';
import { ProductionBrain, generateProductionPlan } from '../src/core-music/production-brain/ProductionBrain';

describe('Task 9 — ProductionBrain Transition & Production Generator', () => {
  it('consumes SongStructurePlan to produce ProductionPlan', () => {
    const dna = buildSongDNA({ theme: 'electronic drop', seed: 42 });
    const structure = createSongStructurePlan(dna);

    const brain = new ProductionBrain();
    const plan = brain.generateProductionPlan(structure, dna);

    expect(plan).toBeDefined();
    expect(plan.transitions.length).toBe(structure.transitions.length);
    expect(plan.totalElementsCount).toBeGreaterThan(0);
    expect(typeof plan.hasSilenceBeforeDrop).toBe('boolean');

    for (const trans of plan.transitions) {
      expect(trans.id).toBeDefined();
      expect(trans.boundaryBar).toBeGreaterThan(0);
      expect(trans.elements.length).toBeGreaterThan(0);

      for (const elem of trans.elements) {
        expect([
          'riser', 'reverse_crash', 'fill', 'automation',
          'impact', 'filter_sweep', 'silence_before_drop', 'cymbal_swell'
        ]).includes(elem.type);
        expect(elem.startBar).toBeGreaterThan(0);
        expect(elem.durationBars).toBeGreaterThan(0);
      }
    }
  });

  it('plans production elements structurally (risers, silence before drop, impacts, swells, sweeps, fills)', () => {
    const dna = buildSongDNA({ seed: 777 });
    const structure = createSongStructurePlan(dna);
    const plan = generateProductionPlan(structure, dna);

    const chorusTrans = plan.transitions.find((t) => {
      const sec = structure.sections.find((s) => s.id === t.toSectionId);
      return sec?.type === 'chorus' || sec?.type === 'drop';
    });

    expect(chorusTrans).toBeDefined();
    if (chorusTrans) {
      const types = chorusTrans.elements.map((e) => e.type);
      expect(types.includes('silence_before_drop')).toBe(true);
      expect(types.includes('riser')).toBe(true);
      expect(types.includes('impact')).toBe(true);
      expect(types.includes('filter_sweep')).toBe(true);
      expect(types.includes('reverse_crash')).toBe(true);
    }
  });
});
