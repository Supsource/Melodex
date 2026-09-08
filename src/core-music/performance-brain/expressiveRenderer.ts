import type { GenNote } from '../types/note';
import type { PhraseNote } from '../types/motif';
import type { PerformedNote } from '../types/performance';
import { humanizePerformance, PerformanceBrain } from './PerformanceBrain';
import {
  sampleProfileNoise,
  sampleProfileUnit,
  type SectionPerformanceProfile
} from './SectionPerformanceProfile';

function toPhraseNotes(notes: GenNote[]): PhraseNote[] {
  return notes.map((note) => ({
    pitch: note.pitch,
    startBeat: note.startBeat,
    duration: note.duration,
    velocity: note.velocity
  }));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Turns generated MIDI into an expressive performance using section-conditioned
 * curves plus PerformanceBrain articulation, without random-only jitter.
 */
export function renderExpressiveNotes(
  notes: GenNote[],
  profile: SectionPerformanceProfile,
  options?: { genre?: string; instrument?: string; energy?: number; sectionLengthBeats?: number }
): GenNote[] {
  if (notes.length === 0) {
    return notes;
  }

  const sectionLengthBeats = Math.max(1, options?.sectionLengthBeats ?? 16);
  const phrases = toPhraseNotes(notes);
  const brain = new PerformanceBrain();
  const performed: PerformedNote[] = brain.humanizePerformance(phrases, {
    instrument: options?.instrument ?? profile.role,
    genre: options?.genre,
    section: profile.sectionType,
    energy: options?.energy,
    seed: profile.performanceSeed
  });

  const identityScale = profile.identityPreserving ? 1 : 0.85;

  return notes.map((note, index) => {
    const performedNote = performed[index];
    const t = clamp(note.startBeat / sectionLengthBeats, 0, 1);
    const dynamics = profile.dynamicsCurve(t);
    const timingBias = profile.timingBias(t);
    const articulation = profile.articulation(t);
    const density = profile.densityMask(t);

    if (sampleProfileUnit(profile.performanceSeed, `drop:${index}:${note.startBeat}`) > density + 0.35) {
      return {
        ...note,
        velocity: clamp(note.velocity * 0.35 * dynamics, 0.05, 0.4)
      };
    }

    const micro = sampleProfileNoise(profile.performanceSeed, `micro:${index}`, -0.012, 0.012) * identityScale;
    const startBeat = Math.max(0, (performedNote?.startBeat ?? note.startBeat) + timingBias + micro);
    const durationMul = articulation > 0.6 ? 1.08 : articulation < 0.35 ? 0.72 : 1;
    const duration = Math.max(0.04, (performedNote?.duration ?? note.duration) * durationMul);
    const velocity = clamp((performedNote?.velocity ?? note.velocity) * dynamics, 0.08, 1);

    return {
      ...note,
      startBeat: Number(startBeat.toFixed(4)),
      duration: Number(duration.toFixed(4)),
      velocity: Number(velocity.toFixed(4))
    };
  });
}

export function renderExpressivePhraseNotes(
  notes: PhraseNote[],
  profile: SectionPerformanceProfile,
  options?: { genre?: string; instrument?: string; energy?: number }
): PerformedNote[] {
  return humanizePerformance(notes, {
    instrument: options?.instrument ?? profile.role,
    genre: options?.genre,
    section: profile.sectionType,
    energy: options?.energy,
    seed: profile.performanceSeed
  });
}
