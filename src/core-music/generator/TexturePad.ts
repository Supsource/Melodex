import type { SongIntent, SectionHarmonyPlan, PhraseNote } from '../types';
import { deterministicUnit, deterministicRange, deterministicPick, deterministicInt } from '../prng';

// ---------------------------------------------------------------------------
// Texture styles — evolving atmospheric layers
// ---------------------------------------------------------------------------

type TextureStyle = 'drone' | 'swell' | 'evolving' | 'rhythmic_pad' | 'shimmer' | 'ambient_wash';

const GENRE_TEXTURE_STYLES: Record<string, TextureStyle[]> = {
  lofi: ['drone', 'swell', 'ambient_wash'],
  hiphop: ['drone', 'swell', 'ambient_wash'],
  edm: ['swell', 'rhythmic_pad', 'shimmer'],
  cinematic: ['swell', 'evolving', 'ambient_wash', 'drone'],
  jazz: ['drone', 'swell'],
  ambient: ['evolving', 'ambient_wash', 'shimmer', 'swell'],
  rock: ['drone', 'swell'],
  bollywood: ['drone', 'swell', 'evolving'],
};

// ---------------------------------------------------------------------------
// Main texture generator
// ---------------------------------------------------------------------------

export function generateTexturePad(
  bars: number,
  sectionEnergy: number,
  harmonicPlan: SectionHarmonyPlan,
  intent: SongIntent,
  seed: string,
  sectionType?: string,
): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const kind = (sectionType ?? '').toLowerCase();
  const energyScale = kind === 'intro' || kind === 'outro' ? 0.52 : kind === 'verse' ? 0.78 : 1;
  const energy = sectionEnergy * energyScale;
  if (energy < 0.15) return notes;

  const styles = GENRE_TEXTURE_STYLES[intent.genre] ?? ['drone', 'swell'];
  const restrained = kind === 'intro' || kind === 'outro' || kind === 'verse';
  const pool = restrained
    ? styles.filter((style) => style === 'drone' || style === 'ambient_wash' || style === 'evolving')
    : styles;
  const style = deterministicPick(`${seed}:texture-style`, pool.length > 0 ? pool : styles);

  switch (style) {
    case 'drone':
      return generateDrone(bars, energy, harmonicPlan, seed);
    case 'swell':
      return generateSwell(bars, energy, harmonicPlan, seed);
    case 'evolving':
      return generateEvolving(bars, energy, harmonicPlan, seed);
    case 'rhythmic_pad':
      return generateRhythmicPad(bars, energy, harmonicPlan, seed);
    case 'shimmer':
      return generateShimmer(bars, energy, harmonicPlan, seed);
    case 'ambient_wash':
      return generateAmbientWash(bars, energy, harmonicPlan, seed);
    default:
      return generateDrone(bars, energy, harmonicPlan, seed);
  }
}

// ---------------------------------------------------------------------------
// Drone — sustained notes that change with chord
// ---------------------------------------------------------------------------

function generateDrone(bars: number, energy: number, plan: SectionHarmonyPlan, seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const chordChangeInterval = energy < 0.4 ? 4 : 2;

  for (let bar = 0; bar < bars; bar += chordChangeInterval) {
    const chord = plan.progression.chords[bar];
    if (!chord) continue;

    const root = chord.rootMidi + 12; // Pad register
    const fifth = root + 7;
    const duration = Math.min(chordChangeInterval * 4 - 0.2, bars * 4 - bar * 4 - 0.2);

    notes.push({
      pitch: root,
      startBeat: bar * 4,
      duration,
      velocity: 0.3 + energy * 0.2,
    });
    notes.push({
      pitch: fifth,
      startBeat: bar * 4,
      duration,
      velocity: 0.25 + energy * 0.15,
    });

    if (energy > 0.5) {
      const third = chord.chordNotes[1] ?? root + 4;
      notes.push({
        pitch: third + 12,
        startBeat: bar * 4,
        duration,
        velocity: 0.22 + energy * 0.12,
      });
    }
  }

  return notes;
}

// ---------------------------------------------------------------------------
// Swell — notes that fade in and out over multiple bars
// ---------------------------------------------------------------------------

function generateSwell(bars: number, energy: number, plan: SectionHarmonyPlan, seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const swellLength = 4; // 4-bar swells

  for (let startBar = 0; startBar < bars; startBar += swellLength) {
    const chord = plan.progression.chords[startBar];
    if (!chord) continue;

    const barsInSwell = Math.min(swellLength, bars - startBar);
    const pitches = [chord.rootMidi + 12, chord.rootMidi + 19]; // root + fifth in pad register

    if (energy > 0.5 && chord.chordNotes[1] !== undefined) {
      pitches.push(chord.chordNotes[1] + 12);
    }

    for (const pitch of pitches) {
      // Crescendo in first half, decrescendo in second
      const halfBars = Math.ceil(barsInSwell / 2);
      for (let b = 0; b < barsInSwell; b++) {
        const phase = b / barsInSwell;
        const swellCurve = phase < 0.5
          ? phase * 2 // fade in
          : 2 * (1 - phase); // fade out
        const vel = (0.2 + energy * 0.15) * (0.5 + swellCurve * 0.5);

        notes.push({
          pitch,
          startBeat: (startBar + b) * 4,
          duration: 3.8,
          velocity: Math.min(0.7, Math.max(0.1, vel)),
        });
      }
    }
  }

  return notes;
}

// ---------------------------------------------------------------------------
// Evolving — notes that shift pitch classes over time
// ---------------------------------------------------------------------------

function generateEvolving(bars: number, energy: number, plan: SectionHarmonyPlan, seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];

  for (let bar = 0; bar < bars; bar++) {
    const chord = plan.progression.chords[bar];
    if (!chord) continue;

    const phase = bars > 1 ? bar / (bars - 1) : 0;
    const numVoices = energy > 0.6 ? 3 : 2;

    for (let v = 0; v < numVoices; v++) {
      const chordNote = chord.chordNotes[v % chord.chordNotes.length];
      if (chordNote === undefined) continue;

      // Slight pitch drift for evolving character
      const drift = deterministicRange(`${seed}:drift-${bar}-${v}`, -0.5, 0.5);
      const pitch = chordNote + 12 + Math.round(drift);

      // Velocity follows section energy curve
      const vel = (0.25 + energy * 0.2) * (0.8 + phase * 0.2);

      notes.push({
        pitch,
        startBeat: bar * 4 + deterministicRange(`${seed}:offset-${bar}-${v}`, 0, 0.3),
        duration: 3.5 + deterministicRange(`${seed}:dur-${bar}-${v}`, -0.3, 0.3),
        velocity: Math.min(0.65, Math.max(0.1, vel)),
      });
    }
  }

  return notes;
}

// ---------------------------------------------------------------------------
// Rhythmic pad — pulsing texture that adds movement
// ---------------------------------------------------------------------------

function generateRhythmicPad(bars: number, energy: number, plan: SectionHarmonyPlan, seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const pulseRate = energy > 0.7 ? 0.5 : 1; // quarter or half note pulse

  for (let bar = 0; bar < bars; bar++) {
    const chord = plan.progression.chords[bar];
    if (!chord) continue;

    const beatOffset = bar * 4;
    const stepsPerBar = Math.floor(4 / pulseRate);

    for (let step = 0; step < stepsPerBar; step++) {
      const beat = beatOffset + step * pulseRate;
      const isAccent = step % 2 === 0;
      const vel = isAccent
        ? 0.4 + energy * 0.2
        : 0.25 + energy * 0.12;

      // Use root and fifth for rhythmic pulse
      notes.push({
        pitch: chord.rootMidi + 12,
        startBeat: beat,
        duration: pulseRate * 0.7,
        velocity: vel + deterministicRange(`${seed}:rpv-${bar}-${step}`, -0.04, 0.04),
      });

      if (isAccent && energy > 0.5) {
        notes.push({
          pitch: chord.rootMidi + 19, // fifth
          startBeat: beat,
          duration: pulseRate * 0.6,
          velocity: vel * 0.8,
        });
      }
    }
  }

  return notes;
}

// ---------------------------------------------------------------------------
// Shimmer — high register sparkle with rapid gentle notes
// ---------------------------------------------------------------------------

function generateShimmer(bars: number, energy: number, plan: SectionHarmonyPlan, seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];

  for (let bar = 0; bar < bars; bar++) {
    const chord = plan.progression.chords[bar];
    if (!chord) continue;

    const beatOffset = bar * 4;
    const numShimmers = deterministicInt(`${seed}:shimmer-count-${bar}`, 2, 6);

    for (let s = 0; s < numShimmers; s++) {
      const chordNote = chord.chordNotes[s % chord.chordNotes.length];
      if (chordNote === undefined) continue;

      const pitch = chordNote + 24; // Two octaves up for sparkle
      const beatPos = beatOffset + deterministicRange(`${seed}:shimmer-pos-${bar}-${s}`, 0, 3.5);

      notes.push({
        pitch: Math.min(96, pitch),
        startBeat: beatPos,
        duration: deterministicRange(`${seed}:shimmer-dur-${bar}-${s}`, 0.3, 1.5),
        velocity: 0.2 + energy * 0.15 + deterministicRange(`${seed}:shimmer-vel-${bar}-${s}`, -0.05, 0.05),
      });
    }
  }

  return notes;
}

// ---------------------------------------------------------------------------
// Ambient wash — very soft, long notes blending together
// ---------------------------------------------------------------------------

function generateAmbientWash(bars: number, energy: number, plan: SectionHarmonyPlan, seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const washInterval = 2; // New notes every 2 bars

  for (let bar = 0; bar < bars; bar += washInterval) {
    const chord = plan.progression.chords[bar];
    if (!chord) continue;

    const duration = Math.min(washInterval * 4 + 2, (bars - bar) * 4); // Overlap slightly
    const pitches = chord.chordNotes.map(n => n + 12);

    for (let i = 0; i < Math.min(pitches.length, 3); i++) {
      const pitch = pitches[i];
      if (pitch === undefined) continue;

      notes.push({
        pitch,
        startBeat: bar * 4 + deterministicRange(`${seed}:wash-offset-${bar}-${i}`, 0, 0.5),
        duration: duration - 0.5,
        velocity: 0.2 + energy * 0.12 + deterministicRange(`${seed}:wash-vel-${bar}-${i}`, -0.03, 0.03),
      });
    }
  }

  return notes;
}
