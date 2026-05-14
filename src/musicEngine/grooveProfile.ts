import { deterministicRange } from './grooveHumanizer';
import type { MidiNoteEvent } from '../common/types';

export interface GrooveAccent {
  /** Beat position within the bar (0-4) */
  beat: number;
  /** Velocity multiplier (0-1) */
  velocity: number;
  /** Timing offset in beats (negative = early, positive = late) */
  timing: number;
}

export interface GrooveProfile {
  id: string;
  /** Per-instrument-type accent patterns, keyed by track type */
  accents: Record<string, GrooveAccent[]>;
  /** Overall swing amount (0-1) */
  swing: number;
  /** Pattern length in bars (1 or 2) */
  patternBars: number;
}

const LOFI_GROOVE: GrooveProfile = {
  id: 'lofi',
  patternBars: 1,
  swing: 0.35,
  accents: {
    kick: [
      { beat: 0, velocity: 0.85, timing: 0 },
      { beat: 2, velocity: 0.75, timing: 0.003 },
      { beat: 2.5, velocity: 0.70, timing: 0.004 },
      { beat: 3.5, velocity: 0.78, timing: -0.002 },
    ],
    snare: [
      { beat: 1, velocity: 0.80, timing: 0.005 },
      { beat: 3, velocity: 0.82, timing: 0.005 },
    ],
    hihat: [
      { beat: 0, velocity: 0.62, timing: 0 },
      { beat: 0.5, velocity: 0.48, timing: 0.004 },
      { beat: 1, velocity: 0.60, timing: -0.002 },
      { beat: 1.5, velocity: 0.45, timing: 0.005 },
      { beat: 2, velocity: 0.58, timing: 0 },
      { beat: 2.5, velocity: 0.50, timing: 0.004 },
      { beat: 3, velocity: 0.56, timing: -0.001 },
      { beat: 3.5, velocity: 0.46, timing: 0.006 },
    ],
    bass: [
      { beat: 0, velocity: 0.82, timing: 0 },
      { beat: 1.5, velocity: 0.70, timing: 0.004 },
      { beat: 2, velocity: 0.74, timing: -0.002 },
      { beat: 3.5, velocity: 0.65, timing: 0.005 },
    ],
    piano: [
      { beat: 0, velocity: 0.78, timing: 0 },
      { beat: 1, velocity: 0.72, timing: 0.004 },
      { beat: 2, velocity: 0.76, timing: -0.001 },
      { beat: 3, velocity: 0.70, timing: 0.005 },
    ],
  }
};

const PUNJABI_GROOVE: GrooveProfile = {
  id: 'punjabi',
  patternBars: 2,
  swing: 0.08,
  accents: {
    kick: [
      { beat: 0, velocity: 0.95, timing: 0 },
      { beat: 2, velocity: 0.88, timing: 0.002 },
      { beat: 4, velocity: 0.90, timing: 0 },
      { beat: 6, velocity: 0.84, timing: 0.002 },
    ],
    snare: [
      { beat: 1, velocity: 0.90, timing: 0.003 },
      { beat: 3, velocity: 0.94, timing: 0.003 },
      { beat: 5, velocity: 0.88, timing: 0.003 },
      { beat: 7, velocity: 0.92, timing: 0.003 },
    ],
    hihat: [
      { beat: 0, velocity: 0.72, timing: 0 },
      { beat: 0.5, velocity: 0.58, timing: 0.002 },
      { beat: 1, velocity: 0.68, timing: 0 },
      { beat: 1.5, velocity: 0.54, timing: 0.003 },
      { beat: 2, velocity: 0.70, timing: 0 },
      { beat: 2.5, velocity: 0.56, timing: 0.002 },
      { beat: 3, velocity: 0.66, timing: 0 },
      { beat: 3.5, velocity: 0.52, timing: 0.003 },
      { beat: 4, velocity: 0.70, timing: 0 },
      { beat: 4.5, velocity: 0.56, timing: 0.002 },
      { beat: 5, velocity: 0.66, timing: 0 },
      { beat: 5.5, velocity: 0.52, timing: 0.003 },
      { beat: 6, velocity: 0.68, timing: 0 },
      { beat: 6.5, velocity: 0.54, timing: 0.002 },
      { beat: 7, velocity: 0.64, timing: 0 },
      { beat: 7.5, velocity: 0.50, timing: 0.003 },
    ],
    bass: [
      { beat: 0, velocity: 0.90, timing: 0 },
      { beat: 0.5, velocity: 0.72, timing: 0.002 },
      { beat: 1, velocity: 0.76, timing: 0 },
      { beat: 1.5, velocity: 0.68, timing: 0.003 },
      { beat: 2, velocity: 0.82, timing: 0 },
      { beat: 2.5, velocity: 0.70, timing: 0.002 },
      { beat: 3, velocity: 0.74, timing: 0 },
      { beat: 3.5, velocity: 0.66, timing: 0.003 },
    ],
  }
};

const GROOVE_PROFILES: Record<string, GrooveProfile> = {
  lofi: LOFI_GROOVE,
  punjabi: PUNJABI_GROOVE,
};

export function getGrooveProfile(genreId: string): GrooveProfile | null {
  return GROOVE_PROFILES[genreId] ?? null;
}

function normalizeTrackTypeForGroove(trackType: string): string {
  if (['kick', 'kick_808'].includes(trackType)) return 'kick';
  if (['snare', 'clap'].includes(trackType)) return 'snare';
  if (['hihat', 'open_hat', 'closed_hat'].includes(trackType)) return 'hihat';
  if (['bass', 'sub_bass', 'synth_bass'].includes(trackType)) return 'bass';
  if (['piano', 'electric_piano', 'organ'].includes(trackType)) return 'piano';
  return trackType;
}

function beatToPulse(beat: number, ppqn: number = 4): number {
  return Math.round(beat * ppqn);
}

export function applyGrooveProfile(
  notes: MidiNoteEvent[],
  trackType: string,
  genreId: string,
  seedBase: string
): MidiNoteEvent[] {
  const profile = GROOVE_PROFILES[genreId];
  if (!profile) return notes;
  const patternBars = profile.patternBars;
  const ppqn = 4;

  const normType = normalizeTrackTypeForGroove(trackType);
  const accents = profile.accents[normType];
  if (!accents || accents.length === 0) return notes;

  const accentMap = new Map<number, GrooveAccent>();
  for (const a of accents) {
    const pulse = beatToPulse(a.beat, ppqn);
    accentMap.set(pulse, a);
  }

  return notes.map((note) => {
    const timeInBars = typeof note.time === 'number' ? note.time : 0;
    const barPos = timeInBars % patternBars;
    const normalizedBarPos = barPos < 0 ? barPos + patternBars : barPos;
    const beatPos = (normalizedBarPos % 1) * (ppqn * 4);
    const pulse = beatToPulse(beatPos, ppqn);

    const nearestPulse = Math.round(pulse / 4) * 4;
    const accent = accentMap.get(nearestPulse);

    if (!accent) return note;

    const seed = `${seedBase}:groove:${trackType}:${timeInBars.toFixed(4)}:${note.midi ?? note.pitch}`;
    const jitter = deterministicRange(seed, -0.001, 0.001);

    const hybrid = note.velocity * 0.35 + accent.velocity * 0.65;
    const vel = clamp(hybrid + deterministicRange(`${seed}:vel`, -0.04, 0.04), 0.08, 1);

    return {
      ...note,
      velocity: vel,
      time: timeInBars + accent.timing + jitter
    };
  }).sort((a, b) => {
    const ta = typeof a.time === 'number' ? a.time : 0;
    const tb = typeof b.time === 'number' ? b.time : 0;
    return ta - tb || (a.midi ?? a.pitch) - (b.midi ?? b.pitch);
  });
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
