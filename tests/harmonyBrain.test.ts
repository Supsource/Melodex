import { describe, it, expect } from 'vitest';
import { buildSongDNA } from '../src/core-music/song-dna/SongDNAPlanner';
import { createSongStructurePlan } from '../src/core-music/song-brain/SongBrainPlanner';
import { generateHooks } from '../src/core-music/hook-brain/HookBrain';
import { HarmonyBrain, generateHarmonyPlan } from '../src/core-music/harmony-brain/HarmonyBrain';

describe('Task 4 — HarmonyBrain Harmonic Progression Generator', () => {
  it('consumes SongDNA, SongStructurePlan, and HookSet to produce a complete HarmonyPlan', () => {
    const dna = buildSongDNA({
      theme: 'epic climax',
      mood: 'uplifting',
      genre: 'modern pop',
      tempo: 120,
      key: 'C Major',
      seed: 42,
    });
    const structure = createSongStructurePlan(dna);
    const hooks = generateHooks({ key: dna.key, seed: dna.seed });

    const brain = new HarmonyBrain();
    const plan = brain.generateHarmonyPlan(dna, structure, hooks);

    expect(plan).toBeDefined();
    expect(plan.key).toBe('C Major');
    expect(plan.sections.length).toBe(structure.sections.length);

    // Verify sections harmony details
    for (const secHarmony of plan.sections) {
      expect(secHarmony.sectionId).toBeDefined();
      expect(secHarmony.chords.length).toBeGreaterThan(0);
      expect(secHarmony.romanNumerals.length).toBe(secHarmony.chords.length);
      expect(secHarmony.tensionProfile.length).toBe(secHarmony.chords.length);
      expect(secHarmony.inversionsUsed.length).toBe(secHarmony.chords.length);

      // Tension range check (0 to 1)
      for (const tension of secHarmony.tensionProfile) {
        expect(tension).toBeGreaterThanOrEqual(0);
        expect(tension).toBeLessThanOrEqual(1);
      }
    }

    // Voice leading summary check
    expect(plan.voiceLeadingSummary.length).toBeGreaterThan(0);
    for (const vl of plan.voiceLeadingSummary) {
      expect(vl.fromBar).toBeGreaterThan(0);
      expect(vl.toBar).toBeGreaterThan(vl.fromBar);
      expect(vl.averageDistance).toBeGreaterThanOrEqual(0);
    }

    // Modal interchange & tension statistics
    expect(plan.modalInterchangeCount).toBeGreaterThanOrEqual(0);
    expect(plan.averageTension).toBeGreaterThanOrEqual(0);
    expect(plan.averageTension).toBeLessThanOrEqual(1);
  });

  it('understands tension, release points, modal interchange, and voice leading', () => {
    const dna = buildSongDNA({ key: 'A Minor', genre: 'jazz', seed: 777 });
    const structure = createSongStructurePlan(dna);
    const hooks = generateHooks({ key: dna.key, seed: dna.seed });

    const plan = generateHarmonyPlan(dna, structure, hooks);

    expect(plan.fullHarmonicPlans.length).toBe(structure.sections.length);
    expect(plan.sections.some((s) => s.releasePoints.length > 0)).toBe(true);
    expect(plan.sections.some((s) => s.inversionsUsed.some((inv) => inv > 0))).toBe(true);
  });

  it('never generates melody notes — only harmonic progressions', () => {
    const dna = buildSongDNA({ seed: 100 });
    const structure = createSongStructurePlan(dna);
    const hooks = generateHooks({ seed: 100 });

    const plan = generateHarmonyPlan(dna, structure, hooks);
    const jsonStr = JSON.stringify(plan);

    // HarmonyBrain outputs chord steps and harmonic plans, not melody note sequences
    expect(jsonStr.includes('"melody"')).toBe(false);
    expect(jsonStr.includes('"startBeat"')).toBe(false);
  });
});
