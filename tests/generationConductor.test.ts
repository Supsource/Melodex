import { describe, it, expect } from 'vitest';
import { GenerationConductor, runGenerationPipeline } from '../src/core-music/conductor/GenerationConductor';

describe('Task 10 — GenerationConductor Pipeline Orchestrator', () => {
  it('orchestrates all 9 brains in exact sequential order using structured data objects', () => {
    const conductor = new GenerationConductor();
    const result = conductor.executePipeline({
      theme: 'epic symphony of the future',
      mood: 'uplifting',
      genre: 'modern pop',
      tempo: 120,
      key: 'G Major',
      seed: 42,
    });

    expect(result).toBeDefined();

    // 1. SongDNA (Stage 1)
    expect(result.dna).toBeDefined();
    expect(result.dna.key).toBe('G Major');
    expect(result.dna.genre).toBe('modern pop');

    // 2. SongBrain (Stage 2)
    expect(result.structurePlan).toBeDefined();
    expect(result.structurePlan.sections.length).toBeGreaterThan(0);
    expect(result.structurePlan.immutable).toBe(true);

    // 3. HookBrain (Stage 3)
    expect(result.hookSet).toBeDefined();
    expect(result.hookSet.mainHook.id).toBe('main_hook');
    expect(result.hookSet.supportingHook.id).toBe('supporting_hook');
    expect(result.hookSet.counterMelody.id).toBe('counter_melody');

    // 4. HarmonyBrain (Stage 4)
    expect(result.harmonyPlan).toBeDefined();
    expect(result.harmonyPlan.sections.length).toBe(result.structurePlan.sections.length);

    // 5. RhythmBrain (Stage 5)
    expect(result.rhythmPlan).toBeDefined();
    expect(result.rhythmPlan.sectionGrooves.length).toBe(result.structurePlan.sections.length);

    // 6. ArrangementBrain (Stage 6)
    expect(result.arrangementTimeline).toBeDefined();
    expect(result.arrangementTimeline.sectionArrangements.length).toBe(result.structurePlan.sections.length);

    // 7. MotifEngine (Stage 7)
    expect(result.motifPlan).toBeDefined();
    expect(result.motifPlan.assignments.length).toBe(result.structurePlan.sections.length);

    // 8. PerformanceBrain (Stage 8)
    expect(result.performancePlan).toBeDefined();
    expect(result.performancePlan.length).toBeGreaterThan(0);

    // 9. ProductionBrain (Stage 9)
    expect(result.productionPlan).toBeDefined();
    expect(result.productionPlan.transitions.length).toBeGreaterThan(0);

    // 10. ProjectComposer / Generator (Stage 10)
    expect(result.song).toBeDefined();
    expect(result.song.tracks.length).toBeGreaterThan(0);
  });

  it('runGenerationPipeline helper function works cleanly end-to-end', () => {
    const result = runGenerationPipeline({ genre: 'lofi', seed: 777 });

    expect(result.dna.genre).toBe('lofi');
    expect(result.song.id).toBeDefined();
    expect(result.song.tracks.length).toBeGreaterThan(0);
  });
});
