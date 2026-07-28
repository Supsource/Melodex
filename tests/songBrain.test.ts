import { describe, it, expect } from 'vitest';
import { buildSongDNA } from '../src/core-music/song-dna/SongDNAPlanner';
import { SongBrain, createSongStructurePlan } from '../src/core-music/song-brain/SongBrainPlanner';

describe('Task 2 — SongBrain Musical Structure Planner', () => {
  it('takes SongDNA input and produces an immutable SongStructurePlan', () => {
    const dna = buildSongDNA({
      theme: 'hope after heartbreak',
      mood: 'uplifting',
      genre: 'modern pop',
      tempo: 118,
      key: 'G Major',
      seed: 42,
    });

    const brain = new SongBrain();
    const plan = brain.planStructure(dna);

    expect(plan).toBeDefined();
    expect(plan.immutable).toBe(true);
    expect(Object.isFrozen(plan)).toBe(true);

    // Section architecture decisions
    expect(plan.sections.length).toBeGreaterThan(0);
    for (const sec of plan.sections) {
      expect(sec.id).toBeDefined();
      expect(sec.name).toBeDefined();
      expect(sec.lengthBars).toBeGreaterThan(0);
      expect(sec.repetitionCount).toBeGreaterThanOrEqual(0);
      expect(typeof sec.isClimax).toBe('boolean');
      expect(sec.energyTarget).toBeGreaterThanOrEqual(0);
    }

    // Example verification: section lengths & order
    const sectionNames = plan.sections.map((s) => `${s.name} ${s.lengthBars} bars`);
    expect(sectionNames.length).toBeGreaterThan(0);

    // Climax placement
    expect(plan.climaxSectionId).toBeDefined();
    const climaxSection = plan.sections.find((s) => s.id === plan.climaxSectionId);
    expect(climaxSection).toBeDefined();
    expect(climaxSection?.isClimax).toBe(true);

    // Transitions decision
    expect(plan.transitions.length).toBe(plan.sections.length - 1);
    for (const trans of plan.transitions) {
      expect(trans.fromSectionId).toBeDefined();
      expect(trans.toSectionId).toBeDefined();
      expect(['buildup', 'breakdown', 'fill', 'cut', 'crossfade', 'drop', 'lift']).includes(trans.type);
    }

    // Emotional pacing (bar by bar)
    expect(plan.emotionalPacing.length).toEqual(plan.totalBars);
    for (const point of plan.emotionalPacing) {
      expect(point.bar).toBeGreaterThan(0);
      expect(point.energy).toBeGreaterThanOrEqual(0);
      expect(point.energy).toBeLessThanOrEqual(100);
      expect(point.tension).toBeGreaterThanOrEqual(0);
      expect(point.density).toBeGreaterThanOrEqual(0);
    }
  });

  it('never generates notes during SongBrain structure planning', () => {
    const dna = buildSongDNA({
      theme: 'epic battle',
      mood: 'energetic',
      genre: 'rock',
      seed: 999,
    });

    const plan = createSongStructurePlan(dna);

    // Check that plan contains NO note data anywhere
    const jsonStr = JSON.stringify(plan);
    expect(jsonStr.includes('pitch')).toBe(false);
    expect(jsonStr.includes('notes')).toBe(false);
    expect(jsonStr.includes('velocity')).toBe(false);
  });
});
