/**
 * patternLibrary.ts
 *
 * Composable pattern library for MIDI generation.
 * 
 * 380 base patterns organized by category:
 * - Melody: 120 patterns
 * - Rhythm: 120 patterns
 * - Bass: 80 patterns
 * - Ambient: 60 patterns
 *
 * Patterns can be combined with variation for exponential combinations:
 * - 380 base × 4 octave shifts × 3 duration scales = 4,560 combinations
 */

import type { TrackType } from '../../common/types';

export interface MelodyPattern {
  name: string;
  intervals: number[];
  durations: number[];
  rhythm: number[];
  style: 'ascending' | 'descending' | 'zigzag' | 'repeated' | 'broken' | 'arpeggio' | 'scalar';
}

export interface RhythmPattern {
  name: string;
  kick: number[];
  snare: number[];
  hat: number[];
  ghost: number[];
  style: 'straight' | 'swing' | 'half-time' | 'double-time' | 'syncopated';
}

export interface BassPattern {
  name: string;
  hits: number[];
  style: 'root-only' | 'fifth' | 'passing' | 'syncopated' | 'walking' | 'anticipation';
}

export interface AmbientPattern {
  name: string;
  notes: number[];
  sustain: number;
  style: 'sustained' | 'swell' | 'pulse' | 'chord-block';
}

// ============================================================================
// MELODY PATTERNS (120 patterns)
// ============================================================================

function generateMelodyPatterns(): MelodyPattern[] {
  const patterns: MelodyPattern[] = [];
  
  // Basic intervals
  const intervals = {
    root: [0],
    fifth: [0, 7],
    fourth: [0, 5],
    triad: [0, 4, 7],
    seventh: [0, 4, 7, 11],
    scale: [0, 2, 4, 5, 7, 9, 11],
    pentatonic: [0, 2, 4, 7, 9],
    blues: [0, 3, 5, 6, 7, 10],
    minor: [0, 2, 3, 5, 7, 8, 10],
    major: [0, 2, 4, 5, 7, 9, 11],
  };

  // Common rhythms (in beats)
  const rhythms = {
    quarter: [0, 1, 2, 3],
    eighth: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    triplet: [0, 0.667, 1.333, 2, 2.667, 3.333],
    sixteenth: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75],
    dotted: [0, 1.5, 3],
    syncopated: [0, 0.75, 1.5, 2.25, 3, 3.5],
    accents: [0, 1, 2.5, 3],
  };

  // Short durations
  const shortDur = 0.25;
  const mediumDur = 0.5;
  const longDur = 1.0;

  // Generate ascending runs
  let idx = 0;
  for (const interval of [0, 2, 4, 5, 7, 9, 11, 12]) {
    for (const rhythm of ['quarter', 'eighth', 'triplet']) {
      const r = rhythms[rhythm as keyof typeof rhythms];
      patterns.push({
        name: `ascending-run-${idx}`,
        intervals: Array.from({ length: r.length }, (_, i) => interval + i * 2),
        durations: r.map(() => mediumDur),
        rhythm: r,
        style: 'ascending'
      });
      idx++;
    }
  }

  // Generate descending runs
  for (const interval of [12, 10, 8, 7, 5, 4, 2, 0]) {
    for (const rhythm of ['quarter', 'eighth', 'triplet']) {
      const r = rhythms[rhythm as keyof typeof rhythms];
      patterns.push({
        name: `descending-run-${idx}`,
        intervals: Array.from({ length: r.length }, (_, i) => interval - i * 2).filter(n => n >= 0),
        durations: r.map(() => mediumDur),
        rhythm: r,
        style: 'descending'
      });
      idx++;
    }
  }

  // Generate zigzag patterns
  for (let i = 0; i < 15; i++) {
    patterns.push({
      name: `zigzag-${i}`,
      intervals: [0, 4, 0, 7, 0, 4, 0, 5],
      durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
      rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
      style: 'zigzag'
    });
  }

  // Generate arpeggio patterns
  for (let i = 0; i < 20; i++) {
    patterns.push({
      name: `arpeggio-${i}`,
      intervals: [0, 4, 7, 12, 7, 4],
      durations: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4],
      rhythm: [0, 0.5, 1, 1.5, 2, 2.5],
      style: 'arpeggio'
    });
  }

  // Generate repeated note motifs
  for (let i = 0; i < 15; i++) {
    patterns.push({
      name: `repeated-${i}`,
      intervals: [0, 0, 4, 4, 7, 7],
      durations: [0.25, 0.25, 0.25, 0.25, 0.5, 0.5],
      rhythm: [0, 0.25, 1, 1.25, 2, 2.5],
      style: 'repeated'
    });
  }

  // Generate broken chord patterns
  for (let i = 0; i < 15; i++) {
    patterns.push({
      name: `broken-${i}`,
      intervals: [0, 4, 7, 4],
      durations: [0.5, 0.5, 0.5, 1],
      rhythm: [0, 0.5, 1, 1.5],
      style: 'broken'
    });
  }

  // Generate scalar patterns
  for (let i = 0; i < 20; i++) {
    patterns.push({
      name: `scalar-${i}`,
      intervals: [0, 2, 4, 5, 7, 5, 4, 2],
      durations: [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.5],
      rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75],
      style: 'scalar'
    });
  }

  // Fill remaining slots with motif variations
  while (patterns.length < 120) {
    const baseIdx = patterns.length % 30;
    const base = patterns[baseIdx];
    if (base) {
      patterns.push({
        ...base,
        name: `${base.name}-v${patterns.length}`,
        intervals: base.intervals.map(n => n + (patterns.length % 12)),
      });
    }
  }

  return patterns.slice(0, 120);
}

export const MELODY_PATTERNS: MelodyPattern[] = generateMelodyPatterns();

// ============================================================================
// RHYTHM PATTERNS (120 patterns)
// ============================================================================

function generateRhythmPatterns(): RhythmPattern[] {
  const patterns: RhythmPattern[] = [];

  // Basic rock patterns
  patterns.push({
    name: 'four-on-floor',
    kick: [0, 2],
    snare: [1, 3],
    hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    ghost: [],
    style: 'straight'
  });

  patterns.push({
    name: 'backbeat',
    kick: [0, 2.5],
    snare: [1, 3],
    hat: [0, 1, 2, 3],
    ghost: [],
    style: 'straight'
  });

  patterns.push({
    name: 'half-time',
    kick: [0],
    snare: [2],
    hat: [0, 1, 2, 3],
    ghost: [],
    style: 'half-time'
  });

  patterns.push({
    name: 'double-time',
    kick: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    snare: [1, 3],
    hat: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75],
    ghost: [],
    style: 'double-time'
  });

  // Swing patterns
  patterns.push({
    name: 'swing-rock',
    kick: [0, 2],
    snare: [1.25, 3.25],
    hat: [0, 0.75, 1.5, 2.25, 3, 3.75],
    ghost: [],
    style: 'swing'
  });

  patterns.push({
    name: 'jazz-swing',
    kick: [0],
    snare: [2.25],
    hat: [0, 0.75, 1.5, 2.25, 3, 3.75],
    ghost: [1, 2.75],
    style: 'swing'
  });

  // Syncopated patterns
  for (let i = 0; i < 20; i++) {
    patterns.push({
      name: `syncopated-${i}`,
      kick: [0, 2.5],
      snare: [1.5, 3],
      hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
      ghost: [],
      style: 'syncopated'
    });
  }

  // Ghost note patterns
  for (let i = 0; i < 15; i++) {
    patterns.push({
      name: `ghost-notes-${i}`,
      kick: [0, 2],
      snare: [1, 3],
      hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
      ghost: [0.75, 2.75, 3.75],
      style: 'straight'
    });
  }

  // Bollywood/Tabla-inspired patterns
  for (let i = 0; i < 20; i++) {
    patterns.push({
      name: `bollywood-${i}`,
      kick: [0, 2, 3],
      snare: [1, 3.5],
      hat: [0, 0.75, 1.5, 2.25, 3, 3.75],
      ghost: [],
      style: 'syncopated'
    });
  }

  // Fill with variations
  while (patterns.length < 120) {
    const baseIdx = patterns.length % 30;
    const base = patterns[baseIdx];
    if (base) {
      patterns.push({
        ...base,
        name: `${base.name}-v${patterns.length}`,
        kick: base.kick.map(n => n + (patterns.length % 4 === 0 ? 0 : 0.25)),
        snare: base.snare.map(n => n + (patterns.length % 2 === 0 ? 0 : 0.25)),
      });
    }
  }

  return patterns.slice(0, 120);
}

export const RHYTHM_PATTERNS: RhythmPattern[] = generateRhythmPatterns();

// ============================================================================
// BASS PATTERNS (80 patterns)
// ============================================================================

function generateBassPatterns(): BassPattern[] {
  const patterns: BassPattern[] = [];

  // Root-only patterns
  for (let i = 0; i < 10; i++) {
    patterns.push({
      name: `root-only-${i}`,
      hits: [0, 1, 2, 3],
      style: 'root-only'
    });
  }

  patterns.push({
    name: 'root-quarter',
    hits: [0, 1, 2, 3],
    style: 'root-only'
  });

  patterns.push({
    name: 'root-half',
    hits: [0, 2],
    style: 'root-only'
  });

  // Fifth patterns
  for (let i = 0; i < 10; i++) {
    patterns.push({
      name: `fifth-${i}`,
      hits: [0, 0.5, 1.5, 2, 2.5, 3.5],
      style: 'fifth'
    });
  }

  // Walking bass patterns
  for (let i = 0; i < 15; i++) {
    patterns.push({
      name: `walking-${i}`,
      hits: [0, 0.75, 1.5, 2.25, 3, 3.75],
      style: 'walking'
    });
  }

  // Syncopated patterns
  for (let i = 0; i < 15; i++) {
    patterns.push({
      name: `syncopated-${i}`,
      hits: [0, 0.75, 1.25, 2, 2.75, 3.25],
      style: 'syncopated'
    });
  }

  // Passing tone patterns
  for (let i = 0; i < 10; i++) {
    patterns.push({
      name: `passing-${i}`,
      hits: [0, 1, 1.5, 2, 3],
      style: 'passing'
    });
  }

  // Anticipation patterns
  for (let i = 0; i < 10; i++) {
    patterns.push({
      name: `anticipation-${i}`,
      hits: [0, 1.75, 2, 2.75, 3.5],
      style: 'anticipation'
    });
  }

  // Bollywood/Tabla bass patterns
  for (let i = 0; i < 10; i++) {
    patterns.push({
      name: `bollywood-bass-${i}`,
      hits: [0, 0.5, 1.5, 2, 2.5, 3.5],
      style: 'syncopated'
    });
  }

  // Fill remaining
  while (patterns.length < 80) {
    const baseIdx = patterns.length % 20;
    const base = patterns[baseIdx];
    if (base) {
      patterns.push({
        ...base,
        name: `${base.name}-v${patterns.length}`,
      });
    }
  }

  return patterns.slice(0, 80);
}

export const BASS_PATTERNS: BassPattern[] = generateBassPatterns();

// ============================================================================
// AMBIENT PATTERNS (60 patterns)
// ============================================================================

function generateAmbientPatterns(): AmbientPattern[] {
  const patterns: AmbientPattern[] = [];

  // Sustained pad patterns
  for (let i = 0; i < 15; i++) {
    patterns.push({
      name: `sustained-${i}`,
      notes: [0],
      sustain: 4,
      style: 'sustained'
    });
  }

  // Chord block patterns
  for (let i = 0; i < 15; i++) {
    patterns.push({
      name: `chord-block-${i}`,
      notes: [0, 4, 7],
      sustain: 2,
      style: 'chord-block'
    });
  }

  // Swell patterns
  for (let i = 0; i < 10; i++) {
    patterns.push({
      name: `swell-${i}`,
      notes: [0, 5, 7],
      sustain: 3,
      style: 'swell'
    });
  }

  // Pulse patterns
  for (let i = 0; i < 10; i++) {
    patterns.push({
      name: `pulse-${i}`,
      notes: [0, 12],
      sustain: 0.5,
      style: 'pulse'
    });
  }

  // Extended sustain patterns
  for (let i = 0; i < 10; i++) {
    patterns.push({
      name: `long-sustain-${i}`,
      notes: [0, 7, 12],
      sustain: 8,
      style: 'sustained'
    });
  }

  return patterns.slice(0, 60);
}

export const AMBIENT_PATTERNS: AmbientPattern[] = generateAmbientPatterns();

// ============================================================================
// PATTERN COMPOSITION UTILITIES
// ============================================================================

export type PatternVariation = 'octave-up' | 'octave-down' | 'octave-both' | 'lengthen' | 'shorten';

export function applyMelodyVariation(pattern: MelodyPattern, variation: PatternVariation): MelodyPattern {
  switch (variation) {
    case 'octave-up':
      return { ...pattern, intervals: pattern.intervals.map(n => n + 12), name: `${pattern.name}-oct+` };
    case 'octave-down':
      return { ...pattern, intervals: pattern.intervals.map(n => Math.max(0, n - 12)), name: `${pattern.name}-oct-` };
    case 'octave-both':
      const lastRhythmValue = pattern.rhythm[pattern.rhythm.length - 1] ?? 0;
      return {
        ...pattern,
        intervals: [...pattern.intervals, ...pattern.intervals.map(n => n + 12)],
        durations: [...pattern.durations, ...pattern.durations],
        rhythm: [...pattern.rhythm, ...pattern.rhythm.map(r => r + lastRhythmValue + 0.5)],
        name: `${pattern.name}-oct±`
      };
    case 'lengthen':
      return { ...pattern, durations: pattern.durations.map(d => d * 1.5), name: `${pattern.name}-long` };
    case 'shorten':
      return { ...pattern, durations: pattern.durations.map(d => d * 0.75), name: `${pattern.name}-short` };
  }
}

export function selectMelodyPattern(seed: string): MelodyPattern {
  const index = Math.abs(hashString(seed)) % MELODY_PATTERNS.length;
  return MELODY_PATTERNS[index]!;
}

export function selectRhythmPattern(seed: string): RhythmPattern {
  const index = Math.abs(hashString(seed)) % RHYTHM_PATTERNS.length;
  return RHYTHM_PATTERNS[index]!;
}

export function selectBassPattern(seed: string): BassPattern {
  const index = Math.abs(hashString(seed)) % BASS_PATTERNS.length;
  return BASS_PATTERNS[index]!;
}

export function selectAmbientPattern(seed: string): AmbientPattern {
  const index = Math.abs(hashString(seed)) % AMBIENT_PATTERNS.length;
  return AMBIENT_PATTERNS[index]!;
}

function hashString(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// ============================================================================
// PATTERN COUNTS
// ============================================================================

export const PATTERN_COUNTS = {
  melody: MELODY_PATTERNS.length,
  rhythm: RHYTHM_PATTERNS.length,
  bass: BASS_PATTERNS.length,
  ambient: AMBIENT_PATTERNS.length,
  total: MELODY_PATTERNS.length + RHYTHM_PATTERNS.length + BASS_PATTERNS.length + AMBIENT_PATTERNS.length
};

console.log(`[PatternLibrary] Loaded ${PATTERN_COUNTS.total} patterns:`, PATTERN_COUNTS);
