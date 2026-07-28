import type { SongDNA } from '../types/songDNA';
import type {
  SongStructurePlan,
  PlannedSection,
  PlannedTransition,
  EmotionalPacingPoint,
} from '../types/structurePlan';

export class SongBrain {
  /**
   * Accepts a SongDNA blueprint and plans the immutable musical architecture:
   * - section order
   * - section lengths
   * - repetition tracking
   * - section transitions
   * - climax placement
   * - emotional pacing
   *
   * CRITICAL: SongBrain NEVER generates notes.
   */
  public planStructure(dna: SongDNA): SongStructurePlan {
    // 1. Plan Sections & Repetitions
    const typeOccurrences: Record<string, number> = {};

    // Determine climax section (highest energy chorus or drop)
    let climaxIndex = 0;
    let maxScore = -1;
    dna.sections.forEach((sec, idx) => {
      let score = sec.energy;
      if (sec.type === 'chorus' || sec.type === 'drop') score += 20;
      if (idx > dna.sections.length / 2) score += 10;
      if (score > maxScore) {
        maxScore = score;
        climaxIndex = idx;
      }
    });

    let currentBar = 1;
    const sections: PlannedSection[] = dna.sections.map((sec, idx) => {
      const occurrence = typeOccurrences[sec.type] ?? 0;
      typeOccurrences[sec.type] = occurrence + 1;

      // Expand final climax chorus if appropriate (e.g. 24 bars for extended final chorus)
      let lengthBars = sec.lengthBars;
      if (idx === climaxIndex && (sec.type === 'chorus' || sec.type === 'drop') && lengthBars >= 16) {
        lengthBars = Math.min(32, Math.round((lengthBars * 1.5) / 4) * 4 || 24);
      }

      const isClimax = idx === climaxIndex;
      const planned: PlannedSection = {
        id: sec.id,
        name: sec.name,
        type: sec.type,
        startBar: currentBar,
        lengthBars,
        repetitionCount: occurrence,
        isClimax,
        energyTarget: sec.energy,
        densityTarget: sec.density,
        role: sec.role,
      };

      currentBar += lengthBars;
      return planned;
    });

    const totalBars = currentBar - 1;
    const climaxSectionId = sections[climaxIndex]?.id ?? sections[0]?.id ?? 'section-0';

    // 2. Plan Transitions
    const transitions: PlannedTransition[] = [];
    for (let i = 0; i < sections.length - 1; i++) {
      const from = sections[i]!;
      const to = sections[i + 1]!;
      const energyDiff = to.energyTarget - from.energyTarget;

      let type: PlannedTransition['type'] = 'cut';
      let lengthBars = 0;
      let intensity = 0.5;

      if (to.type === 'drop') {
        type = 'drop';
        lengthBars = 1;
        intensity = 1.0;
      } else if (to.type === 'chorus') {
        type = 'buildup';
        lengthBars = 2;
        intensity = 0.85;
      } else if (energyDiff > 25) {
        type = 'buildup';
        lengthBars = 2;
        intensity = 0.75;
      } else if (energyDiff < -25) {
        type = 'breakdown';
        lengthBars = 1;
        intensity = 0.5;
      } else if (to.type === 'pre_chorus') {
        type = 'lift';
        lengthBars = 1;
        intensity = 0.7;
      } else if (Math.abs(energyDiff) > 10) {
        type = 'fill';
        lengthBars = 1;
        intensity = 0.5;
      }

      transitions.push({
        id: `trans-${from.id}-to-${to.id}`,
        fromSectionId: from.id,
        toSectionId: to.id,
        type,
        lengthBars,
        intensity,
      });
    }

    // 3. Plan Emotional Pacing (bar-by-bar curve)
    const emotionalPacing: EmotionalPacingPoint[] = [];
    for (const sec of sections) {
      for (let barOffset = 0; barOffset < sec.lengthBars; barOffset++) {
        const bar = sec.startBar + barOffset;
        const progress = sec.lengthBars > 1 ? barOffset / (sec.lengthBars - 1) : 0.5;

        let e = sec.energyTarget;
        if (sec.role === 'build_up') {
          e = Math.round(sec.energyTarget * 0.7 + sec.energyTarget * 0.3 * progress);
        } else if (sec.isClimax) {
          e = Math.round(sec.energyTarget * 0.9 + sec.energyTarget * 0.1 * Math.sin(progress * Math.PI));
        }

        const tension = Math.round(Math.min(100, e * 0.8 + (sec.isClimax ? 20 : 0)));
        const density = sec.densityTarget === 'Dense' ? 90 : sec.densityTarget === 'Medium' ? 60 : 30;

        emotionalPacing.push({
          bar,
          energy: Math.min(100, Math.max(0, e)),
          tension: Math.min(100, Math.max(0, tension)),
          density,
        });
      }
    }

    // 4. Freeze plan to make it immutable
    const plan: SongStructurePlan = {
      songId: dna.id,
      totalBars,
      sections,
      transitions,
      climaxSectionId,
      emotionalPacing,
      immutable: true,
    };

    return Object.freeze(plan);
  }
}

export function createSongStructurePlan(dna: SongDNA): SongStructurePlan {
  const brain = new SongBrain();
  return brain.planStructure(dna);
}
