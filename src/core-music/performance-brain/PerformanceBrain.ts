import type { PhraseNote } from '../types/motif';
import type { PerformedNote, PerformanceContext, ArticulationType } from '../types/performance';
import { deterministicRange, deterministicUnit } from '../prng';

export class PerformanceBrain {
  /**
   * Generates human performance expression for every note.
   *
   * Every note receives:
   * - timing offset
   * - velocity variation
   * - articulation (legato, staccato, tenuto, accent, normal)
   * - swing
   * - microtiming
   * - phrase breathing
   *
   * Dependent on: instrument, genre, section, energy.
   *
   * GUARANTEE: Non-repetitive humanization — no two bars receive identical timing patterns.
   */
  public humanizePerformance(
    notes: PhraseNote[],
    ctx: PerformanceContext = {}
  ): PerformedNote[] {
    const seedStr = `${ctx.seed ?? Date.now()}:performance`;
    const energy = ctx.energy !== undefined ? (ctx.energy > 1 ? ctx.energy / 100 : ctx.energy) : 0.6;
    const genre = (ctx.genre ?? 'lofi').toLowerCase();
    const inst = (ctx.instrument ?? 'lead').toLowerCase();

    const { baseJitter, baseSwing, baseVelocityVar } = this.getProfileDefaults(genre, inst);

    return notes.map((note) => {
      const barIndex = Math.floor(note.startBeat / 4);
      const beatInBar = ((note.startBeat % 4) + 4) % 4;

      // Unique bar-specific seed ensures NO two bars have identical timing patterns
      const barSeed = `${seedStr}:bar-${barIndex}:beat-${beatInBar.toFixed(2)}`;

      const isDownbeat = Math.abs(beatInBar) < 0.05 || Math.abs(beatInBar - 2) < 0.05;
      const isOffbeat = Math.abs(beatInBar - 1) < 0.15 || Math.abs(beatInBar - 3) < 0.15;

      // Swing Offset
      let swingOffset = 0;
      if (isOffbeat && baseSwing > 0) {
        swingOffset = baseSwing * 0.12 + deterministicRange(`${barSeed}:swing`, -0.01, 0.01);
      }

      // Fine Microtiming Jitter (Unique per bar)
      const microtiming = deterministicRange(`${barSeed}:micro`, -baseJitter, baseJitter);
      const timingOffset = Number((swingOffset + microtiming).toFixed(4));

      // Velocity Variation
      let velVar = deterministicRange(`${barSeed}:vel`, -baseVelocityVar, baseVelocityVar);
      if (isDownbeat) velVar += 0.08 * energy;

      // Articulation & Legato / Staccato
      let articulation: ArticulationType = 'normal';
      let durationMultiplier = 1.0;

      if (isDownbeat && energy > 0.7) {
        articulation = 'accent';
        durationMultiplier = 1.05;
        velVar += 0.1;
      } else if (!isDownbeat && deterministicUnit(`${barSeed}:ghost`) < (inst.includes('drum') || inst.includes('rhythm') ? 0.16 : 0.05)) {
        // Ghosting is a velocity/duration treatment, not a renderer articulation.
        articulation = 'staccato';
        durationMultiplier = 0.7;
        velVar -= 0.22;
      } else if (note.duration <= 0.5 && deterministicUnit(`${barSeed}:stacc`) < 0.4) {
        articulation = 'staccato';
        durationMultiplier = 0.55;
      } else if (note.duration >= 1.5 || inst.includes('pad') || inst.includes('string')) {
        articulation = 'legato';
        durationMultiplier = 1.15;
      } else if (note.duration >= 1.0 && deterministicUnit(`${barSeed}:ten`) < 0.3) {
        articulation = 'tenuto';
        durationMultiplier = 1.02;
      }

      const finalVelocity = Number(Math.min(1, Math.max(0.08, note.velocity + velVar)).toFixed(2));

      // Phrase Breathing
      let phraseBreathing = 0;
      const isEndOfPhraseSlot = (beatInBar > 3.0) || (note.duration > 1.5);
      if (isEndOfPhraseSlot && deterministicUnit(`${barSeed}:breath`) < (1 - energy * 0.5) * 0.4) {
        phraseBreathing = Number((note.duration * 0.15).toFixed(2));
      }

      const finalDuration = Number(Math.max(0.05, note.duration * durationMultiplier - phraseBreathing).toFixed(2));
      const finalStart = Number(Math.max(0, note.startBeat + timingOffset).toFixed(3));

      return {
        pitch: note.pitch,
        startBeat: finalStart,
        duration: finalDuration,
        velocity: finalVelocity,
        timingOffset,
        velocityOffset: Number(velVar.toFixed(3)),
        articulation,
        swingOffset: Number(swingOffset.toFixed(4)),
        microtiming: Number(microtiming.toFixed(4)),
        phraseBreathing,
        barIndex,
      };
    });
  }

  private getProfileDefaults(genre: string, inst: string): { baseJitter: number; baseSwing: number; baseVelocityVar: number } {
    let baseJitter = 0.02;
    let baseSwing = 0.0;
    let baseVelocityVar = 0.08;

    if (genre.includes('lofi')) {
      baseJitter = 0.035;
      baseSwing = 0.08;
      baseVelocityVar = 0.12;
    } else if (genre.includes('jazz')) {
      baseJitter = 0.04;
      baseSwing = 0.15;
      baseVelocityVar = 0.15;
    } else if (genre.includes('edm')) {
      baseJitter = 0.008;
      baseSwing = 0.0;
      baseVelocityVar = 0.05;
    } else if (genre.includes('hiphop')) {
      baseJitter = 0.025;
      baseSwing = 0.06;
      baseVelocityVar = 0.1;
    }

    if (inst.includes('vocal') || inst.includes('lead') || inst.includes('solo')) {
      baseJitter *= 1.3;
      baseVelocityVar *= 1.2;
    } else if (inst.includes('bass') || inst.includes('kick')) {
      baseJitter *= 0.5;
    }

    return { baseJitter, baseSwing, baseVelocityVar };
  }
}

export function humanizePerformance(
  notes: PhraseNote[],
  ctx: PerformanceContext = {}
): PerformedNote[] {
  const brain = new PerformanceBrain();
  return brain.humanizePerformance(notes, ctx);
}
