import type { GenNote } from '../types/note';
import type { ArticulationType, PerformancePlan, TrackPerformanceHints } from '../types/performance';
import { PerformanceBrain } from '../performance-brain/PerformanceBrain';
import type { SongIntent } from '../types/song';

export function composePerformancePlan(intent: SongIntent): PerformancePlan {
  const tracks: Record<string, TrackPerformanceHints> = {};
  for (const role of intent.instrumentRoles) {
    const isRhythm = role.role === 'rhythm';
    tracks[role.trackId] = {
      grooveIntensity: isRhythm ? 0.85 : role.role === 'melody' ? 0.7 : 0.45,
      ghostDensity: isRhythm ? 0.14 : 0.04,
      fillProbability: isRhythm ? 0.35 : 0
    };
  }
  const plan: PerformancePlan = {
    seed: String(intent.seed),
    genre: intent.genre,
    tracks
  };
  if (intent.expressive?.dynamicArc) {
    plan.dynamicArc = intent.expressive.dynamicArc;
  }
  return plan;
}

export interface ApplyPerformanceOptions {
  genre: string;
  role: string;
  energy: number;
  seed: string;
  sectionType?: string;
  trackId?: string;
  plan?: PerformancePlan;
}

/**
 * Apply PerformanceBrain humanization + phrase-level dynamic arc.
 * Replaces per-note Microtiming jitter as the generator's performance pass.
 */
export function applyPerformancePlan(notes: GenNote[], options: ApplyPerformanceOptions): GenNote[] {
  if (notes.length === 0) return notes;
  const brain = new PerformanceBrain();
  const hints = options.trackId ? options.plan?.tracks?.[options.trackId] : undefined;
  const energy = hints ? Math.min(1, options.energy + hints.grooveIntensity * 0.08) : options.energy;

  const performed = brain.humanizePerformance(
    notes.map((n) => ({
      pitch: n.pitch,
      startBeat: n.startBeat,
      duration: n.duration,
      velocity: n.velocity
    })),
    {
      genre: options.genre,
      instrument: options.role,
      energy,
      seed: options.seed,
      section: options.sectionType
    }
  );

  const maxBeat = Math.max(...performed.map((p) => p.startBeat), 0.001);
  const arc = options.plan?.dynamicArc ?? 'lift_to_chorus';

  return performed.map((p, i) => {
    const src = notes[i];
    let vel = p.velocity;
    const phase = p.startBeat / maxBeat;
    if (arc === 'lift_to_chorus' && (options.sectionType === 'chorus' || options.sectionType === 'drop')) {
      vel = Math.min(1, vel * (0.9 + phase * 0.14));
    } else if (arc === 'crescendo') {
      vel = Math.min(1, vel * (0.82 + phase * 0.22));
    }
    if (hints && p.articulation === 'normal' && hints.ghostDensity > 0 && vel < 0.45) {
      p.articulation = 'ghost';
    }
    const articulation: ArticulationType =
      src?.articulation && src.articulation !== 'normal' ? src.articulation : p.articulation;
    if (articulation === 'ghost') {
      vel = Math.min(vel, 0.38);
    }
    return {
      ...(src ?? { pitch: p.pitch, channel: 0 }),
      pitch: p.pitch,
      startBeat: p.startBeat,
      duration: p.duration,
      velocity: vel,
      articulation
    };
  });
}
