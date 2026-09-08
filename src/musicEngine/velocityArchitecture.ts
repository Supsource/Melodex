/**
 * velocityArchitecture.ts
 *
 * Implements realistic velocity shaping:
 * - Ghost notes (very quiet, almost percussive)
 * - Accents (strong beat emphasis)
 * - Phrase crescendos (4-bar dynamic arcs)
 * - Section-based dynamic response
 *
 * This runs as a post-generation pass to shape velocities
 * with musical phrasing rather than flat humanization.
 */

import type { MidiNoteEvent, ArrangementSection, TrackRole } from '../common/types';
import { phraseDynamicsMultiplier } from '../core-music/performance-brain/SectionPerformanceProfile';
import { deterministicRange } from './grooveHumanizer';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface VelocityArchConfig {
  genreId: string;
  role: TrackRole;
  section: ArrangementSection;
  barLength: number;
  barStart: number;
  intensity: number;
  seed: string;
  /** 4-bar phrase index (0 = first phrase, 1 = second, etc.) */
  phraseIndex: number;
}

// ---------------------------------------------------------------------------
// Phrase velocity curves (4-bar arcs)
// ---------------------------------------------------------------------------

// Phrase-level arcs now live in SectionPerformanceProfile.phraseDynamicsMultiplier.

function arrangementToSectionType(section: ArrangementSection): 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro' | 'build' | 'break' {
  return section;
}

// ---------------------------------------------------------------------------
// Per-beat accent weights (in 4/4, 16th-note resolution)
// ---------------------------------------------------------------------------

const BEAT_ACCENT_WEIGHTS: Record<string, number[]> = {
  standard: [1.0, 0.65, 0.85, 0.6, 0.95, 0.55, 0.8, 0.5, 0.9, 0.6, 0.75, 0.55, 0.85, 0.5, 0.7, 0.45],
  backbeat: [0.8, 0.6, 0.7, 0.55, 1.0, 0.6, 0.75, 0.5, 0.85, 0.55, 0.7, 0.5, 1.0, 0.55, 0.7, 0.45],
  syncopated: [0.9, 0.5, 0.75, 0.65, 0.7, 0.85, 0.6, 0.7, 0.85, 0.55, 0.8, 0.6, 0.65, 0.75, 0.55, 0.7],
  fourOnFloor: [1.0, 0.7, 0.8, 0.65, 1.0, 0.65, 0.75, 0.6, 1.0, 0.65, 0.8, 0.6, 1.0, 0.6, 0.75, 0.55],
};

function getAccentWeights(role: TrackRole): number[] {
  if (role === 'drums' || role === 'rhythm') return BEAT_ACCENT_WEIGHTS.backbeat!;
  if (role === 'bass') return BEAT_ACCENT_WEIGHTS.standard!;
  if (role === 'melody' || role === 'lead') return BEAT_ACCENT_WEIGHTS.syncopated!;
  if (role === 'texture' || role === 'fx') return BEAT_ACCENT_WEIGHTS.fourOnFloor!;
  return BEAT_ACCENT_WEIGHTS.standard!;
}

// ---------------------------------------------------------------------------
// Apply velocity architecture
// ---------------------------------------------------------------------------

export function applyVelocityArchitecture(
  notes: MidiNoteEvent[],
  barStart: number,
  config: VelocityArchConfig
): MidiNoteEvent[] {
  if (notes.length === 0) return notes;

  const accentWeights = getAccentWeights(config.role);
  const seed = `${config.seed}:velarch`;

  return notes.map((note, idx) => {
    const time = note.time;
    const barIndex = Math.max(0, Math.floor(time - (barStart - 1)));
    const t = config.barLength > 0 ? Math.min(1, Math.max(0, (time - (barStart - 1)) / config.barLength)) : 0;
    const phraseMul = phraseDynamicsMultiplier(arrangementToSectionType(config.section), t, config.intensity);

    const beatPos = (time % 1) * 4;
    const sixteenthIndex = clamp(
      Math.round(beatPos * 4),
      0,
      accentWeights.length - 1
    );
    const accentMul = accentWeights[sixteenthIndex] ?? 0.8;

    const humanizeFactor = deterministicRange(
      `${seed}:human:${idx}`,
      0.88,
      1.08
    );

    let dynamicBoost = 0;
    if (config.role === 'drums' || config.role === 'rhythm') {
      dynamicBoost = barIndex % 4 === 3 ? 0.08 : 0;
    }
    if (config.role === 'melody' || config.role === 'lead') {
      dynamicBoost = barIndex % 4 === 0 ? 0.1 : -(barIndex % 4) * 0.02;
    }

    const newVelocity = clamp(
      note.velocity * accentMul * phraseMul * humanizeFactor + dynamicBoost,
      0.08,
      1
    );

    return {
      ...note,
      velocity: Number(newVelocity.toFixed(4)),
    };
  });
}

// ---------------------------------------------------------------------------
// Ghost note detector: mark notes below a velocity threshold
// ---------------------------------------------------------------------------

export function getGhostNoteIndices(
  notes: MidiNoteEvent[],
  threshold: number = 0.25
): number[] {
  return notes
    .map((n, i) => (n.velocity < threshold ? i : -1))
    .filter((i) => i >= 0);
}

// ---------------------------------------------------------------------------
// Crescendo builder: shape a subset of notes into a crescendo
// ---------------------------------------------------------------------------

export function applyPhraseCrescendo(
  notes: MidiNoteEvent[],
  startIdx: number,
  endIdx: number,
  seed: string
): MidiNoteEvent[] {
  if (startIdx >= endIdx || endIdx > notes.length) return notes;
  const count = endIdx - startIdx;
  return notes.map((n, i) => {
    if (i < startIdx || i >= endIdx) return n;
    const progress = (i - startIdx) / Math.max(1, count - 1);
    const crescendoMul = 0.7 + 0.3 * progress;
    const vel = clamp(
      n.velocity * crescendoMul * deterministicRange(`${seed}:crescendo:${i}`, 0.9, 1.05),
      0.08,
      1
    );
    return { ...n, velocity: Number(vel.toFixed(4)) };
  });
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
