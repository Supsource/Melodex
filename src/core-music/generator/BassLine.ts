import type { SongIntent, SectionHarmonyPlan, PhraseNote } from '../types';
import { deterministicUnit, deterministicRange, deterministicPick, deterministicInt } from '../prng';
import { isChillElectronicGenre } from '../taste/genreFamily';

// ---------------------------------------------------------------------------
// Bass pattern types — genre-aware rhythmic templates
// ---------------------------------------------------------------------------

interface BassPattern {
  positions: number[];  // 16th note positions in a bar
  durations: number[];  // duration for each note (in beats)
  velocities: number[]; // relative velocity
  useFifth: boolean[];  // whether to use fifth instead of root
}

const GENRE_BASS_PATTERNS: Record<string, Record<string, BassPattern[]>> = {
  lofi: {
    sparse: [
      { positions: [0, 10], durations: [2.0, 1.5], velocities: [0.85, 0.7], useFifth: [false, false] },
      { positions: [0, 8], durations: [1.8, 1.8], velocities: [0.8, 0.72], useFifth: [false, true] },
    ],
    medium: [
      { positions: [0, 6, 10], durations: [1.2, 0.8, 1.0], velocities: [0.85, 0.65, 0.72], useFifth: [false, true, false] },
      { positions: [0, 4, 8, 12], durations: [0.8, 0.8, 0.8, 0.8], velocities: [0.82, 0.6, 0.75, 0.6], useFifth: [false, false, true, false] },
    ],
    dense: [
      { positions: [0, 3, 6, 8, 11, 14], durations: [0.5, 0.5, 0.4, 0.5, 0.5, 0.4], velocities: [0.85, 0.55, 0.72, 0.78, 0.55, 0.6], useFifth: [false, true, false, false, true, false] },
    ],
  },
  hiphop: {
    sparse: [
      { positions: [0, 12], durations: [2.5, 1.0], velocities: [0.95, 0.75], useFifth: [false, false] },
      { positions: [0, 8], durations: [1.8, 1.5], velocities: [0.9, 0.7], useFifth: [false, false] },
    ],
    medium: [
      { positions: [0, 6, 8, 14], durations: [1.2, 0.4, 1.2, 0.4], velocities: [0.95, 0.6, 0.88, 0.55], useFifth: [false, true, false, false] },
      { positions: [0, 3, 8, 11], durations: [0.6, 0.8, 0.6, 0.8], velocities: [0.92, 0.6, 0.85, 0.58], useFifth: [false, false, false, true] },
    ],
    dense: [
      { positions: [0, 2, 4, 6, 8, 10, 12, 14], durations: [0.35, 0.35, 0.35, 0.35, 0.35, 0.35, 0.35, 0.35], velocities: [0.95, 0.5, 0.7, 0.5, 0.9, 0.5, 0.7, 0.5], useFifth: [false, false, true, false, false, false, true, false] },
    ],
  },
  edm: {
    sparse: [
      { positions: [0, 8], durations: [1.8, 1.8], velocities: [0.95, 0.88], useFifth: [false, false] },
    ],
    medium: [
      { positions: [0, 4, 8, 12], durations: [0.8, 0.8, 0.8, 0.8], velocities: [0.95, 0.85, 0.92, 0.82], useFifth: [false, false, false, false] },
    ],
    dense: [
      { positions: [0, 2, 4, 6, 8, 10, 12, 14], durations: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4], velocities: [1, 0.6, 0.85, 0.55, 0.95, 0.55, 0.82, 0.55], useFifth: [false, false, false, false, false, false, false, false] },
    ],
  },
  cinematic: {
    sparse: [
      { positions: [0], durations: [3.5], velocities: [0.8], useFifth: [false] },
      { positions: [0, 8], durations: [1.8, 1.8], velocities: [0.78, 0.65], useFifth: [false, true] },
    ],
    medium: [
      { positions: [0, 8, 12], durations: [1.5, 0.8, 0.8], velocities: [0.82, 0.68, 0.72], useFifth: [false, false, true] },
    ],
    dense: [
      { positions: [0, 4, 8, 12], durations: [0.8, 0.8, 0.8, 0.8], velocities: [0.85, 0.7, 0.78, 0.68], useFifth: [false, true, false, true] },
    ],
  },
  jazz: {
    sparse: [
      { positions: [0, 10], durations: [2.0, 1.2], velocities: [0.75, 0.6], useFifth: [false, true] },
    ],
    medium: [
      { positions: [0, 4, 8, 12], durations: [0.9, 0.7, 0.9, 0.7], velocities: [0.78, 0.6, 0.72, 0.58], useFifth: [false, true, false, true] },
    ],
    dense: [
      { positions: [0, 2, 4, 6, 8, 10, 12, 14], durations: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4], velocities: [0.75, 0.55, 0.68, 0.52, 0.72, 0.55, 0.68, 0.52], useFifth: [false, true, false, true, false, true, false, true] },
    ],
  },
};

// ---------------------------------------------------------------------------
// Bass note generation with groove lock
// ---------------------------------------------------------------------------

function getDensityLevel(energy: number): 'sparse' | 'medium' | 'dense' {
  if (energy < 0.35) return 'sparse';
  if (energy < 0.65) return 'medium';
  return 'dense';
}

function getGenrePatterns(genre: string, density: 'sparse' | 'medium' | 'dense'): BassPattern[] {
  const genrePatterns = GENRE_BASS_PATTERNS[genre] ?? GENRE_BASS_PATTERNS.lofi!;
  return genrePatterns[density] ?? genrePatterns.medium ?? [{ positions: [0, 8], durations: [1.5, 1.5], velocities: [0.8, 0.7], useFifth: [false, true] }];
}

export const BASS_PITCH_MIN = 28;
export const BASS_PITCH_MAX = 55;

export function clampBassPitch(pitch: number): number {
  return Math.max(BASS_PITCH_MIN, Math.min(BASS_PITCH_MAX, pitch));
}

function safeBassVelocity(pitch: number, velocity: number): number {
  const ceiling = pitch <= 32 ? 0.72 : pitch <= 36 ? 0.78 : 0.84;
  return Math.min(ceiling, Math.max(0.1, velocity));
}

function makeBassLineMonophonic(notes: PhraseNote[]): PhraseNote[] {
  const ordered = [...notes].sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
  const result: PhraseNote[] = [];
  const releaseGapBeats = 0.03;

  for (const note of ordered) {
    const next = {
      ...note,
      pitch: clampBassPitch(note.pitch),
      velocity: safeBassVelocity(clampBassPitch(note.pitch), note.velocity),
      duration: Math.max(0.05, note.duration),
    };
    const previous = result[result.length - 1];
    if (previous) {
      if (next.startBeat <= previous.startBeat + releaseGapBeats) {
        if (next.velocity >= previous.velocity) {
          result[result.length - 1] = next;
        }
        continue;
      }
      const previousEnd = previous.startBeat + previous.duration;
      if (previousEnd > next.startBeat - releaseGapBeats) {
        previous.duration = Math.max(0.05, next.startBeat - previous.startBeat - releaseGapBeats);
      }
    }
    result.push(next);
  }

  return result.filter((note) => note.duration >= 0.05);
}

function getChordTone(rootMidi: number, useFifth: boolean, chordNotes: number[], variation: number, seed: string): number {
  if (useFifth) return rootMidi + 7;

  // Occasionally use other chord tones for walking bass feel
  if (variation > 0 && deterministicUnit(seed) < 0.2 && chordNotes.length > 2) {
    const third = chordNotes[1];
    if (third !== undefined) return (third % 12) + Math.floor(rootMidi / 12) * 12;
  }

  return rootMidi;
}

function bassRootMidi(rootMidi: number): number {
  return rootMidi - 12;
}

/** Pitches `generateBassLine` may emit in a bar (chord tones, fifth, approach, slide, octave). */
export function bassLineAllowedPitchesForBar(harmonicPlan: SectionHarmonyPlan, barIndex: number): number[] {
  const chord = harmonicPlan.progression.chords[barIndex];
  if (!chord) {
    return [];
  }
  const root = bassRootMidi(chord.rootMidi);
  const allowed = new Set<number>();
  allowed.add(clampBassPitch(root));
  allowed.add(clampBassPitch(root + 7));
  for (const tone of chord.chordNotes) {
    allowed.add(clampBassPitch((tone % 12) + Math.floor(root / 12) * 12));
  }
  const next = harmonicPlan.progression.chords[barIndex + 1];
  if (next) {
    const nextRoot = bassRootMidi(next.rootMidi);
    allowed.add(clampBassPitch(nextRoot + 1));
    allowed.add(clampBassPitch(nextRoot - 1));
  }
  allowed.add(clampBassPitch(root + 12));
  for (const delta of [-2, -1, 1, 2]) {
    allowed.add(clampBassPitch(root + delta));
  }
  return [...allowed];
}

// ---------------------------------------------------------------------------
// Main bass line generator
// ---------------------------------------------------------------------------

export function generateBassLine(
  bars: number,
  sectionEnergy: number,
  harmonicPlan: SectionHarmonyPlan,
  intent: Pick<SongIntent, 'genre'> & { mood?: string },
  seed: string,
  options?: { pitchShift?: number },
): PhraseNote[] {
  const notes: PhraseNote[] = [];
  if (sectionEnergy < 0.12) return notes;

  const genre = intent.genre;
  const chill = isChillElectronicGenre(genre, intent.mood);
  const density = chill
    ? (sectionEnergy < 0.6 ? 'sparse' : 'medium')
    : getDensityLevel(sectionEnergy);
  const patterns = getGenrePatterns(genre, density);
  const pitchShift = options?.pitchShift ?? 0;

  for (let bar = 0; bar < bars; bar++) {
    const chord = harmonicPlan.progression.chords[bar];
    if (!chord) continue;

    const root = chord.rootMidi - 12 + pitchShift; // Bass plays an octave below
    const beatOffset = bar * 4;

    // Select pattern with variation between bars
    const patternIdx = deterministicInt(`${seed}:bass-pat-${bar}`, 0, patterns.length - 1);
    const pattern = patterns[patternIdx]!;

    for (let i = 0; i < pattern.positions.length; i++) {
      const pos = pattern.positions[i]!;
      const dur = pattern.durations[i] ?? 0.8;
      const vel = pattern.velocities[i] ?? 0.7;
      const useFifth = pattern.useFifth[i] ?? false;

      const pitch = getChordTone(root, useFifth, chord.chordNotes, i, `${seed}:ct-${bar}-${i}`);
      const beatPos = beatOffset + pos / 4;

      // Velocity humanization
      const velVariation = deterministicRange(`${seed}:bass-vel-${bar}-${i}`, -0.06, 0.06);

      const safePitch = clampBassPitch(pitch);
      notes.push({
        pitch: safePitch,
        startBeat: beatPos,
        duration: dur,
        velocity: safeBassVelocity(safePitch, vel * (0.8 + sectionEnergy * 0.2) + velVariation),
      });
    }

    // Chromatic approach notes to next bar's root (walking bass feel)
    if (!chill && density !== 'sparse' && bar < bars - 1 && deterministicUnit(`${seed}:approach-${bar}`) < sectionEnergy * 0.35) {
      const nextChord = harmonicPlan.progression.chords[bar + 1];
      if (nextChord) {
        const nextRoot = nextChord.rootMidi - 12;
        const approachNote = nextRoot + (root > nextRoot ? 1 : -1);
        const safePitch = clampBassPitch(approachNote);
        notes.push({
          pitch: safePitch,
          startBeat: beatOffset + 3.75,
          duration: 0.2,
          velocity: safeBassVelocity(safePitch, 0.5 + sectionEnergy * 0.15),
        });
      }
    }

    // Octave jump for emphasis on strong beats
    if (!chill && density === 'dense' && deterministicUnit(`${seed}:octave-${bar}`) < 0.15) {
      const safePitch = clampBassPitch(root + 12);
      notes.push({
        pitch: safePitch,
        startBeat: beatOffset + deterministicPick(`${seed}:oct-pos-${bar}`, [2, 2.5, 3]),
        duration: 0.3,
        velocity: safeBassVelocity(safePitch, 0.6 + sectionEnergy * 0.2),
      });
    }

    // Slide/glide before chord change
    if (!chill && bar > 0 && bar % 4 === 3 && sectionEnergy > 0.5) {
      const slideVel = 0.4 + sectionEnergy * 0.15;
      if (deterministicUnit(`${seed}:slide-${bar}`) < 0.3) {
        const safePitch = clampBassPitch(root + deterministicPick(`${seed}:slide-int-${bar}`, [-2, -1, 1, 2]));
        notes.push({
          pitch: safePitch,
          startBeat: beatOffset + 3.5,
          duration: 0.4,
          velocity: safeBassVelocity(safePitch, slideVel),
        });
      }
    }
  }

  return makeBassLineMonophonic(notes);
}
