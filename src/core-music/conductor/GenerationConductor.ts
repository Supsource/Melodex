import { buildSongDNA } from '../song-dna/SongDNAPlanner';
import { SongBrain } from '../song-brain/SongBrainPlanner';
import { HookBrain } from '../hook-brain/HookBrain';
import { HarmonyBrain } from '../harmony-brain/HarmonyBrain';
import { RhythmBrain } from '../rhythm-brain/RhythmBrain';
import { ArrangementBrain } from '../arrangement-brain/ArrangementBrain';
import { MotifEngine } from '../motif-engine/MotifEngine';
import { PerformanceBrain } from '../performance-brain/PerformanceBrain';
import { ProductionBrain } from '../production-brain/ProductionBrain';
import { generateSongFromIntent } from '../generator/SongGenerator';
import { buildSongIntent } from '../song-brain/SongBrain';

import type { SongDNA, SongDNAPlanningInput } from '../types/songDNA';
import type { SongStructurePlan } from '../types/structurePlan';
import type { HookSet } from '../types/hook';
import type { HarmonyPlan } from '../types/harmonyPlan';
import type { RhythmPlan } from '../types/rhythmPlan';
import type { ArrangementTimeline } from '../types/arrangementTimeline';
import type { MotifStructurePlan } from '../types/motifEngine';
import type { PerformedNote } from '../types/performance';
import type { ProductionPlan } from '../types/production';
import type { GenSong, SongIntent } from '../types';

export interface GenerationConductorResult {
  dna: SongDNA;
  structurePlan: SongStructurePlan;
  hookSet: HookSet;
  harmonyPlan: HarmonyPlan;
  rhythmPlan: RhythmPlan;
  arrangementTimeline: ArrangementTimeline;
  motifPlan: MotifStructurePlan;
  performancePlan: PerformedNote[];
  productionPlan: ProductionPlan;
  song: GenSong;
}

export class GenerationConductor {
  /**
   * The Conductor owns execution order and dependency management across all AI brains.
   *
   * Sequential Pipeline:
   * SongDNA -> SongBrain -> HookBrain -> HarmonyBrain -> RhythmBrain ->
   * ArrangementBrain -> MotifEngine -> PerformanceBrain -> ProductionBrain -> ProjectComposer
   *
   * Each brain has one single responsibility and communicates strictly through
   * immutable structured data objects. No brain directly manipulates another brain's internal state.
   */
  public executePipeline(input: SongDNAPlanningInput = {}): GenerationConductorResult {
    // Stage 1: Master Blueprint Planning (SongDNA)
    const dna = buildSongDNA(input);

    // Stage 2: Architectural Structure Planning (SongBrain)
    const songBrain = new SongBrain();
    const structurePlan = songBrain.planStructure(dna);

    // Stage 3: Reusable Motif Generation (HookBrain)
    const hookBrain = new HookBrain();
    const hookSet = hookBrain.generateHooks({
      key: dna.key,
      genre: dna.genre,
      tempo: dna.tempo,
      seed: dna.seed,
    });

    // Stage 4: Harmonic Progression & Voice-Leading Planning (HarmonyBrain)
    const harmonyBrain = new HarmonyBrain();
    const harmonyPlan = harmonyBrain.generateHarmonyPlan(dna, structurePlan, hookSet);

    // Stage 5: Rhythm & Groove Evolution Planning (RhythmBrain)
    const rhythmBrain = new RhythmBrain();
    const rhythmPlan = rhythmBrain.generateRhythmPlan(dna, structurePlan, hookSet);

    // Stage 6: Orchestration & Dynamic Contrast Planning (ArrangementBrain)
    const arrangementBrain = new ArrangementBrain();
    const arrangementTimeline = arrangementBrain.generateArrangementTimeline(dna, structurePlan);

    // Stage 7: Thematic Motif Transformations (MotifEngine)
    const motifEngine = new MotifEngine();
    const motifPlan = motifEngine.buildMotifStructurePlan(structurePlan, hookSet);

    // Stage 8: Human Expression & Microtiming Performance (PerformanceBrain)
    const performanceBrain = new PerformanceBrain();
    const performancePlan = performanceBrain.humanizePerformance(hookSet.mainHook.melody, {
      instrument: 'lead vocal',
      genre: dna.genre,
      energy: 80,
      seed: dna.seed,
    });

    // Stage 9: Structural Production & Transition Elements (ProductionBrain)
    const productionBrain = new ProductionBrain();
    const productionPlan = productionBrain.generateProductionPlan(structurePlan, dna);

    // Stage 10: Final Song Synthesis (ProjectComposer / Generator)
    const intent: SongIntent = buildSongIntent({
      tempo: dna.tempo,
      key: dna.key,
      genre: dna.genre,
      mood: dna.mood,
      seed: dna.seed,
      durationBars: dna.totalBars,
    });

    // Wire structured outputs into master intent
    intent.dna = dna;
    intent.structurePlan = structurePlan;
    intent.hooks = hookSet;
    intent.harmonyPlan = harmonyPlan;
    intent.rhythmPlan = rhythmPlan;
    intent.arrangementTimeline = arrangementTimeline;
    intent.motifPlan = motifPlan;
    intent.productionPlan = productionPlan;

    const song = generateSongFromIntent(intent);

    return {
      dna,
      structurePlan,
      hookSet,
      harmonyPlan,
      rhythmPlan,
      arrangementTimeline,
      motifPlan,
      performancePlan,
      productionPlan,
      song,
    };
  }
}

export function runGenerationPipeline(input: SongDNAPlanningInput = {}): GenerationConductorResult {
  const conductor = new GenerationConductor();
  return conductor.executePipeline(input);
}
