/**
 * occupancyEnricher.ts
 *
 * Analyzes generated MIDI notes against occupancy targets per track role
 * and intelligently fills sparse areas with musically appropriate notes
 * while preserving groove, harmony, and section structure.
 *
 * This is a post-generation pass that runs before humanization.
 * All additions are deterministic (seeded) and harmonically aware.
 */

import type {
  MidiNoteEvent,
  ArrangementSection,
  TrackRole,
} from '../common/types';
import { deterministicUnit, deterministicRange } from './grooveHumanizer';
import {
  getEffectiveNotesPerBarTarget,
  getDensityProfile,
  getSectionMultiplier,
  type DensityProfile,
} from './densityProfiles';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface OccupancyAnalysis {
  /** Notes per bar for each bar in the clip. */
  notesPerBar: number[];
  /** Average notes per bar across the clip. */
  averageNotesPerBar: number;
  /** Target notes per bar for this genre/role/section. */
  targetNotesPerBar: number;
  /** Bars that are below the occupancy threshold. */
  sparseBars: number[];
  /** Overall occupancy ratio (0-1) of achieved vs target density. */
  occupancyRatio: number;
  /** Whether the clip needs enrichment. */
  needsEnrichment: boolean;
  /** Largest gap (in beats) between consecutive notes. */
  maxGapBeats: number;
  /** List of gap start times (in bars, absolute) that exceed threshold. */
  largeGaps: Array<{ start: number; end: number; gapBeats: number }>;
}

export interface EnrichmentConfig {
  genreId: string;
  role: TrackRole;
  section: ArrangementSection;
  intensity: number;
  seed: string;
  chordProgression?: string[];
  getChordTonesFn?: (time: number, progression: string[]) => number[];
  getScaleNotesFn?: (time: number, progression: string[]) => number[];
  preventOverwrite?: boolean;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Target occupancy ratios by track role (used when profile targets aren't met). */
const OCCUPANCY_TARGETS: Record<TrackRole, { min: number; max: number }> = {
  drums: { min: 0.45, max: 0.65 },
  rhythm: { min: 0.45, max: 0.65 },
  bass: { min: 0.2, max: 0.35 },
  harmony: { min: 0.4, max: 0.7 },
  melody: { min: 0.1, max: 0.25 },
  lead: { min: 0.1, max: 0.25 },
  texture: { min: 0.15, max: 0.35 },
  fx: { min: 0.05, max: 0.15 },
};

/** Maximum gap (in beats) before we consider a gap "large" and need to fill it. */
const MAX_ACCEPTABLE_GAP_BEATS: Record<TrackRole, number> = {
  drums: 1.0,
  rhythm: 1.0,
  bass: 2.0,
  harmony: 1.5,
  melody: 2.0,
  lead: 2.0,
  texture: 3.0,
  fx: 4.0,
};

// ---------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------

export function analyzeOccupancy(
  notes: MidiNoteEvent[],
  barStart: number,
  barLength: number,
  genreId: string,
  role: TrackRole,
  section: ArrangementSection,
  intensity: number
): OccupancyAnalysis {
  const sorted = [...notes].sort((a, b) => a.time - b.time);
  const barEnd = barStart + barLength;

  const notesPerBar: number[] = [];
  for (let b = 0; b < barLength; b++) {
    const barTime = barStart - 1 + b;
    const nextBarTime = barTime + 1;
    const count = sorted.filter((n) => n.time >= barTime && n.time < nextBarTime).length;
    notesPerBar.push(count);
  }

  const totalNotes = sorted.length;
  const averageNotesPerBar = barLength > 0 ? totalNotes / barLength : 0;
  const targetNotesPerBar = getEffectiveNotesPerBarTarget(genreId, role, section, intensity);
  const occupancyRatio = targetNotesPerBar > 0
    ? Math.min(1, averageNotesPerBar / targetNotesPerBar)
    : 1;

  const sparseBars = notesPerBar
    .map((count, i) => (count < targetNotesPerBar * 0.4 ? i : -1))
    .filter((i) => i >= 0);

  const needsEnrichment = occupancyRatio < 0.6 || sparseBars.length >= Math.ceil(barLength / 4);

  const targets = OCCUPANCY_TARGETS[role] ?? { min: 0.2, max: 0.6 };
  const targetMin = targets.min;

  let maxGapBeats = 0;
  const largeGaps: Array<{ start: number; end: number; gapBeats: number }> = [];
  const allowedGap = MAX_ACCEPTABLE_GAP_BEATS[role] ?? 2.0;

  if (sorted.length > 1) {
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1]!;
      const curr = sorted[i]!;
      const gapBeats = (curr.time - prev.time - prev.duration) * 4;
      if (gapBeats > maxGapBeats) maxGapBeats = gapBeats;
      if (gapBeats > allowedGap) {
        largeGaps.push({
          start: prev.time + prev.duration,
          end: curr.time,
          gapBeats,
        });
      }
    }
  }

  if (sorted.length > 0) {
    const firstNote = sorted[0]!;
    const leadIn = firstNote.time - (barStart - 1);
    if (leadIn > allowedGap / 4) {
      largeGaps.push({
        start: barStart - 1,
        end: firstNote.time,
        gapBeats: leadIn * 4,
      });
    }
    const lastNote = sorted[sorted.length - 1]!;
    const tailOut = barEnd - 1 - (lastNote.time + lastNote.duration);
    if (tailOut > allowedGap / 4) {
      largeGaps.push({
        start: lastNote.time + lastNote.duration,
        end: barEnd - 1,
        gapBeats: tailOut * 4,
      });
    }
  }

  return {
    notesPerBar,
    averageNotesPerBar,
    targetNotesPerBar,
    sparseBars,
    occupancyRatio,
    needsEnrichment,
    maxGapBeats,
    largeGaps,
  };
}

// ---------------------------------------------------------------------------
// Enrichment
// ---------------------------------------------------------------------------

export interface EnrichedNote {
  time: number;
  midi: number;
  duration: number;
  velocity: number;
}

export function enrichOccupancy(
  notes: MidiNoteEvent[],
  analysis: OccupancyAnalysis,
  config: EnrichmentConfig
): MidiNoteEvent[] {
  if (!analysis.needsEnrichment) {
    return notes;
  }

  const profile = getDensityProfile(config.genreId, config.role);
  const sectionMul = getSectionMultiplier(config.genreId, config.section);
  const additions: EnrichedNote[] = [];

  const seed = `${config.seed}:enrich`;

  for (const gap of analysis.largeGaps) {
    const gapDurationBars = gap.end - gap.start;
    const gapDurationBeats = gapDurationBars * 4;
    if (gapDurationBeats < 0.5) continue;

    const subdivision = profile.rhythmicSubdivision / Math.max(0.5, sectionMul);
    const steps = Math.floor(gapDurationBars / subdivision);

    for (let s = 0; s < steps; s++) {
      const noteTime = gap.start + s * subdivision;
      if (noteTime >= gap.end) break;

      const dice = deterministicUnit(`${seed}:gap:${gap.start.toFixed(3)}:${s}`);
      const noteFreq = profile.noteFrequency * sectionMul;

      if (dice >= noteFreq) continue;

      const isGhost = deterministicUnit(`${seed}:ghost:${gap.start.toFixed(3)}:${s}`) < profile.ghostNoteProbability;

      if (isGhost && config.role !== 'drums' && config.role !== 'rhythm') continue;

      let midi = 60;
      if (config.getChordTonesFn && config.chordProgression) {
        const tones = config.getChordTonesFn(noteTime, config.chordProgression);
        if (tones.length > 0) {
          const idx = Math.floor(deterministicUnit(`${seed}:chord:${gap.start.toFixed(3)}:${s}`) * tones.length);
          midi = tones[Math.min(idx, tones.length - 1)] ?? tones[0] ?? 60;
        }
      } else if (config.getScaleNotesFn && config.chordProgression) {
        const scaleNotes = config.getScaleNotesFn(noteTime, config.chordProgression);
        if (scaleNotes.length > 0) {
          const idx = Math.floor(deterministicUnit(`${seed}:scale:${gap.start.toFixed(3)}:${s}`) * scaleNotes.length);
          midi = scaleNotes[Math.min(idx, scaleNotes.length - 1)] ?? scaleNotes[0] ?? 60;
        }
      }

      const octVar = deterministicRange(`${seed}:oct:${gap.start.toFixed(3)}:${s}`, -12, 12);
      const useOct = deterministicUnit(`${seed}:octuse:${gap.start.toFixed(3)}:${s}`) < profile.octaveJumpProbability;
      if (useOct) midi += Math.round(octVar / 12) * 12;

      midi = clamp(midi, profile.octaveRange[0], profile.octaveRange[1]);

      const velGhost = deterministicRange(
        `${seed}:velg:${gap.start.toFixed(3)}:${s}`,
        profile.ghostNoteVelocity[0],
        profile.ghostNoteVelocity[1]
      );
      const accentHit = profile.accentPattern.accents.includes(
        Math.round((noteTime % 1) * 4) / 4
      );
      const accentMul = accentHit
        ? profile.accentPattern.accentMul
        : profile.accentPattern.nonAccentMul;
      const vel = isGhost
        ? velGhost
        : clamp(
            (0.5 + 0.3 * config.intensity) * accentMul *
              deterministicRange(`${seed}:vel:${gap.start.toFixed(3)}:${s}`, 0.7, 1.0),
            0.08,
            1
          );

      additions.push({
        time: Number(noteTime.toFixed(4)),
        midi,
        duration: Number((profile.sustainBeats / 4).toFixed(4)),
        velocity: vel,
      });
    }
  }

  if (additions.length === 0) return notes;

  const newNotes = [
    ...notes,
    ...additions.map((a) =>
      makeNote(a.midi, a.time, a.duration, a.velocity, `${config.seed}:en:${a.time.toFixed(4)}:${a.midi}`)
    ),
  ].sort((a, b) => a.time - b.time || a.midi - b.midi);

  return dedupeExact(newNotes);
}

// ---------------------------------------------------------------------------
// Bar-level gap filling for specific sparse bars
// ---------------------------------------------------------------------------

export function fillSparseBars(
  notes: MidiNoteEvent[],
  barStart: number,
  barLength: number,
  config: EnrichmentConfig
): MidiNoteEvent[] {
  const analysis = analyzeOccupancy(
    notes,
    barStart,
    barLength,
    config.genreId,
    config.role,
    config.section,
    config.intensity
  );

  let result = [...notes];
  const profile = getDensityProfile(config.genreId, config.role);
  const sectionMul = getSectionMultiplier(config.genreId, config.section);
  const seed = `${config.seed}:fill`;

  for (const barIdx of analysis.sparseBars) {
    const barTime = barStart - 1 + barIdx;
    const nextBarTime = barTime + 1;

    const existingInBar = result.filter((n) => n.time >= barTime && n.time < nextBarTime);
    const existingDensity = existingInBar.length / (analysis.targetNotesPerBar * 1.5);

    if (existingDensity >= 0.6) continue;

    const subdiv = profile.rhythmicSubdivision;
    const slotsPerBeat = Math.max(1, Math.round(1 / subdiv));
    const totalSlots = slotsPerBeat * 4;

    for (let slot = 0; slot < totalSlots; slot++) {
      const beatPos = Math.round((slot / slotsPerBeat) * 4 * 10) / 10;
      const noteTime = barTime + beatPos / 4;
      if (noteTime >= nextBarTime) break;

      const hasExisting = existingInBar.some((n) => Math.abs(n.time - noteTime) < 0.08);
      if (hasExisting) continue;

      const dice = deterministicUnit(`${seed}:bar${barIdx}:slot${slot}`);
      const freq = profile.noteFrequency * sectionMul * (0.7 + 0.3 * (1 - existingDensity));

      if (dice >= freq) continue;

      let midi = 60;
      if (config.getChordTonesFn && config.chordProgression) {
        const tones = config.getChordTonesFn(noteTime, config.chordProgression);
        if (tones.length > 0) {
          const idx = Math.floor(deterministicUnit(`${seed}:midi:${barIdx}:${slot}`) * tones.length);
          midi = tones[Math.min(idx, tones.length - 1)] ?? tones[0] ?? 60;
        }
      }

      midi = clamp(midi, profile.octaveRange[0], profile.octaveRange[1]);

      const isAccent = profile.accentPattern.accents.includes(Math.round(beatPos));
      const accentMul = isAccent ? profile.accentPattern.accentMul : profile.accentPattern.nonAccentMul;
      const velocity = clamp(
        0.45 * accentMul * (0.7 + 0.3 * config.intensity) *
          deterministicRange(`${seed}:vel:${barIdx}:${slot}`, 0.75, 1.0),
        0.08,
        1
      );

      result.push(
        makeNote(
          midi,
          noteTime,
          profile.sustainBeats / 4,
          velocity,
          `${seed}:n:${barIdx}:${slot}`
        )
      );
    }
  }

  return result.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

// ---------------------------------------------------------------------------
// High-level enrichment pipeline
// ---------------------------------------------------------------------------

export function applyDensityEnrichment(
  notes: MidiNoteEvent[],
  barStart: number,
  barLength: number,
  config: EnrichmentConfig
): MidiNoteEvent[] {
  const profile = getDensityProfile(config.genreId, config.role);
  if (profile.targetNotesPerBar <= 0.5) return notes;

  const analysis = analyzeOccupancy(
    notes,
    barStart,
    barLength,
    config.genreId,
    config.role,
    config.section,
    config.intensity
  );

  let enriched = enrichOccupancy(notes, analysis, config);

  if (enriched.length === notes.length && analysis.sparseBars.length > 0) {
    enriched = fillSparseBars(enriched, barStart, barLength, config);
  }

  return enriched;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let _noteUid = 0;

function makeNote(
  midi: number,
  time: number,
  duration: number,
  velocity: number,
  seed: string
): MidiNoteEvent {
  _noteUid++;
  const id = `den-${((_noteUid * 2654435761) >>> 0).toString(16).slice(0, 8)}`;
  return {
    id,
    pitch: midi,
    midi,
    time: Number(time.toFixed(4)),
    duration: Number(Math.max(0.05, duration).toFixed(4)),
    velocity: clamp(velocity, 0.08, 1),
    startTick: 0,
    durationTicks: 0,
    channel: 0,
  };
}

function dedupeExact(notes: MidiNoteEvent[]): MidiNoteEvent[] {
  const seen = new Set<string>();
  return notes.filter((n) => {
    const key = `${n.time.toFixed(3)}:${n.midi}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
