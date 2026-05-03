/**
 * Production-grade harmonic and rhythmic helpers for MIDI generation.
 * Used by midiGenerator, generationVariation, and genreEngine hooks.
 */

import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';
import type { ArrangementSection, MusicStyle } from '../common/types';

import { pickSymbolicPresetProgression } from './harmonicTransform';

/** Subset of `GenreConfig` — avoids import cycle with genreEngine. */
export interface GrooveGenreLike {
  id: string;
  swing: number;
  timingHumanize: number;
}

export const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11
};

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

/** @deprecated Prefer `harmonicTransform.SYMBOLIC_PROGRESSION_PRESETS` (+ transformation layer). */
export const HARMONIC_PROGRESSION_PRESETS = {
  lofi: [
    ['Am9', 'Dm9', 'G13', 'Cmaj9'],
    ['Am7', 'Em7', 'Fmaj7', 'G13']
  ],
  emotional: [['Cmaj7', 'G/B', 'Am9', 'Fmaj7'], ['Fmaj7', 'C/E', 'Dm9', 'Bbmaj7']]
} as const;

export interface SectionLayerRule {
  density: number;
  velocityScale: number;
  octaveBoost: boolean;
}

/** Section-aware density / velocity for arrangement realism. */
export const SECTION_RULES: Record<ArrangementSection, SectionLayerRule> = {
  intro: { density: 0.3, velocityScale: 0.72, octaveBoost: false },
  verse: { density: 0.6, velocityScale: 0.88, octaveBoost: false },
  chorus: { density: 1, velocityScale: 1, octaveBoost: true },
  bridge: { density: 0.55, velocityScale: 0.82, octaveBoost: false },
  outro: { density: 0.35, velocityScale: 0.68, octaveBoost: false },
  build: { density: 0.85, velocityScale: 0.94, octaveBoost: true },
  break: { density: 0.25, velocityScale: 0.62, octaveBoost: false }
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function splitSlash(symbol: string): { main: string; bass?: string } {
  const trimmed = symbol.trim();
  const idx = trimmed.lastIndexOf('/');
  if (idx <= 0) {
    return { main: trimmed };
  }
  const bassPart = trimmed.slice(idx + 1).trim();
  if (!/^[A-G](?:#|b)?$/i.test(bassPart)) {
    return { main: trimmed };
  }
  return { main: trimmed.slice(0, idx).trim(), bass: bassPart };
}

function normalizeNoteName(token: string): string {
  const t = token.trim();
  return t.length ? t[0]!.toUpperCase() + t.slice(1) : 'C';
}

/** Root letter + accidental from chord symbol main part (before /). */
export function parseChordRootName(symbol: string): string {
  const { main } = splitSlash(symbol);
  const m = main.match(/^([A-G](?:#|b)?)/i);
  return m ? normalizeNoteName(m[1] ?? 'C') : 'C';
}

export function transposeRootToken(rootToken: string, semitones: number): string {
  const name = normalizeNoteName(rootToken);
  const pc = NOTE_TO_SEMITONE[name];
  if (pc === undefined) {
    return rootToken;
  }
  const next = (pc + semitones + 120) % 12;
  return NOTE_NAMES[next] ?? 'C';
}

/** Transpose a chord symbol diatonically in name space (keeps quality / extensions / slash). */
export function transposeChordSymbol(symbol: string, semitones: number): string {
  const { main, bass } = splitSlash(symbol);
  const mainMatch = main.match(/^([A-G](?:#|b)?)(.*)$/i);
  if (!mainMatch) {
    return symbol;
  }
  const newRoot = transposeRootToken(mainMatch[1] ?? 'C', semitones);
  const body = mainMatch[2] ?? '';
  const left = `${newRoot}${body}`;
  if (!bass) {
    return left;
  }
  return `${left}/${transposeRootToken(bass, semitones)}`;
}

/**
 * Canonical symbolic loop for a key/style (preset only — section transforms applied in midi pipeline).
 */
export function generateChordProgression(
  tonic: string,
  _isMinor: boolean,
  token: string,
  styleOrPool: MusicStyle | 'lofi' | 'emotional' | 'auto' = 'auto'
): string[] {
  const styleResolved: MusicStyle =
    styleOrPool === 'auto'
      ? (deterministicUnit(`${token}:prog-pool`) < 0.38 ? 'cinematic' : 'lofi')
      : styleOrPool === 'emotional'
        ? 'cinematic'
        : (styleOrPool as MusicStyle);
  const pickTok =
    styleOrPool === 'emotional'
      ? `${token}:emotion`
      : styleOrPool === 'lofi' && typeof styleResolved === 'string'
        ? `${token}:lofi`
        : `${token}:${styleResolved}`;
  return pickSymbolicPresetProgression(tonic, pickTok, styleResolved, 'prog');
}

interface VoicingMotionLite {
  kind?: 'smooth' | 'open' | 'cluster';
}

/** Per-bar expressive shaping layered on harmonic section rules (velocity / note density / extra doubles). */
export interface ExpressiveBarShape {
  /** Multiplier for note velocities (~0.5–1.15). */
  velocityMul: number;
  /** >1 fuller texture, &lt;1 sparser gestures. */
  densityMul: number;
  /** 0–1 bias toward harmonic doubling (pads / octave air). */
  layeringBias: number;
}

/**
 * Squared-motion cost minimized over all voice↔voice bijections (same cardinality).
 */
function minSquaredMotionAcrossPermutations(prevSorted: readonly number[], nextAscending: readonly number[]): number {
  const a = [...prevSorted].sort((x, y) => x - y);
  const b = [...nextAscending].sort((x, y) => x - y);
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) {
    return n + m === 0 ? 0 : 1e12;
  }
  if (n !== m || n > 9) {
    return greedySquaredMotionAcrossVoices(prevSorted, nextAscending);
  }

  let best = Number.POSITIVE_INFINITY;

  function costForPerm(permIdx: readonly number[]): number {
    let s = 0;
    for (let i = 0; i < n; i += 1) {
      const ai = a[i];
      const j = permIdx[i];
      const bi = j !== undefined ? b[j] : undefined;
      if (ai === undefined || bi === undefined) {
        return 1e12;
      }
      const d = bi - ai;
      s += d * d;
    }
    return s;
  }

  function visit(depth: number, usedMask: number, permIdx: number[]): void {
    if (depth >= n) {
      best = Math.min(best, costForPerm(permIdx));
      return;
    }
    for (let j = 0; j < n; j += 1) {
      const bit = 1 << j;
      if (usedMask & bit) {
        continue;
      }
      permIdx[depth] = j;
      visit(depth + 1, usedMask | bit, permIdx);
    }
  }

  visit(0, 0, new Array<number>(n));
  return best;
}

/** Greedy one-to-nearest-many assignment when cardinalities diverge or n is large. */
function greedySquaredMotionAcrossVoices(prevAscending: readonly number[], nextAscending: readonly number[]): number {
  let rem = [...nextAscending].sort((a, b) => a - b);
  let cost = 0;
  const prev = [...prevAscending].sort((a, b) => a - b);
  for (const p of prev) {
    let bestPair = Infinity;
    let idx = -1;
    rem.forEach((r, i) => {
      const d = r - p;
      const dd = d * d;
      if (dd < bestPair) {
        bestPair = dd;
        idx = i;
      }
    });
    if (idx < 0) {
      continue;
    }
    cost += bestPair;
    rem.splice(idx, 1);
  }
  return cost;
}

function anchorChordRowAscending(uniqueSortedAsc: readonly number[], registerMid: number): readonly number[] {
  if (uniqueSortedAsc.length === 0) {
    return [registerMid, registerMid + 4, registerMid + 7];
  }
  const pcs = [...uniqueSortedAsc].sort((a, b) => a - b);
  const centerRaw = pcs.reduce((s, n) => s + n, 0) / pcs.length;
  const adjust = Math.round((registerMid - centerRaw) / 12) * 12;
  return pcs.map((m) => m + adjust);
}

function collectOctaveNudgeVariants(baseAscending: readonly number[], maxVariants: number): number[][] {
  const row = [...baseAscending].sort((a, b) => a - b);
  if (row.length === 0 || maxVariants <= 0) {
    return [];
  }
  const capped = Math.min(row.length, 6);
  const slice = row.slice(0, capped);
  const opts: readonly number[] = [-24, -12, 0, 12, 24];
  const out: number[][] = [];
  const dedupe = new Set<string>();

  const pushSorted = (arr: readonly number[]): void => {
    const s = [...arr].sort((a, b) => a - b);
    const key = s.join('|');
    if (dedupe.has(key) || out.length >= maxVariants) {
      return;
    }
    dedupe.add(key);
    out.push(s);
  };

  function rec(depth: number, acc: number[]): void {
    if (out.length >= maxVariants) {
      return;
    }
    if (depth >= slice.length) {
      pushSorted(acc);
      return;
    }
    const midi = slice[depth]!;
    for (const o of opts) {
      if (out.length >= maxVariants) {
        return;
      }
      acc.push(midi + o);
      rec(depth + 1, acc);
      acc.pop();
    }
  }

  pushSorted(slice);
  rec(0, []);
  return out;
}

/** Minimize motion from previous voiced chord to next chord — octave placement + permutation pairing. */
export function voiceLead(
  prevVoicing: readonly number[] | null,
  nextChordNotesSorted: readonly number[],
  registerMid: number = 60,
  motion?: VoicingMotionLite['kind']
): number[] {
  const nextUnique = [...new Set(nextChordNotesSorted)].sort((a, b) => a - b);
  const baseAscending =
    nextUnique.length > 0 ? anchorChordRowAscending(nextUnique, registerMid) : [registerMid, registerMid + 4, registerMid + 7];

  const shiftCandidates: readonly number[] =
    motion === 'open' ? [-36, -24, -12, 0, 12, 24, 36] : motion === 'cluster' ? [-12, 0, 12] : [-24, -12, 0, 12, 24];

  if (!prevVoicing?.length) {
    let trial = [...baseAscending];
    const center = trial.reduce((s, n) => s + n, 0) / Math.max(1, trial.length);
    const adjust = Math.round((registerMid - center) / 12) * 12;
    trial = trial.map((m) => m + adjust).sort((a, b) => a - b);
    return trial;
  }

  const prevSorted = [...prevVoicing].sort((a, b) => a - b);
  let best: number[] = [...baseAscending].sort((a, b) => a - b);
  let bestCost = Number.POSITIVE_INFINITY;

  const scoreCandidate = (rowAscSorted: readonly number[]): number =>
    minSquaredMotionAcrossPermutations(prevSorted, rowAscSorted) +
    Math.abs(rowAscSorted.reduce((s, v) => s + v, 0) / Math.max(rowAscSorted.length, 1) - registerMid) * 0.04;

  const considerCandidate = (rowAscRaw: readonly number[]): void => {
    let trial = [...rowAscRaw].sort((a, b) => a - b);
    if (motion === 'open' && trial.length >= 2) {
      const hi = trial[trial.length - 1] ?? registerMid;
      trial = trial.map((m, i) => (i === trial.length - 1 ? hi + 12 : m)).sort((a, b) => a - b);
    } else if (motion === 'cluster' && trial.length >= 2) {
      const mid = trial[Math.floor(trial.length / 2)] ?? registerMid;
      trial = trial.map((m) => Math.round(mid + (m - mid) * 0.72)).sort((a, b) => a - b);
    }
    const cost = scoreCandidate(trial);
    if (cost < bestCost) {
      bestCost = cost;
      best = [...trial];
    }
  };

  const variantCap =
    motion === 'open' ? 120 : motion === 'cluster' ? 72 : Math.min(baseAscending.length <= 5 ? 240 : 80, 240);

  for (const shift of shiftCandidates) {
    const shiftedBase = [...baseAscending].map((m) => m + shift).sort((a, b) => a - b);
    for (const row of collectOctaveNudgeVariants(shiftedBase, variantCap)) {
      considerCandidate(row);
    }
  }

  return best.sort((a, b) => a - b);
}

export interface BassBarSpec {
  barTime: number;
  /** MIDI notes in bar-local beat offsets (0–4). */
  events: { midi: number; beat: number; duration: number; velocityMul: number }[];
}

/** Rhythmic feel for harmonic bass sequencing (deterministic from seed + genre). */
export type BassGrooveStyle = 'round' | 'syncopated' | 'pulse' | 'anticipatory';

function bassGrooveForGenre(
  section: ArrangementSection,
  density: number,
  genreId: string | undefined,
  seed: string
): BassGrooveStyle {
  const g = (genreId ?? 'lofi').toLowerCase();
  if (g === 'punjabi') {
    return density > 0.64 || deterministicUnit(`${seed}:bg:pj`) > 0.38 ? 'pulse' : 'syncopated';
  }
  if (g === 'lofi') {
    return deterministicUnit(`${seed}:bg:lofi`) > 0.54 ? 'round' : deterministicUnit(`${seed}:bg:l2`) > 0.35 ? 'anticipatory' : 'syncopated';
  }
  return deterministicUnit(`${seed}:bg:d`) > 0.52 ? 'anticipatory' : 'syncopated';
}

/** Semitone below next root (classic approach); alternate above if that lands closer to current bass. */
export function chromaticApproach(currentBassMidi: number, nextRootMidi: number): number {
  const below = nextRootMidi - 1;
  const above = nextRootMidi + 1;
  const pick =
    Math.abs(below - currentBassMidi) <= Math.abs(above - currentBassMidi) ? below : above;
  return clamp(pick, 28, 64);
}

/**
 * Harmonic bass: genre-dependent pocket (round / syncopated / eighth pulse / anticipatory ghosts).
 * Optionally sneaks chromatic anticipation just before beat 4 for forward motion into the next chord.
 */
export function generateBass(
  barTime: number,
  currentChordRootMidi: number,
  currentFifthMidi: number,
  nextChordRootMidi: number,
  section: ArrangementSection,
  density: number,
  seed: string,
  genreId?: string
): BassBarSpec {
  void barTime;

  const strongRoot = clamp(currentChordRootMidi, 28, 55);
  const fifth = clamp(currentFifthMidi, 28, 58);
  const nextRoot = clamp(nextChordRootMidi, 28, 55);
  const approach = chromaticApproach(strongRoot, nextRoot);

  const jumpOctave = deterministicUnit(`${seed}:bass-oct`) > 0.72 && section === 'chorus';
  const r0 = jumpOctave ? strongRoot + 12 : strongRoot;
  const rFifth = jumpOctave ? fifth + 12 : fifth;

  const groove = bassGrooveForGenre(section, density, genreId, seed);

  /** Sixteenth-tone anticipation pulling toward next harmonic area (deterministic octave). */
  const anticMidi = clamp(approach, 26, 60);
  const events: BassBarSpec['events'] = [];

  const pushAnticipation = density > 0.32 && section !== 'outro' && groove !== 'round';
  if (pushAnticipation) {
    events.push({
      midi: anticMidi,
      beat: deterministicUnit(`${seed}:b-ant`) > 0.55 ? 3.75 : 3.625,
      duration: deterministicUnit(`${seed}:b-ant-d`) > 0.48 ? 0.11 : 0.08,
      velocityMul: 0.64 + deterministicUnit(`${seed}:b-ant-v`) * 0.12
    });
  }

  switch (groove) {
    case 'round':
      events.push({ midi: r0, beat: 0, duration: 0.24, velocityMul: 1 });
      if (density > 0.42 && section !== 'intro') {
        events.push({ midi: rFifth, beat: 1.5, duration: 0.18, velocityMul: 0.86 });
      }
      if (density > 0.33 && section !== 'outro') {
        events.push({ midi: clamp(approach, 28, 58), beat: 3.5, duration: 0.12, velocityMul: 0.74 });
      }
      break;
    case 'syncopated':
      events.push({ midi: r0, beat: 0, duration: 0.2, velocityMul: 1 });
      if (density > 0.4 && section !== 'intro') {
        events.push({ midi: rFifth, beat: 1.375, duration: 0.16, velocityMul: 0.78 });
      }
      if (deterministicUnit(`${seed}:b-snc`) > 0.35) {
        events.push({ midi: r0, beat: 2.25, duration: 0.1, velocityMul: 0.74 });
      }
      if (!pushAnticipation && density > 0.38) {
        events.push({ midi: clamp(approach, 28, 58), beat: 3.5, duration: 0.12, velocityMul: 0.71 });
      }
      break;
    case 'pulse':
      events.push({ midi: r0, beat: 0, duration: 0.18, velocityMul: 1 });
      if (density > 0.5) {
        events.push({ midi: rFifth, beat: 1.0, duration: 0.09, velocityMul: 0.74 });
      }
      events.push({ midi: r0, beat: 2.0, duration: 0.13, velocityMul: 0.94 });
      if (density > 0.45) {
        events.push({ midi: rFifth, beat: 3.0, duration: 0.1, velocityMul: 0.76 });
      }
      break;
    case 'anticipatory':
    default:
      events.push({ midi: r0, beat: 0, duration: 0.22, velocityMul: 1 });
      if (section !== 'intro' && deterministicUnit(`${seed}:b-anc-sk`) > 0.42) {
        events.push({
          midi: clamp(rFifth + (deterministicUnit(`${seed}:b-ft`) > 0.62 ? -2 : -1), 28, 60),
          beat: deterministicUnit(`${seed}:b-ant2`) > 0.54 ? 1.75 : 1.875,
          duration: 0.12,
          velocityMul: 0.71
        });
      }
      if (density > 0.44 && section !== 'intro') {
        events.push({ midi: rFifth, beat: 2.5, duration: 0.14, velocityMul: 0.82 });
      }
      if (!pushAnticipation && density > 0.38) {
        events.push({ midi: clamp(approach, 28, 58), beat: 3.5, duration: 0.12, velocityMul: 0.73 });
      }
      break;
  }

  if (groove !== 'pulse' && section === 'verse' && density > 0.55 && deterministicUnit(`${seed}:bass-pickup`) > 0.5) {
    events.push({ midi: r0, beat: 2.5, duration: 0.13, velocityMul: 0.76 });
  }

  /** Pocket anchor: always a backbeat-weighted hit on 2 when density isn't ultra-sparse. */
  if (density > 0.16 && section !== 'intro') {
    const hasNearTwo = events.some((e) => Math.abs(e.beat - 2) < 0.18);
    if (!hasNearTwo) {
      events.push({ midi: r0, beat: 2, duration: 0.13, velocityMul: 0.71 });
    }
  }

  /** Dedupe same beat+hits that slipped in twice (anticipation variants). */
  const keyed = [...events].sort((a, b) => a.beat - b.beat);
  const uniq: BassBarSpec['events'] = [];
  keyed.forEach((ev) => {
    const collide = uniq.find((x) => Math.abs(x.beat - ev.beat) < 0.04 && Math.abs(x.midi - ev.midi) === 0);
    if (!collide) {
      uniq.push(ev);
    }
  });

  uniq.sort((a, b) => a.beat - b.beat);
  return { barTime, events: uniq };
}

export interface DrumHitSpec {
  pitch: number;
  beatInBar: number;
  duration: number;
  velocityMul: number;
  kind: 'kick' | 'snare' | 'hat' | 'ghost' | 'perc';
}

/**
 * Section-aware drum hits for one bar (beat offsets 0–4). Caller maps barTime.
 */
export function generateDrums(
  section: ArrangementSection,
  barIndexInSection: number,
  barLengthInSection: number,
  intensity: number,
  drumComplexity: number,
  seed: string
): { hits: DrumHitSpec[]; swing: number } {
  const hits: DrumHitSpec[] = [];
  const isLastBar = barIndexInSection === barLengthInSection - 1;
  const isFirstBar = barIndexInSection === 0;

  const swing = clamp(0.08 + drumComplexity * 0.22 + (section === 'chorus' ? 0.06 : 0), 0.06, 0.36);
  const grooveVel = [0.92, 0.78, 0.56, 0.72, 0.64, 0.5, 0.7, 0.58];

  const pushHat = section === 'chorus' || drumComplexity > 0.65;
  let hatSteps =
    section === 'intro'
      ? [1, 3]
      : section === 'outro'
        ? [0, 2]
        : pushHat
          ? [0.5, 1, 1.5, 2.5, 3, 3.5]
          : [0.5, 1.5, 2.5, 3.5];

  if (deterministicUnit(`${seed}:hat-var:${barIndexInSection}`) > 0.55) {
    hatSteps = [...hatSteps, barIndexInSection % 2 === 0 ? 3.75 : 0.25].sort((a, b) => a - b);
  }

  const kickProb = section === 'intro' && isFirstBar ? 0.35 : 0.85;
  if (deterministicUnit(`${seed}:kick:${barIndexInSection}`) < kickProb) {
    hits.push({
      pitch: 36,
      beatInBar: 0,
      duration: 0.14,
      velocityMul: grooveVel[0]! * (0.85 + intensity * 0.12),
      kind: 'kick'
    });
  }

  if (section !== 'intro' && !(section === 'outro' && isLastBar)) {
    if (deterministicUnit(`${seed}:kick2:${barIndexInSection}`) < 0.35 + drumComplexity * 0.25) {
      hits.push({
        pitch: 36,
        beatInBar: 2.5,
        duration: 0.12,
        velocityMul: grooveVel[3]! * 0.75,
        kind: 'kick'
      });
    }
  }

  if (section !== 'intro') {
    hits.push({
      pitch: 38,
      beatInBar: 2,
      duration: 0.1,
      velocityMul: grooveVel[1]! * clamp(intensity * 0.9 + 0.08, 0.25, 1),
      kind: 'snare'
    });
  }

  if (section === 'chorus' || drumComplexity > 0.55) {
    hits.push({
      pitch: 38,
      beatInBar: 1.5,
      duration: 0.06,
      velocityMul: grooveVel[4]! * 0.55,
      kind: 'ghost'
    });
  }

  hatSteps.forEach((step, i) => {
    const openHat = section === 'chorus' && step >= 3.5;
    hits.push({
      pitch: openHat ? 46 : 42,
      beatInBar: step,
      duration: openHat ? 0.14 : 0.06,
      velocityMul: grooveVel[i % grooveVel.length]! * (0.55 + drumComplexity * 0.22),
      kind: 'hat'
    });
  });

  if (isLastBar && section !== 'intro') {
    hits.push(
      { pitch: 38, beatInBar: 3, duration: 0.05, velocityMul: 0.62, kind: 'snare' },
      { pitch: 49, beatInBar: 3.25, duration: 0.04, velocityMul: 0.48, kind: 'perc' },
      { pitch: 36, beatInBar: 3.5, duration: 0.1, velocityMul: 0.8, kind: 'kick' }
    );
  }

  return { hits, swing };
}

/**
 * Swing + micro-timing + per-note velocity humanization (deterministic).
 */
export function applyGroove<T extends { time: number; velocity?: number; duration?: number }>(
  notes: T[],
  genre: GrooveGenreLike,
  seedBase: string
): T[] {
  const isLofi = genre.id === 'lofi';
  const isPunjabi = genre.id === 'punjabi';
  const swingBars = isLofi ? genre.swing * 0.14 : isPunjabi ? genre.swing * 0.025 : genre.swing * 0.08;
  const humanScale = isLofi
    ? genre.timingHumanize * 0.032
    : isPunjabi
      ? genre.timingHumanize * 0.004
      : genre.timingHumanize * 0.012;

  return notes.map((n, i) => {
    const eighths = Math.round(n.time * 8);
    const phase = ((eighths % 8) + 8) % 8;
    const isOffEighth = phase % 2 === 1;
    const swingOffset = isOffEighth ? swingBars : 0;
    const human =
      humanScale > 0
        ? deterministicRange(`${seedBase}:groove:${n.time.toFixed(4)}:${i}`, -humanScale, humanScale)
        : 0;

    const velHum = deterministicRange(`${seedBase}:vel:${n.time.toFixed(4)}:${i}`, 0.86, 1.08);
    const baseVel = typeof n.velocity === 'number' ? n.velocity : 0.75;

    return {
      ...n,
      time: n.time + swingOffset + human,
      velocity: clamp(baseVel * velHum, 0.08, 1)
    };
  });
}

/** Per-bar energy multiplier (loops if shorter than bar count). */
export function barEnergyCurve(barIndexInSection: number): number {
  const curve = [0.62, 0.72, 0.82, 0.92, 1, 0.92, 0.78, 0.68];
  return curve[barIndexInSection % curve.length] ?? 1;
}

/** Layered expressive offsets on top of `barEnergyCurve` (within-section bar index). */
export function barExpressiveEnergy(barIndexInSection: number): ExpressiveBarShape {
  const base = barEnergyCurve(barIndexInSection);
  const inPhrase = ((barIndexInSection % 4) + 4) % 4;
  /** Bar 4 of each 4-bar cell: clearer closure + harmonic lift. */
  const phrasePulse = inPhrase === 3 ? 0.1 : inPhrase === 0 ? -0.05 : inPhrase === 2 ? 0.04 : 0;
  const slowWave = Math.sin((barIndexInSection / 5.5 + 0.2) * Math.PI);
  return {
    velocityMul: clamp(base * (1 + phrasePulse * 0.45 + slowWave * 0.045), 0.5, 1.14),
    densityMul: clamp(0.92 + phrasePulse + slowWave * 0.07, 0.64, 1.22),
    layeringBias: clamp(0.22 + base * 0.55 + (inPhrase === 3 ? 0.14 : inPhrase === 1 ? -0.04 : 0), 0.08, 0.93)
  };
}
