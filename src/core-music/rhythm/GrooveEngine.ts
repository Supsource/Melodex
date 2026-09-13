import type { PhraseNote, SectionType } from '../types';
import type { SectionGroovePlan } from '../types/rhythmPlan';
import type { ArticulationType } from '../types/performance';
import { deterministicPick, deterministicUnit, deterministicRange, deterministicInt } from '../prng';

// ---------------------------------------------------------------------------
// Microtiming templates — the soul of groove
// ---------------------------------------------------------------------------

interface MicrotimingTemplate {
  name: string;
  offsets: number[];   // 16th note timing offsets (beat fraction)
  velocities: number[]; // 16th note velocity curves
}

interface VelocityProfile {
  accents: number[];
  ghostProb: number;
  ghostVel: number;
}

type DrumVoice = 'kick' | 'snare' | 'hihat' | 'clap' | 'percussion' | 'crash' | 'ride' | 'tom' | 'openhat';

const MICROTIMING_TEMPLATES: Record<string, MicrotimingTemplate> = {
  straight: {
    name: 'Straight',
    offsets: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    velocities: [1, 0.7, 0.85, 0.6, 0.95, 0.65, 0.8, 0.55, 0.9, 0.65, 0.8, 0.6, 0.9, 0.6, 0.8, 0.55],
  },
  lofi_lazy: {
    name: 'Lo-fi Lazy',
    offsets: [0, 0.06, 0.01, 0.08, 0, 0.07, 0.01, 0.09, 0, 0.05, 0.01, 0.07, 0, 0.06, 0.01, 0.08],
    velocities: [0.88, 0.45, 0.72, 0.4, 0.82, 0.42, 0.68, 0.38, 0.78, 0.45, 0.7, 0.4, 0.82, 0.45, 0.72, 0.4],
  },
  swung: {
    name: 'Swing',
    offsets: [0, 0.14, 0.01, 0.15, 0, 0.14, 0.01, 0.15, 0, 0.13, 0.01, 0.14, 0, 0.13, 0.01, 0.14],
    velocities: [1, 0.55, 0.82, 0.5, 0.92, 0.55, 0.78, 0.48, 0.92, 0.55, 0.8, 0.5, 0.88, 0.55, 0.78, 0.48],
  },
  trap_push: {
    name: 'Trap Push',
    offsets: [0, 0.1, 0.02, 0.12, 0, 0.1, 0.02, 0.12, 0, 0.08, 0.02, 0.1, 0, 0.08, 0.02, 0.1],
    velocities: [0.95, 0.55, 0.75, 0.5, 1, 0.55, 0.75, 0.48, 0.9, 0.55, 0.75, 0.5, 0.95, 0.55, 0.75, 0.48],
  },
  boom_bap: {
    name: 'Boom Bap',
    offsets: [0, 0.04, 0.01, 0.06, 0, 0.04, 0.01, 0.06, 0, 0.04, 0.01, 0.05, 0, 0.04, 0.01, 0.06],
    velocities: [1, 0.6, 0.85, 0.55, 1, 0.58, 0.82, 0.5, 0.92, 0.58, 0.82, 0.52, 0.92, 0.58, 0.82, 0.52],
  },
  house_drive: {
    name: 'House Drive',
    offsets: [0, 0, 0.01, 0, 0, 0, 0.01, 0, 0, 0, 0.01, 0, 0, 0, 0.01, 0],
    velocities: [1, 0.75, 0.88, 0.72, 1, 0.72, 0.85, 0.7, 0.95, 0.75, 0.85, 0.72, 0.95, 0.72, 0.85, 0.7],
  },
  swung_hard: {
    name: 'Swing Hard',
    offsets: [0, 0.2, 0.02, 0.22, 0, 0.2, 0.02, 0.22, 0, 0.2, 0.02, 0.22, 0, 0.2, 0.02, 0.22],
    velocities: [1, 0.45, 0.78, 0.4, 0.92, 0.45, 0.72, 0.38, 0.92, 0.45, 0.75, 0.4, 0.88, 0.45, 0.72, 0.38],
  },
  halftime: {
    name: 'Half Time',
    offsets: [0, 0.03, 0, 0.04, 0, 0.03, 0, 0.04, 0, 0.03, 0, 0.04, 0, 0.03, 0, 0.04],
    velocities: [1, 0.5, 0.6, 0.45, 0.7, 0.5, 0.9, 0.55, 0.75, 0.5, 0.6, 0.45, 0.7, 0.5, 0.85, 0.5],
  },
};

// ---------------------------------------------------------------------------
// Velocity profiles per drum voice
// ---------------------------------------------------------------------------

const VELOCITY_PROFILES: Record<string, VelocityProfile> = {
  kick: {
    accents: [1, 0.55, 0.7, 0.5, 0.92, 0.5, 0.65, 0.45, 0.88, 0.5, 0.68, 0.48, 0.85, 0.5, 0.65, 0.45],
    ghostProb: 0.04,
    ghostVel: 0.22,
  },
  snare: {
    accents: [0.55, 0.42, 0.5, 0.4, 1, 0.48, 0.55, 0.4, 0.52, 0.4, 0.48, 0.38, 0.95, 0.45, 0.52, 0.4],
    ghostProb: 0.18,
    ghostVel: 0.28,
  },
  hihat: {
    accents: [0.82, 0.55, 0.72, 0.48, 0.78, 0.52, 0.7, 0.45, 0.78, 0.52, 0.7, 0.48, 0.78, 0.52, 0.7, 0.48],
    ghostProb: 0.12,
    ghostVel: 0.32,
  },
  ride: {
    accents: [0.85, 0.6, 0.7, 0.55, 0.8, 0.58, 0.68, 0.52, 0.78, 0.58, 0.68, 0.52, 0.78, 0.55, 0.68, 0.52],
    ghostProb: 0.05,
    ghostVel: 0.35,
  },
  tom: {
    accents: [0.9, 0.7, 0.8, 0.65, 0.85, 0.68, 0.78, 0.6, 0.85, 0.68, 0.78, 0.62, 0.82, 0.65, 0.75, 0.6],
    ghostProb: 0.02,
    ghostVel: 0.3,
  },
};

// ---------------------------------------------------------------------------
// Genre-specific kick patterns
// ---------------------------------------------------------------------------

interface KickPattern {
  hits: number[]; // positions in 16th notes (0-15)
  velocities: number[];
}

const GENRE_KICK_PATTERNS: Record<string, KickPattern[]> = {
  lofi: [
    { hits: [0, 6, 10], velocities: [0.95, 0.75, 0.7] },
    { hits: [0, 5, 8, 13], velocities: [0.9, 0.65, 0.8, 0.6] },
    { hits: [0, 10], velocities: [0.92, 0.78] },
    { hits: [0, 7, 10], velocities: [0.9, 0.7, 0.72] },
  ],
  hiphop: [
    { hits: [0, 6, 8, 14], velocities: [1, 0.7, 0.85, 0.65] },
    { hits: [0, 3, 8, 11], velocities: [0.95, 0.6, 0.9, 0.55] },
    { hits: [0, 8, 10, 14], velocities: [1, 0.85, 0.7, 0.6] },
  ],
  edm: [
    { hits: [0, 4, 8, 12], velocities: [1, 0.98, 1, 0.98] }, // four on the floor
    { hits: [0, 4, 8, 12], velocities: [1, 0.95, 0.98, 0.92] },
  ],
  cinematic: [
    { hits: [0, 12], velocities: [1, 0.7] },
    { hits: [0, 8], velocities: [0.95, 0.75] },
    { hits: [0], velocities: [1] },
  ],
  jazz: [
    { hits: [0, 10], velocities: [0.7, 0.55] },
    { hits: [0, 6, 10], velocities: [0.75, 0.5, 0.55] },
  ],
  rock: [
    { hits: [0, 8], velocities: [1, 0.95] },
    { hits: [0, 6, 8, 14], velocities: [1, 0.7, 0.95, 0.65] },
    { hits: [0, 4, 8, 12], velocities: [1, 0.85, 0.95, 0.82] },
  ],
  bollywood: [
    { hits: [0, 4, 10], velocities: [0.95, 0.7, 0.75] },
    { hits: [0, 6, 8, 12], velocities: [0.9, 0.65, 0.85, 0.7] },
  ],
  ambient: [
    { hits: [0], velocities: [0.6] },
    { hits: [0, 8], velocities: [0.55, 0.45] },
  ],
};

// ---------------------------------------------------------------------------
// Genre-specific snare patterns
// ---------------------------------------------------------------------------

interface SnarePattern {
  hits: number[];
  velocities: number[];
  ghostHits?: number[];
}

const GENRE_SNARE_PATTERNS: Record<string, SnarePattern[]> = {
  lofi: [
    { hits: [4, 12], velocities: [0.85, 0.82], ghostHits: [3, 7, 11, 15] },
    { hits: [4, 12], velocities: [0.88, 0.8], ghostHits: [2, 7, 14] },
  ],
  hiphop: [
    { hits: [4, 12], velocities: [1, 0.95], ghostHits: [3, 7, 10, 14] },
    { hits: [4, 14], velocities: [0.95, 0.88], ghostHits: [7, 11] },
  ],
  edm: [
    { hits: [4, 12], velocities: [0.95, 0.92] },
    { hits: [4, 12], velocities: [1, 0.95], ghostHits: [6, 14] },
  ],
  cinematic: [
    { hits: [8], velocities: [0.9] },
    { hits: [4, 12], velocities: [0.7, 0.65] },
  ],
  jazz: [
    { hits: [4, 12], velocities: [0.55, 0.5], ghostHits: [1, 3, 5, 7, 9, 11, 13, 15] },
  ],
  rock: [
    { hits: [4, 12], velocities: [1, 0.98] },
    { hits: [4, 12], velocities: [1, 0.95], ghostHits: [7, 15] },
  ],
  bollywood: [
    { hits: [4, 12], velocities: [0.9, 0.85], ghostHits: [2, 6, 10, 14] },
  ],
  ambient: [
    { hits: [8], velocities: [0.45] },
  ],
};

// ---------------------------------------------------------------------------
// Hi-hat patterns
// ---------------------------------------------------------------------------

interface HihatPattern {
  positions: number[];  // 16th note positions
  open: number[];       // positions where hi-hat is open
  velocityCurve: number[];
}

const GENRE_HIHAT_PATTERNS: Record<string, HihatPattern[]> = {
  lofi: [
    { positions: [0, 2, 4, 6, 8, 10, 12, 14], open: [6, 14], velocityCurve: [0.7, 0.5, 0.65, 0.45, 0.7, 0.5, 0.65, 0.5] },
    { positions: [0, 4, 8, 12], open: [12], velocityCurve: [0.7, 0.6, 0.65, 0.55] },
  ],
  hiphop: [
    { positions: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], open: [6, 14], velocityCurve: [0.8, 0.4, 0.6, 0.35, 0.75, 0.38, 0.58, 0.35, 0.78, 0.4, 0.6, 0.38, 0.75, 0.4, 0.58, 0.38] },
    { positions: [0, 2, 4, 6, 7, 8, 10, 12, 14, 15], open: [7, 15], velocityCurve: [0.75, 0.55, 0.7, 0.5, 0.4, 0.72, 0.52, 0.7, 0.52, 0.42] },
  ],
  edm: [
    { positions: [0, 2, 4, 6, 8, 10, 12, 14], open: [2, 6, 10, 14], velocityCurve: [0.8, 0.6, 0.75, 0.55, 0.78, 0.58, 0.75, 0.55] },
    { positions: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], open: [4, 12], velocityCurve: [0.85, 0.5, 0.7, 0.45, 0.8, 0.48, 0.68, 0.42, 0.82, 0.48, 0.7, 0.45, 0.8, 0.48, 0.68, 0.45] },
  ],
  cinematic: [
    { positions: [0, 4, 8, 12], open: [], velocityCurve: [0.6, 0.5, 0.55, 0.48] },
  ],
  jazz: [
    { positions: [0, 3, 4, 7, 8, 11, 12, 15], open: [3, 11], velocityCurve: [0.7, 0.5, 0.65, 0.48, 0.68, 0.5, 0.65, 0.48] },
  ],
  rock: [
    { positions: [0, 2, 4, 6, 8, 10, 12, 14], open: [6, 14], velocityCurve: [0.85, 0.6, 0.78, 0.55, 0.82, 0.58, 0.78, 0.58] },
  ],
  bollywood: [
    { positions: [0, 2, 4, 6, 8, 10, 12, 14], open: [4, 12], velocityCurve: [0.75, 0.5, 0.7, 0.48, 0.72, 0.5, 0.68, 0.5] },
  ],
  ambient: [
    { positions: [0, 8], open: [], velocityCurve: [0.4, 0.35] },
  ],
};

// ---------------------------------------------------------------------------
// Drum fills — musically intentional pre-transition patterns
// ---------------------------------------------------------------------------

interface DrumFillPattern {
  name: string;
  notes: { position: number; voice: DrumVoice; velocity: number }[];
}

const DRUM_FILL_LIBRARY: DrumFillPattern[] = [
  {
    name: 'snare_roll',
    notes: [
      { position: 8, voice: 'snare', velocity: 0.5 },
      { position: 9, voice: 'snare', velocity: 0.55 },
      { position: 10, voice: 'snare', velocity: 0.6 },
      { position: 11, voice: 'snare', velocity: 0.68 },
      { position: 12, voice: 'snare', velocity: 0.75 },
      { position: 13, voice: 'snare', velocity: 0.82 },
      { position: 14, voice: 'snare', velocity: 0.88 },
      { position: 15, voice: 'snare', velocity: 0.95 },
    ],
  },
  {
    name: 'tom_descent',
    notes: [
      { position: 8, voice: 'tom', velocity: 0.8 },
      { position: 10, voice: 'tom', velocity: 0.75 },
      { position: 12, voice: 'tom', velocity: 0.85 },
      { position: 14, voice: 'tom', velocity: 0.9 },
      { position: 15, voice: 'crash', velocity: 0.95 },
    ],
  },
  {
    name: 'buildup_16th',
    notes: [
      { position: 4, voice: 'snare', velocity: 0.4 },
      { position: 5, voice: 'snare', velocity: 0.42 },
      { position: 6, voice: 'snare', velocity: 0.45 },
      { position: 7, voice: 'snare', velocity: 0.48 },
      { position: 8, voice: 'snare', velocity: 0.52 },
      { position: 9, voice: 'snare', velocity: 0.58 },
      { position: 10, voice: 'snare', velocity: 0.65 },
      { position: 11, voice: 'snare', velocity: 0.72 },
      { position: 12, voice: 'snare', velocity: 0.78 },
      { position: 13, voice: 'snare', velocity: 0.85 },
      { position: 14, voice: 'snare', velocity: 0.92 },
      { position: 15, voice: 'snare', velocity: 1.0 },
    ],
  },
  {
    name: 'kick_snare_exchange',
    notes: [
      { position: 8, voice: 'kick', velocity: 0.8 },
      { position: 10, voice: 'snare', velocity: 0.75 },
      { position: 12, voice: 'kick', velocity: 0.85 },
      { position: 13, voice: 'snare', velocity: 0.8 },
      { position: 14, voice: 'kick', velocity: 0.9 },
      { position: 15, voice: 'snare', velocity: 0.95 },
    ],
  },
  {
    name: 'syncopated_fill',
    notes: [
      { position: 9, voice: 'snare', velocity: 0.7 },
      { position: 11, voice: 'tom', velocity: 0.75 },
      { position: 13, voice: 'snare', velocity: 0.82 },
      { position: 14, voice: 'tom', velocity: 0.88 },
      { position: 15, voice: 'crash', velocity: 0.95 },
    ],
  },
];

// ---------------------------------------------------------------------------
// Groove selection
// ---------------------------------------------------------------------------

function selectGroove(genre: string, seed: string): MicrotimingTemplate {
  const genreGrooves: Record<string, string[]> = {
    lofi: ['lofi_lazy', 'swung', 'halftime'],
    bollywood: ['boom_bap', 'swung', 'straight'],
    edm: ['house_drive', 'straight', 'trap_push'],
    hiphop: ['boom_bap', 'trap_push', 'swung', 'halftime'],
    jazz: ['swung_hard', 'swung'],
    cinematic: ['straight', 'halftime'],
    rock: ['straight', 'halftime'],
    ambient: ['straight', 'lofi_lazy'],
  };
  const options = genreGrooves[genre] ?? ['straight'];
  const name = deterministicPick(`${seed}:groove-select`, options);
  return (MICROTIMING_TEMPLATES[name] ?? MICROTIMING_TEMPLATES.straight) as MicrotimingTemplate;
}

// ---------------------------------------------------------------------------
// Microtiming application
// ---------------------------------------------------------------------------

export function applyMicrotiming(
  note: { startBeat: number; velocity: number; voice: DrumVoice },
  groove: MicrotimingTemplate,
  profile: VelocityProfile,
  seed: string
): { startBeat: number; velocity: number } {
  const sixteenthIndex = Math.round(note.startBeat * 4) % 16;

  let timingOffset = groove.offsets[sixteenthIndex] ?? 0;
  // Add human jitter
  if (deterministicUnit(`${seed}:jitter-${note.startBeat}`) < 0.2) {
    timingOffset += deterministicRange(`${seed}:jit-${note.startBeat}`, -0.015, 0.015);
  }

  let velocity = note.velocity;
  const accentMul = profile.accents[sixteenthIndex] ?? 0.7;
  velocity *= accentMul;

  // Ghost note probability
  if (deterministicUnit(`${seed}:ghost-${note.startBeat}`) < profile.ghostProb) {
    velocity = profile.ghostVel * (0.8 + deterministicUnit(`${seed}:ghost-vel-${note.startBeat}`) * 0.4);
  }

  return {
    startBeat: Math.max(0, note.startBeat + timingOffset),
    velocity: Math.min(1, Math.max(0.05, velocity)),
  };
}

// ---------------------------------------------------------------------------
// Pattern generators
// ---------------------------------------------------------------------------

function getVoicePitch(voice: DrumVoice, variation: number): number {
  const pitchMap: Record<DrumVoice, number[]> = {
    kick: [36],
    snare: [38, 40],
    hihat: [42],
    openhat: [46],
    clap: [39],
    crash: [49, 57],
    ride: [51, 53],
    tom: [47, 45, 43, 41],
    percussion: [56, 54, 69],
  };
  const pitches = pitchMap[voice] ?? [36];
  return pitches[variation % pitches.length] ?? pitches[0]!;
}

export function generateKickPattern(bars: number, energy: number, genre: string, seed: string): { startBeat: number; velocity: number }[] {
  const patterns = GENRE_KICK_PATTERNS[genre] ?? GENRE_KICK_PATTERNS.lofi!;
  const hits: { startBeat: number; velocity: number }[] = [];

  for (let bar = 0; bar < bars; bar++) {
    // Vary patterns across bars for interest
    const patternIdx = deterministicInt(`${seed}:kick-pat-${bar}`, 0, patterns.length - 1);
    const pattern = patterns[patternIdx]!;

    for (let i = 0; i < pattern.hits.length; i++) {
      const pos = pattern.hits[i]!;
      const vel = pattern.velocities[i] ?? 0.8;

      // Skip some hits in low-energy sections
      if (energy < 0.4 && pos !== 0 && deterministicUnit(`${seed}:kick-skip-${bar}-${i}`) < 0.3) continue;

      hits.push({
        startBeat: bar * 4 + pos / 4,
        velocity: vel * (0.85 + energy * 0.15),
      });
    }

    // Add ghost kicks for groove in high-energy sections
    if (energy > 0.7 && deterministicUnit(`${seed}:kick-ghost-${bar}`) < 0.25) {
      const ghostPos = deterministicPick(`${seed}:kick-ghost-pos-${bar}`, [3, 7, 11, 15]);
      hits.push({
        startBeat: bar * 4 + ghostPos / 4,
        velocity: 0.3 + energy * 0.1,
      });
    }
  }
  return hits;
}

export function generateSnarePattern(bars: number, energy: number, sectionType: string, genre: string, seed: string): { startBeat: number; velocity: number; voice: DrumVoice }[] {
  if (sectionType === 'intro' && energy < 0.3) return [];
  if (sectionType === 'break' && energy < 0.2) return [];

  const patterns = GENRE_SNARE_PATTERNS[genre] ?? GENRE_SNARE_PATTERNS.lofi!;
  const hits: { startBeat: number; velocity: number; voice: DrumVoice }[] = [];

  for (let bar = 0; bar < bars; bar++) {
    const patternIdx = deterministicInt(`${seed}:snare-pat-${bar}`, 0, patterns.length - 1);
    const pattern = patterns[patternIdx]!;

    for (let i = 0; i < pattern.hits.length; i++) {
      const pos = pattern.hits[i]!;
      const vel = pattern.velocities[i] ?? 0.85;
      hits.push({
        startBeat: bar * 4 + pos / 4,
        velocity: vel,
        voice: 'snare',
      });
    }

    // Ghost snares for groove
    if (pattern.ghostHits && energy > 0.4) {
      for (const ghostPos of pattern.ghostHits) {
        if (deterministicUnit(`${seed}:snare-ghost-${bar}-${ghostPos}`) < energy * 0.4) {
          hits.push({
            startBeat: bar * 4 + ghostPos / 4,
            velocity: 0.2 + deterministicUnit(`${seed}:sg-vel-${bar}-${ghostPos}`) * 0.15,
            voice: 'snare',
          });
        }
      }
    }
  }
  return hits;
}

export function generateHihatPattern(bars: number, energy: number, genre: string, groove: MicrotimingTemplate, seed: string): { startBeat: number; velocity: number; voice: DrumVoice }[] {
  const patterns = GENRE_HIHAT_PATTERNS[genre] ?? GENRE_HIHAT_PATTERNS.lofi!;
  const hits: { startBeat: number; velocity: number; voice: DrumVoice }[] = [];

  // Chill kits stay on the sparse pattern even when chorus energy is high.
  const chillHats = genre === 'lofi' || genre === 'ambient';
  const patternIdx = chillHats
    ? Math.min(patterns.length - 1, 1)
    : energy > 0.7 ? 0 : Math.min(patterns.length - 1, deterministicInt(`${seed}:hat-idx`, 0, patterns.length - 1));
  const pattern = patterns[patternIdx] ?? patterns[0]!;

  for (let bar = 0; bar < bars; bar++) {
    for (let i = 0; i < pattern.positions.length; i++) {
      const pos = pattern.positions[i]!;
      const isOpen = pattern.open.includes(pos);
      const baseVel = pattern.velocityCurve[i] ?? 0.6;

      // Velocity variation for human feel
      const velVariation = deterministicRange(`${seed}:hat-vel-${bar}-${i}`, -0.08, 0.08);

      hits.push({
        startBeat: bar * 4 + pos / 4,
        velocity: Math.min(1, Math.max(0.1, baseVel + velVariation)),
        voice: isOpen ? 'openhat' : 'hihat',
      });
    }

    // Add hi-hat rolls in high energy (trap-style)
    if (genre === 'hiphop' && energy > 0.75 && deterministicUnit(`${seed}:hat-roll-${bar}`) < 0.2) {
      const rollStart = deterministicPick(`${seed}:roll-start-${bar}`, [8, 12]);
      for (let r = 0; r < 4; r++) {
        hits.push({
          startBeat: bar * 4 + (rollStart + r) / 4,
          velocity: 0.5 + r * 0.1,
          voice: 'hihat',
        });
      }
    }
  }
  return hits;
}

export function generateDrumFill(
  barIndex: number,
  energy: number,
  genre: string,
  seed: string,
): PhraseNote[] {
  if (deterministicUnit(`${seed}:fill-chance`) > energy * 0.6 + 0.1) return [];

  const fillIdx = deterministicInt(`${seed}:fill-select`, 0, DRUM_FILL_LIBRARY.length - 1);
  const fill = DRUM_FILL_LIBRARY[fillIdx]!;
  const notes: PhraseNote[] = [];

  let tomVariation = 0;
  for (const hit of fill.notes) {
    const beatPos = barIndex * 4 + hit.position / 4;
    let pitch: number;

    if (hit.voice === 'tom') {
      pitch = getVoicePitch('tom', tomVariation++);
    } else {
      pitch = getVoicePitch(hit.voice, 0);
    }

    notes.push({
      pitch,
      startBeat: beatPos,
      duration: hit.voice === 'crash' ? 1.0 : 0.2,
      velocity: hit.velocity * (0.8 + energy * 0.2),
    });
  }

  return notes;
}

function notesFromSixteenthGrid(
  hits: number[],
  bars: number,
  pitch: number,
  duration: number,
  accents: number[],
  swing: number,
  baseVel: number,
  articulation?: ArticulationType
): PhraseNote[] {
  const notes: PhraseNote[] = [];
  for (let bar = 0; bar < bars; bar++) {
    for (const hit of hits) {
      const sixteenth = ((hit % 16) + 16) % 16;
      let startBeat = bar * 4 + sixteenth * 0.25;
      if (sixteenth % 2 === 1) startBeat += swing * 0.12;
      const vel = baseVel * (accents[sixteenth] ?? 0.7);
      notes.push({
        pitch,
        startBeat,
        duration,
        velocity: Math.min(1, Math.max(0.08, vel)),
        ...(articulation ? { articulation } : {})
      });
    }
  }
  return notes;
}

function generateDrumTrackFromGroovePlan(
  bars: number,
  sectionType: string,
  energy: number,
  seed: string,
  groovePlan: SectionGroovePlan
): PhraseNote[] {
  const pattern = groovePlan.drumPattern;
  const accents = groovePlan.accents.length > 0 ? groovePlan.accents : Array(16).fill(0.75);
  const swing = groovePlan.swing;
  const allNotes: PhraseNote[] = [
    ...notesFromSixteenthGrid(pattern.kickHits, bars, 36, 0.4, accents, swing, 0.78 + energy * 0.18),
    ...notesFromSixteenthGrid(pattern.snareHits, bars, 38, 0.3, accents, swing, 0.72 + energy * 0.2),
    ...notesFromSixteenthGrid(pattern.hihatPositions, bars, 42, 0.15, accents, swing, 0.5 + energy * 0.2),
    ...notesFromSixteenthGrid(pattern.openhatPositions, bars, 46, 0.45, accents, swing, 0.55 + energy * 0.15),
    ...notesFromSixteenthGrid(pattern.ghostNotePositions, bars, 38, 0.12, accents, swing, 0.22, 'ghost')
  ];

  if ((sectionType === 'chorus' || sectionType === 'drop') && energy > 0.6) {
    allNotes.push({ pitch: 49, startBeat: 0, duration: 2, velocity: 0.85 + energy * 0.1 });
  }

  const lastBar = (bars - 1) * 4;
  if (bars >= 2 && energy > 0.55 && deterministicUnit(`${seed}:fill`) < 0.4) {
    for (let s = 10; s < 16; s += 2) {
      allNotes.push({
        pitch: 38,
        startBeat: lastBar + s * 0.25,
        duration: 0.12,
        velocity: 0.55 + (s / 16) * 0.3
      });
    }
  }

  return allNotes.sort((a, b) => a.startBeat - b.startBeat);
}

// ---------------------------------------------------------------------------
// Main drum track generator
// ---------------------------------------------------------------------------

export function generateDrumTrack(
  bars: number,
  sectionType: string,
  energy: number,
  genre: string,
  seed: string,
  groovePlan?: SectionGroovePlan,
): PhraseNote[] {
  if (groovePlan) {
    return generateDrumTrackFromGroovePlan(bars, sectionType, energy, seed, groovePlan);
  }
  const groove = selectGroove(genre, `${seed}:groove`);
  const kickProfile = VELOCITY_PROFILES.kick!;
  const snareProfile = VELOCITY_PROFILES.snare!;
  const hatProfile = VELOCITY_PROFILES.hihat!;

  const kicks = generateKickPattern(bars, energy, genre, `${seed}:kick`);
  const snares = generateSnarePattern(bars, energy, sectionType, genre, `${seed}:snare`);
  const hats = generateHihatPattern(bars, energy, genre, groove, `${seed}:hat`);

  const allNotes: PhraseNote[] = [];

  // Kick drum
  for (const k of kicks) {
    const timed = applyMicrotiming({ ...k, voice: 'kick' }, groove, kickProfile, `${seed}:t-kick-${k.startBeat}`);
    allNotes.push({
      pitch: 36,
      startBeat: timed.startBeat,
      duration: 0.4,
      velocity: timed.velocity,
    });
  }

  // Snare
  for (const s of snares) {
    const timed = applyMicrotiming(s, groove, snareProfile, `${seed}:t-snare-${s.startBeat}`);
    allNotes.push({
      pitch: s.velocity < 0.35 ? 38 : 38, // ghost vs accent same pitch, different velocity
      startBeat: timed.startBeat,
      duration: 0.3,
      velocity: timed.velocity,
    });
  }

  // Hi-hats
  for (const h of hats) {
    const profile = h.voice === 'openhat' ? hatProfile : hatProfile;
    const timed = applyMicrotiming({ startBeat: h.startBeat, velocity: h.velocity, voice: h.voice }, groove, profile, `${seed}:t-hat-${h.startBeat}`);
    const pitch = h.voice === 'openhat' ? 46 : 42;
    allNotes.push({
      pitch,
      startBeat: timed.startBeat,
      duration: h.voice === 'openhat' ? 0.5 : 0.15,
      velocity: timed.velocity,
    });
  }

  // Crash on beat 1 of first bar for sections that need it
  if ((sectionType === 'chorus' || sectionType === 'drop') && energy > 0.6) {
    allNotes.push({
      pitch: 49,
      startBeat: 0,
      duration: 2.0,
      velocity: 0.85 + energy * 0.1,
    });
  }

  // Ride cymbal in bridge/interlude sections
  if ((sectionType === 'bridge' || sectionType === 'interlude') && energy > 0.3) {
    for (let bar = 0; bar < bars; bar++) {
      for (let beat = 0; beat < 4; beat += 2) {
        if (deterministicUnit(`${seed}:ride-${bar}-${beat}`) < 0.6) {
          allNotes.push({
            pitch: 51,
            startBeat: bar * 4 + beat,
            duration: 1.5,
            velocity: 0.5 + energy * 0.2,
          });
        }
      }
    }
  }

  // Drum fills at section boundaries (last bar of every 4 or 8 bars)
  const fillInterval = energy > 0.7 ? 4 : 8;
  for (let bar = fillInterval - 1; bar < bars; bar += fillInterval) {
    const fillNotes = generateDrumFill(bar, energy, genre, `${seed}:fill-${bar}`);
    allNotes.push(...fillNotes);
  }

  return allNotes.sort((a, b) => a.startBeat - b.startBeat);
}
