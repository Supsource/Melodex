import type { SongIntent } from '../types/song';
import type { SongStructurePlan, PlannedSection, PlannedTransition } from '../types/structurePlan';
import type { DynamicLevel } from '../types/songDNA';
import { buildSongDNA } from '../song-dna/SongDNAPlanner';
import { HookBrain } from '../hook-brain/HookBrain';
import { RhythmBrain } from '../rhythm-brain/RhythmBrain';
import { ArrangementBrain } from '../arrangement-brain/ArrangementBrain';
import { MotifEngine } from '../motif-engine/MotifEngine';
import { ProductionBrain } from '../production-brain/ProductionBrain';
import { composePerformancePlan } from '../performance/applyPerformancePlan';

function densityLevel(density: number): DynamicLevel {
  if (density > 0.7) return 'Dense';
  if (density > 0.4) return 'Medium';
  return 'Sparse';
}

/**
 * Build a SongStructurePlan whose section IDs match `intent.sections`.
 * DNA-derived plans use different IDs, which is why RhythmBrain/ArrangementBrain
 * output was previously generated and then ignored.
 */
export function structurePlanFromIntent(intent: SongIntent): SongStructurePlan {
  const climax = intent.sections.reduce(
    (best, section) => (section.energy > best.energy ? section : best),
    intent.sections[0] ?? {
      id: 'none',
      type: 'verse' as const,
      index: 0,
      startBar: 1,
      length: 8,
      energy: 0.5,
      density: 0.5,
      intensity: 0.5,
      harmonicTension: 0.5,
      dominantRole: 'build_up' as const,
      transitionIn: null,
      transitionOut: null
    }
  );

  const sections: PlannedSection[] = intent.sections.map((section) => ({
    id: section.id,
    name: section.type,
    type: section.type,
    startBar: section.startBar,
    lengthBars: section.length,
    repetitionCount: 1,
    isClimax: climax.id === section.id,
    energyTarget: Math.round(section.energy * 100),
    densityTarget: densityLevel(section.density),
    role: section.dominantRole
  }));

  const transitions: PlannedTransition[] = intent.transitions.map((t) => ({
    id: t.id,
    fromSectionId: t.fromSection,
    toSectionId: t.toSection,
    type: t.type,
    lengthBars: t.lengthBars,
    intensity: t.intensity
  }));

  return {
    songId: intent.id,
    totalBars: intent.totalBars,
    sections,
    transitions,
    climaxSectionId: climax.id,
    emotionalPacing: intent.energyCurve.map((p) => ({
      bar: p.bar,
      energy: p.energy,
      tension: p.tension,
      density: p.density
    })),
    immutable: true
  };
}

/**
 * Populate hooks, rhythmPlan, arrangementTimeline, motifPlan, performancePlan
 * using section IDs that match the generator.
 */
export function ensureCompositionBrains(intent: SongIntent): SongIntent {
  if (!intent.dna) {
    intent.dna = buildSongDNA({
      tempo: intent.tempo,
      key: intent.key,
      genre: intent.genre,
      mood: intent.mood,
      seed: intent.seed,
      durationBars: intent.totalBars
    });
  }

  const planIds = new Set(intent.structurePlan?.sections.map((s) => s.id) ?? []);
  const sectionsMatch =
    Boolean(intent.structurePlan) && intent.sections.every((s) => planIds.has(s.id));
  if (!sectionsMatch) {
    intent.structurePlan = structurePlanFromIntent(intent);
  }

  if (!intent.hooks) {
    intent.hooks = new HookBrain().generateHooks({
      key: intent.key,
      genre: intent.genre,
      tempo: intent.tempo,
      seed: intent.seed
    });
  }

  if (!intent.rhythmPlan && intent.dna && intent.structurePlan && intent.hooks) {
    intent.rhythmPlan = new RhythmBrain().generateRhythmPlan(
      intent.dna,
      intent.structurePlan,
      intent.hooks
    );
  }

  if (!intent.arrangementTimeline && intent.dna && intent.structurePlan) {
    intent.arrangementTimeline = new ArrangementBrain().generateArrangementTimeline(
      intent.dna,
      intent.structurePlan
    );
  }

  if (!intent.motifPlan && intent.structurePlan && intent.hooks) {
    intent.motifPlan = new MotifEngine().buildMotifStructurePlan(intent.structurePlan, intent.hooks);
  }

  if (!intent.performancePlan) {
    intent.performancePlan = composePerformancePlan(intent);
  }

  if (!intent.productionPlan && intent.structurePlan) {
    intent.productionPlan = new ProductionBrain().generateProductionPlan(intent.structurePlan, intent.dna);
  }

  return intent;
}
