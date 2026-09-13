import type { SongIntent, SectionHarmonyPlan, PhraseNote } from '../types';
import { deterministicUnit, deterministicRange, deterministicPick, deterministicInt } from '../prng';
import { prefersSustainedHarmony } from '../taste/genreFamily';

// ---------------------------------------------------------------------------
// Chord voicing styles — musical variety in harmonic presentation
// ---------------------------------------------------------------------------

type VoicingStyle = 'block' | 'broken' | 'arpeggio' | 'rhythmic' | 'staccato' | 'sustained';

interface ChordRhythmPattern {
  attacks: number[];    // beat positions within a bar where chords are struck
  durations: number[];  // duration per attack
  velocities: number[]; // velocity per attack
}

const CHORD_RHYTHM_PATTERNS: Record<string, ChordRhythmPattern[]> = {
  sustained: [
    { attacks: [0], durations: [3.5], velocities: [0.65] },
    { attacks: [0], durations: [3.8], velocities: [0.6] },
  ],
  block: [
    { attacks: [0, 2], durations: [1.8, 1.5], velocities: [0.7, 0.6] },
    { attacks: [0, 1, 2, 3], durations: [0.8, 0.8, 0.8, 0.8], velocities: [0.72, 0.55, 0.65, 0.52] },
  ],
  rhythmic: [
    { attacks: [0, 0.5, 1.5, 2, 3], durations: [0.4, 0.4, 0.4, 0.8, 0.5], velocities: [0.75, 0.5, 0.55, 0.7, 0.5] },
    { attacks: [0, 1, 1.5, 2.5, 3.5], durations: [0.8, 0.4, 0.8, 0.4, 0.3], velocities: [0.72, 0.48, 0.55, 0.65, 0.45] },
    { attacks: [0.5, 1.5, 2, 3], durations: [0.8, 0.4, 0.8, 0.5], velocities: [0.65, 0.5, 0.68, 0.48] },
  ],
  staccato: [
    { attacks: [0, 1, 2, 3], durations: [0.15, 0.15, 0.15, 0.15], velocities: [0.7, 0.55, 0.65, 0.5] },
    { attacks: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], durations: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1], velocities: [0.68, 0.45, 0.6, 0.42, 0.65, 0.45, 0.6, 0.42] },
  ],
  broken: [
    { attacks: [0, 0.5, 1, 2, 2.5, 3], durations: [0.4, 0.4, 0.8, 0.4, 0.4, 0.8], velocities: [0.7, 0.5, 0.55, 0.68, 0.48, 0.52] },
  ],
};

// ---------------------------------------------------------------------------
// Genre-specific voicing preferences
// ---------------------------------------------------------------------------

const GENRE_VOICING_STYLES: Record<string, Record<string, VoicingStyle[]>> = {
  lofi: {
    intro: ['sustained', 'broken'],
    verse: ['broken', 'rhythmic', 'block'],
    chorus: ['rhythmic', 'block', 'arpeggio'],
    bridge: ['sustained', 'broken'],
    outro: ['sustained', 'broken'],
  },
  hiphop: {
    intro: ['sustained', 'block'],
    verse: ['staccato', 'rhythmic', 'block'],
    chorus: ['block', 'rhythmic'],
    bridge: ['sustained', 'broken'],
    outro: ['sustained'],
  },
  edm: {
    intro: ['sustained', 'arpeggio'],
    verse: ['arpeggio', 'staccato'],
    chorus: ['block', 'staccato'],
    build: ['arpeggio', 'staccato'],
    drop: ['block', 'rhythmic'],
    break: ['sustained', 'arpeggio'],
    outro: ['sustained'],
  },
  cinematic: {
    intro: ['sustained'],
    verse: ['sustained', 'broken'],
    chorus: ['block', 'sustained'],
    bridge: ['sustained'],
    build: ['arpeggio', 'sustained'],
    outro: ['sustained'],
  },
  jazz: {
    intro: ['broken', 'rhythmic'],
    verse: ['rhythmic', 'broken', 'staccato'],
    chorus: ['rhythmic', 'block'],
    bridge: ['broken', 'sustained'],
    outro: ['sustained', 'broken'],
  },
  rock: {
    intro: ['block', 'sustained'],
    verse: ['staccato', 'rhythmic'],
    chorus: ['block', 'rhythmic'],
    bridge: ['sustained', 'broken'],
    outro: ['sustained'],
  },
};

function selectVoicingStyle(genre: string, sectionType: string, seed: string, mood?: string): VoicingStyle {
  if (prefersSustainedHarmony(genre, mood) && sectionType !== 'drop') {
    return 'sustained';
  }
  const genreStyles = GENRE_VOICING_STYLES[genre] ?? GENRE_VOICING_STYLES.lofi!;
  const sectionStyles = genreStyles[sectionType] ?? genreStyles.verse ?? ['block'];
  return deterministicPick(`${seed}:voicing-style`, sectionStyles);
}

// ---------------------------------------------------------------------------
// Inversion logic — smooth voice leading for chord presentation
// ---------------------------------------------------------------------------

function applyInversion(pitches: number[], inversionType: number): number[] {
  const sorted = [...pitches].sort((a, b) => a - b);
  if (sorted.length < 3) return sorted;

  switch (inversionType) {
    case 1: { // First inversion: move root up an octave
      const root = sorted[0];
      if (root !== undefined) return [...sorted.slice(1), root + 12];
      return sorted;
    }
    case 2: { // Second inversion: move root and third up
      if (sorted.length >= 3) {
        const note0 = sorted[0];
        const note1 = sorted[1];
        if (note0 !== undefined && note1 !== undefined) {
          return [...sorted.slice(2), note0 + 12, note1 + 12];
        }
      }
      return sorted;
    }
    default:
      return sorted; // Root position
  }
}

// ---------------------------------------------------------------------------
// Arpeggio patterns
// ---------------------------------------------------------------------------

function generateArpeggio(
  pitches: number[],
  beatOffset: number,
  energy: number,
  seed: string
): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const sorted = [...pitches].sort((a, b) => a - b);
  if (sorted.length === 0) return notes;

  const patternTypes = ['up', 'down', 'updown', 'random'];
  const pattern = deterministicPick(`${seed}:arp-pattern`, patternTypes);

  const step = energy > 0.7 ? 0.25 : 0.5;
  const stepsPerBar = Math.floor(4 / step);
  const numNotes = Math.min(stepsPerBar, 16);

  let sequence: number[];
  switch (pattern) {
    case 'up':
      sequence = Array.from({ length: numNotes }, (_, i) => sorted[i % sorted.length]!);
      break;
    case 'down':
      sequence = Array.from({ length: numNotes }, (_, i) => sorted[(sorted.length - 1 - i % sorted.length)]!);
      break;
    case 'updown': {
      const upDown = [...sorted, ...sorted.slice(1, -1).reverse()];
      sequence = Array.from({ length: numNotes }, (_, i) => upDown[i % upDown.length]!);
      break;
    }
    default:
      sequence = Array.from({ length: numNotes }, (_, i) => sorted[deterministicInt(`${seed}:arp-rand-${i}`, 0, sorted.length - 1)]!);
  }

  for (let i = 0; i < numNotes; i++) {
    const pitch = sequence[i];
    if (pitch === undefined) continue;
    const vel = 0.55 + energy * 0.25 - (i % 2) * 0.08;
    const velVariation = deterministicRange(`${seed}:arp-vel-${i}`, -0.05, 0.05);

    notes.push({
      pitch,
      startBeat: beatOffset + i * step,
      duration: step * 0.85,
      velocity: Math.min(1, Math.max(0.1, vel + velVariation)),
    });
  }

  return notes;
}

// ---------------------------------------------------------------------------
// Main chord voicing generator
// ---------------------------------------------------------------------------

export type ChordVoicingStyle = VoicingStyle;

export interface ChordRhythmHint {
  attacks: number[];
  durations: number[];
  velocities: number[];
}

export interface ChordVoicingOptions {
  voicingStyle?: ChordVoicingStyle;
  rhythmPattern?: ChordRhythmHint;
  velocityScale?: number;
  registerCenter?: number;
  toneCount?: number;
  matchGesture?: {
    events: Array<{
      barIndex: number;
      beatInBar: number;
      durationClass: 'staccato' | 'short' | 'medium' | 'hold';
      intervalFromPrev: number;
      contourPitch: number;
      velocityNorm: number;
      pc: number;
      toneHint: number;
    }>;
  };
}

const DURATION_BEATS: Record<'staccato' | 'short' | 'medium' | 'hold', number> = {
  staccato: 0.25,
  short: 0.5,
  medium: 1,
  hold: 2,
};

function expandChordTones(chordNotes: number[], lo: number, hi: number): number[] {
  const pcs = [...new Set(chordNotes.map((note) => ((note % 12) + 12) % 12))];
  const pitches: number[] = [];
  for (let midi = lo; midi <= hi; midi++) {
    if (pcs.includes(((midi % 12) + 12) % 12)) {
      pitches.push(midi);
    }
  }
  return pitches;
}

function pickContourAnchor(
  candidates: number[],
  prevAnchor: number | undefined,
  intervalFromPrev: number,
  contourPitch: number,
  registerCenter: number
): number {
  if (candidates.length === 0) {
    return Math.max(36, Math.min(96, Math.round(registerCenter)));
  }
  if (prevAnchor === undefined) {
    return candidates.reduce((best, pitch) =>
      Math.abs(pitch - contourPitch) < Math.abs(best - contourPitch) ? pitch : best
    );
  }

  const direction = intervalFromPrev >= 5 ? 1 : intervalFromPrev <= -5 ? -1 : 0;
  if (direction === 0) {
    return candidates.reduce((best, pitch) =>
      Math.abs(pitch - prevAnchor) < Math.abs(best - prevAnchor) ? pitch : best
    );
  }

  const inDirection = candidates.filter((pitch) =>
    direction > 0 ? pitch > prevAnchor + 1 : pitch < prevAnchor - 1
  );
  const pool = inDirection.length > 0 ? inDirection : candidates;
  const wantLeap = Math.abs(intervalFromPrev) >= 10;
  let best = pool[0]!;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const pitch of pool) {
    const delta = pitch - prevAnchor;
    const wrongWay = Math.sign(delta) !== direction && delta !== 0 ? 80 : 0;
    const sizeScore = wantLeap
      ? Math.abs(Math.abs(delta) - 12)
      : Math.abs(delta);
    const registerScore = Math.abs(pitch - registerCenter) * 0.2;
    const score = wrongWay + sizeScore + registerScore;
    if (score < bestScore) {
      bestScore = score;
      best = pitch;
    }
  }
  return best;
}

function voiceAroundAnchor(candidates: number[], anchor: number, toneCount: number): number[] {
  const unique = [...new Set(candidates)].sort((left, right) => left - right);
  if (unique.length === 0) {
    return [anchor];
  }
  const belowOrEqual = unique.filter((pitch) => pitch <= anchor).sort((left, right) => right - left);
  const above = unique.filter((pitch) => pitch > anchor);
  const voiced = [anchor];
  for (const pitch of belowOrEqual) {
    if (voiced.length >= toneCount) {
      break;
    }
    if (!voiced.includes(pitch)) {
      voiced.push(pitch);
    }
  }
  for (const pitch of above) {
    if (voiced.length >= toneCount) {
      break;
    }
    voiced.push(pitch);
  }
  return voiced.sort((left, right) => left - right);
}

function generateMatchGestureVoicing(
  bars: number,
  sectionEnergy: number,
  harmonicPlan: SectionHarmonyPlan,
  octave: number,
  seed: string,
  options: ChordVoicingOptions
): PhraseNote[] {
  const events = options.matchGesture?.events ?? [];
  const notes: PhraseNote[] = [];
  const velocityScale = options.velocityScale ?? 1;
  const registerCenter = options.registerCenter ?? octave * 12;
  let prevAnchor: number | undefined;

  for (let index = 0; index < events.length; index++) {
    const event = events[index]!;
    if (event.barIndex < 0 || event.barIndex >= bars) {
      continue;
    }
    const chord = harmonicPlan.progression.chords[event.barIndex];
    if (!chord) {
      continue;
    }
    const lo = Math.max(36, Math.min(registerCenter, event.contourPitch, prevAnchor ?? event.contourPitch) - 16);
    const hi = Math.min(96, Math.max(registerCenter, event.contourPitch, prevAnchor ?? event.contourPitch) + 16);
    const candidates = expandChordTones(chord.chordNotes, lo, hi);
    const anchor = pickContourAnchor(
      candidates,
      prevAnchor,
      event.intervalFromPrev,
      event.contourPitch,
      registerCenter
    );
    prevAnchor = anchor;
    const toneCount = Math.max(
      2,
      Math.min(4, options.toneCount ?? Math.max(2, event.toneHint + 1))
    );
    const voiced = voiceAroundAnchor(candidates.length > 0 ? candidates : [anchor], anchor, toneCount);
    const startBeat = event.barIndex * 4 + event.beatInBar;
    const next = events[index + 1];
    const nextBeat = next
      ? next.barIndex * 4 + next.beatInBar
      : bars * 4;
    const classDur = DURATION_BEATS[event.durationClass];
    const duration = event.durationClass === 'hold'
      ? Math.max(0.5, Math.min(4, nextBeat - startBeat))
      : Math.min(classDur, Math.max(0.2, nextBeat - startBeat));
    const velocity = Math.min(1, Math.max(0.12,
      (0.48 + sectionEnergy * 0.22) * event.velocityNorm * velocityScale
      + deterministicRange(`${seed}:gvel-${index}`, -0.03, 0.03)
    ));

    for (let p = 0; p < voiced.length; p++) {
      const pitch = voiced[p]!;
      notes.push({
        pitch,
        startBeat: startBeat + p * 0.02,
        duration,
        velocity: Math.max(0.1, velocity - p * 0.04),
      });
    }
  }

  return notes.sort((left, right) => left.startBeat - right.startBeat);
}

export function generateChordVoicing(
  bars: number,
  sectionEnergy: number,
  harmonicPlan: SectionHarmonyPlan,
  intent: SongIntent,
  octave: number,
  seed: string,
  options?: ChordVoicingOptions,
): PhraseNote[] {
  const notes: PhraseNote[] = [];
  if (options?.matchGesture && options.matchGesture.events.length > 0) {
    return generateMatchGestureVoicing(bars, Math.max(sectionEnergy, 0.2), harmonicPlan, octave, seed, options);
  }
  if (sectionEnergy < 0.15) return notes;

  const sectionType = intent.sections.find(s => s.id === harmonicPlan.sectionId)?.type ?? 'verse';
  const voicingStyle = options?.voicingStyle ?? selectVoicingStyle(intent.genre, sectionType, `${seed}:style`, intent.mood);
  const velocityScale = options?.velocityScale ?? 1;

  let prevPitches: number[] | null = null;

  for (let bar = 0; bar < bars; bar++) {
    const chord = harmonicPlan.progression.chords[bar];
    if (!chord) continue;

    const beatOffset = bar * 4;
    const limitedTones = typeof options?.toneCount === 'number'
      ? chord.chordNotes.slice(0, Math.max(2, Math.min(options.toneCount, chord.chordNotes.length)))
      : chord.chordNotes;
    const basePitches = limitedTones.map(n => n + 12 * (octave - 3));

    // Apply inversion for smooth voice leading
    const inversionType = prevPitches
      ? deterministicInt(`${seed}:inv-${bar}`, 0, 2)
      : 0;
    let voicedPitches = applyInversion(basePitches, inversionType);

    // Voice leading: if prev chord exists, find closest voicing
    if (prevPitches && prevPitches.length > 0) {
      voicedPitches = voicedPitches.map((pitch, i) => {
        const prevNote = prevPitches![i % prevPitches!.length];
        if (prevNote === undefined) return pitch;
        const pc = pitch % 12;
        const prevOctave = Math.floor(prevNote / 12);
        const candidate1 = pc + prevOctave * 12;
        const candidate2 = pc + (prevOctave + 1) * 12;
        const candidate3 = pc + (prevOctave - 1) * 12;
        const candidates = [candidate1, candidate2, candidate3].filter(c => c >= 36 && c <= 96);
        let closest = pitch;
        let minDist = 127;
        for (const c of candidates) {
          const dist = Math.abs(c - prevNote);
          if (dist < minDist) { minDist = dist; closest = c; }
        }
        return closest;
      });
    }

    prevPitches = voicedPitches;
    if (typeof options?.registerCenter === 'number' && voicedPitches.length > 0) {
      const currentCenter = voicedPitches.reduce((sum, pitch) => sum + pitch, 0) / voicedPitches.length;
      const shiftOctaves = Math.round((options.registerCenter - currentCenter) / 12);
      if (shiftOctaves !== 0) {
        voicedPitches = voicedPitches.map((pitch) => {
          const shifted = pitch + shiftOctaves * 12;
          return Math.max(36, Math.min(96, shifted));
        });
        prevPitches = voicedPitches;
      }
    }

    // Generate notes based on voicing style
    switch (voicingStyle) {
      case 'arpeggio': {
        const arpNotes = generateArpeggio(voicedPitches, beatOffset, sectionEnergy, `${seed}:arp-${bar}`);
        notes.push(...arpNotes);
        break;
      }

      case 'sustained': {
        for (const pitch of voicedPitches) {
          notes.push({
            pitch,
            startBeat: beatOffset,
            duration: 3.5,
            velocity: Math.min(1, (0.5 + sectionEnergy * 0.2 + deterministicRange(`${seed}:sus-vel-${bar}-${pitch}`, -0.04, 0.04)) * velocityScale),
          });
        }
        break;
      }

      case 'staccato':
      case 'rhythmic':
      case 'block':
      case 'broken': {
        const rhythmPatterns = CHORD_RHYTHM_PATTERNS[voicingStyle] ?? CHORD_RHYTHM_PATTERNS.block!;
        const rhythmIdx = deterministicInt(`${seed}:rhythm-${bar}`, 0, rhythmPatterns.length - 1);
        const rhythm = options?.rhythmPattern ?? rhythmPatterns[rhythmIdx]!;

        for (let a = 0; a < rhythm.attacks.length; a++) {
          const attackBeat = rhythm.attacks[a]!;
          const dur = rhythm.durations[a] ?? 0.5;
          const vel = rhythm.velocities[a] ?? 0.6;

          // For broken chords, stagger the notes
          if (voicingStyle === 'broken') {
            for (let p = 0; p < voicedPitches.length; p++) {
              const pitch = voicedPitches[p];
              if (pitch === undefined) continue;
              const stagger = p * 0.08;
              notes.push({
                pitch,
                startBeat: beatOffset + attackBeat + stagger,
                duration: dur,
                velocity: Math.min(1, (vel * (0.75 + sectionEnergy * 0.25) + deterministicRange(`${seed}:brk-${bar}-${a}-${p}`, -0.04, 0.04)) * velocityScale),
              });
            }
          } else {
            for (const pitch of voicedPitches) {
              notes.push({
                pitch,
                startBeat: beatOffset + attackBeat,
                duration: dur,
                velocity: Math.min(1, (vel * (0.75 + sectionEnergy * 0.25) + deterministicRange(`${seed}:ch-${bar}-${a}-${pitch}`, -0.04, 0.04)) * velocityScale),
              });
            }
          }
        }
        break;
      }
    }
  }

  return notes.sort((a, b) => a.startBeat - b.startBeat);
}
