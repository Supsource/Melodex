import { describe, it, expect } from 'vitest';
import { buildSongDNA } from '../src/core-music/song-dna/SongDNAPlanner';
import { createSongStructurePlan } from '../src/core-music/song-brain/SongBrainPlanner';
import { generateHooks } from '../src/core-music/hook-brain/HookBrain';
import { MotifEngine, generateMotifStructurePlan } from '../src/core-music/motif-engine/MotifEngine';
import type { PhraseNote } from '../src/core-music/types/motif';

describe('Task 7 — MotifEngine Reusable Motifs & Transformations', () => {
  const sampleNotes: PhraseNote[] = [
    { pitch: 60, startBeat: 0, duration: 1, velocity: 0.8 },
    { pitch: 64, startBeat: 1, duration: 1, velocity: 0.8 },
    { pitch: 67, startBeat: 2, duration: 1, velocity: 0.8 },
    { pitch: 65, startBeat: 3, duration: 1, velocity: 0.8 },
  ];

  it('supports transpose transformation', () => {
    const engine = new MotifEngine();
    const transposed = engine.transpose(sampleNotes, 5);
    expect(transposed[0]?.pitch).toBe(65);
    expect(transposed[1]?.pitch).toBe(69);
  });

  it('supports invert transformation', () => {
    const engine = new MotifEngine();
    const inverted = engine.invert(sampleNotes, 60);
    expect(inverted[0]?.pitch).toBe(60);
    expect(inverted[1]?.pitch).toBe(56);
  });

  it('supports retrograde transformation', () => {
    const engine = new MotifEngine();
    const retrograde = engine.retrograde(sampleNotes);
    expect(retrograde[0]?.pitch).toBe(65);
    expect(retrograde[3]?.pitch).toBe(60);
  });

  it('supports rhythmic_variation transformation', () => {
    const engine = new MotifEngine();
    const rhythmic = engine.rhythmicVariation(sampleNotes, 1.5);
    expect(rhythmic[0]?.duration).toBe(1.5);
  });

  it('supports ornamentation transformation', () => {
    const engine = new MotifEngine();
    const ornamented = engine.ornamentation(sampleNotes, 'test-seed');
    expect(ornamented.length).toBeGreaterThanOrEqual(sampleNotes.length);
  });

  it('supports octave_displacement transformation', () => {
    const engine = new MotifEngine();
    const displaced = engine.octaveDisplacement(sampleNotes, 1);
    expect(displaced[0]?.pitch).toBe(72);
  });

  it('builds a thematic motif structure (A -> A -> B -> A\') instead of A -> C -> D -> F', () => {
    const dna = buildSongDNA({ seed: 42 });
    const structure = createSongStructurePlan(dna);
    const hooks = generateHooks({ seed: 42 });

    const plan = generateMotifStructurePlan(structure, hooks);

    expect(plan).toBeDefined();
    expect(plan.assignments.length).toBe(structure.sections.length);
    expect(plan.motifSequenceLabel).toBeDefined();

    // Verify all section assignments reuse existing hook IDs (mainHook, supportingHook, counterMelody)
    const validHookIds = [hooks.mainHook.id, hooks.supportingHook.id, hooks.counterMelody.id];
    for (const assignment of plan.assignments) {
      expect(validHookIds.includes(assignment.baseHookId)).toBe(true);
      expect(assignment.motifLabel).toBeDefined();
    }

    // Verify labels reflect thematic structure (e.g. A, A', B, A'')
    const labels = plan.assignments.map((a) => a.motifLabel);
    expect(labels.includes('A')).toBe(true);
  });
});
