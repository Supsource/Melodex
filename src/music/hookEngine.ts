import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';

export interface HookNote {
  time: number;
  pitch: number;
  velocity: number;
  duration: number;
}

export type ScaleType = 'major' | 'minor' | 'dorian' | 'phrygian' | 'lydian';

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
};

const SCALE_INTERVALS: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11]
};

const MIN_MIDI = 60;
const MAX_MIDI = 84;

const CHORD_RESOLVE_INTERVALS = [0, 4, 7];

interface HookConfig {
  key: string;
  scale: ScaleType;
  chordProgression: string[];
  bars: number;
  octaveRange: [number, number];
  token: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function getScaleNotes(key: string, scaleType: ScaleType, octaveRange: [number, number]): number[] {
  const root = NOTE_TO_SEMITONE[key] ?? 0;
  const intervals = SCALE_INTERVALS[scaleType] ?? [0, 2, 4, 5, 7, 9, 11];
  const notes: number[] = [];

  for (let octave = octaveRange[0]; octave <= octaveRange[1]; octave++) {
    for (const interval of intervals) {
      const midi = 12 * (octave + 1) + root + interval;
      if (midi >= MIN_MIDI && midi <= MAX_MIDI) {
        notes.push(midi);
      }
    }
  }

  return notes.sort((a, b) => a - b);
}

function getChordTones(chordSymbol: string, key: string, octave: number): number[] {
  const match = chordSymbol.trim().match(/^([A-G](?:#|b)?)(maj|min|m|dim|aug|sus2|sus4|add)?(\d+)?([#b]\d+)?(?:\/([A-G](?:#|b)?))?$/i);
  const rootNote = NOTE_TO_SEMITONE[key] ?? 0;

  if (!match) {
    const root = 12 * (octave + 1) + rootNote;
    return [root, root + 4, root + 7];
  }

  const [, rootToken = key] = match;
  const rootName = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const rootMidi = 12 * (octave + 1) + (NOTE_TO_SEMITONE[rootName] ?? rootNote);
  const quality = (match[2] ?? '').toLowerCase();

  const intervals = quality === 'dim'
    ? [0, 3, 6]
    : quality === 'aug'
      ? [0, 4, 8]
      : quality === 'sus2'
        ? [0, 2, 7]
        : quality === 'sus4'
          ? [0, 5, 7]
          : quality === 'min' || quality === 'm'
            ? [0, 3, 7]
            : [0, 4, 7];

  return intervals.map(i => rootMidi + i).sort((a, b) => a - b);
}

function getChordForBarIndex(chordProgression: string[], barIndex: number): string {
  return chordProgression[barIndex % chordProgression.length] ?? 'Cmaj';
}

function selectHookRhythm(token: string, phraseIndex: number): number[] {
  const patterns: number[][] = [
    [1, 1, 1, 1],
    [1, 0.5, 0.5, 2],
    [0.5, 0.5, 1, 2],
    [1, 1, 0.5, 0.5, 1],
    [1.5, 0.5, 1, 1],
  ];
  const idx = Math.floor(deterministicRange(`${token}:hook-rhythm:${phraseIndex}`, 0, patterns.length));
  return patterns[idx] ?? [1, 1, 1, 1];
}

function generateHookMotif(config: HookConfig): HookNote[] {
  const { key, scale, chordProgression, bars, octaveRange, token } = config;

  const scaleNotes = getScaleNotes(key, scale, octaveRange);
  const totalBeats = bars * 4;
  const rhythmPattern = selectHookRhythm(token, 0);

  const chordSymbol = getChordForBarIndex(chordProgression, 0);
  const chordTones = getChordTones(chordSymbol, key, octaveRange[0]);

  const motif: HookNote[] = [];
  let lastPitch = chordTones[0] ?? 60;
  let currentTime = 0;
  let noteIndex = 0;

  for (const beatDuration of rhythmPattern) {
    if (currentTime >= totalBeats) break;

    let pitch: number;
    if (noteIndex === 0) {
      pitch = chordTones[0] ?? 60;
    } else if (noteIndex === rhythmPattern.length - 1) {
      const resolveIdx = Math.floor(deterministicUnit(`${token}:resolve-idx`) * CHORD_RESOLVE_INTERVALS.length);
      const resolveInterval = CHORD_RESOLVE_INTERVALS[resolveIdx] ?? 0;
      pitch = (chordTones[0] ?? 60) + resolveInterval;
      const candidates = scaleNotes.filter(n => Math.abs((n % 12) - (pitch % 12)) <= 2);
      if (candidates.length > 0) {
        pitch = candidates[Math.floor(deterministicRange(`${token}:resolve-note`, 0, candidates.length))] ?? pitch;
      }
    } else {
      const isStepwise = deterministicUnit(`${token}:stepwise:${noteIndex}`) < 0.70;
      const maxJump = isStepwise ? 3 : (deterministicUnit(`${token}:jump:${noteIndex}`) < 0.3 ? 7 : 5);

      const candidates = scaleNotes.filter(n => {
        const interval = n - lastPitch;
        return Math.abs(interval) <= maxJump && Math.abs(interval) > 0;
      });

      if (candidates.length > 0) {
        const idx = Math.floor(deterministicRange(`${token}:pitch:${noteIndex}`, 0, candidates.length));
        pitch = candidates[idx] ?? (lastPitch + 2);
      } else {
        pitch = lastPitch + (deterministicUnit(`${token}:fallback:${noteIndex}`) > 0.5 ? 2 : -2);
        pitch = clamp(pitch, MIN_MIDI, MAX_MIDI);
      }
    }

    const baseVelocity = 0.78 + deterministicUnit(`${token}:vel:${noteIndex}`) * 0.15;

    motif.push({
      time: currentTime,
      pitch: clamp(pitch, MIN_MIDI, MAX_MIDI),
      velocity: clamp(baseVelocity, 0.6, 0.95),
      duration: beatDuration
    });

    lastPitch = pitch;
    currentTime += beatDuration;
    noteIndex++;
  }

  return motif;
}

type HookVariationType = 'transpose' | 'rhythm' | 'octave' | 'inversion';

function applyHookVariation(
  motif: HookNote[],
  variationType: HookVariationType,
  token: string,
  variationIndex: number
): HookNote[] {
  const seed = `${token}:hook-var:${variationType}:${variationIndex}`;

  switch (variationType) {
    case 'transpose': {
      const steps = Math.floor(deterministicRange(`${seed}:steps`, -2, 3));
      const semitones = steps * 2;
      return motif.map((note, i) => ({
        ...note,
        pitch: clamp(note.pitch + semitones, MIN_MIDI, MAX_MIDI)
      }));
    }

    case 'rhythm': {
      return motif.map((note, i) => {
        if (i === 0 || i === motif.length - 1) return note;
        const factor = deterministicUnit(`${seed}:${i}`) > 0.5 ? 0.75 : 1.0;
        return { ...note, duration: note.duration * factor };
      });
    }

    case 'octave': {
      const direction = deterministicUnit(`${seed}:dir`) > 0.5 ? 12 : -12;
      return motif.map((note, i) => {
        if (i === 0) return note;
        if (deterministicUnit(`${seed}:apply:${i}`) > 0.6) {
          return { ...note, pitch: clamp(note.pitch + direction, MIN_MIDI, MAX_MIDI) };
        }
        return note;
      });
    }

    case 'inversion': {
      return motif.map(note => ({
        ...note,
        pitch: clamp(note.pitch, MIN_MIDI, MAX_MIDI)
      }));
    }
  }
}

function humanizeHook(notes: HookNote[], seed: string): HookNote[] {
  const timingVariation = 0.012;
  const velocityVariation = 0.06;

  return notes.map((note, i) => {
    const noteSeed = `${seed}:h:${i}:${note.pitch}`;
    const timeOffset = deterministicRange(`${noteSeed}:time`, -timingVariation, timingVariation);
    const velocityOffset = deterministicRange(`${noteSeed}:vel`, -velocityVariation, velocityVariation);

    return {
      ...note,
      time: Math.max(0, note.time + timeOffset),
      velocity: clamp(note.velocity + velocityOffset, 0.55, 0.98)
    };
  });
}

export function generateHookMelody(config: HookConfig): HookNote[] {
  const { bars, token } = config;

  const baseMotif = generateHookMotif(config);
  const lastNote = baseMotif[baseMotif.length - 1];
  const motifDuration = lastNote ? lastNote.time + lastNote.duration : 4;
  const phraseBars = Math.ceil(motifDuration / 4);

  const melody: HookNote[] = [];

  let structure: string;
  if (bars >= 8) {
    structure = 'AABA';
  } else if (bars >= 4) {
    structure = 'ABA';
  } else {
    structure = 'AA';
  }

  const variationTypes: HookVariationType[] = ['transpose', 'rhythm', 'octave'];

  for (let phraseIdx = 0; phraseIdx < structure.length; phraseIdx++) {
    const structureChar = structure[phraseIdx];
    let phraseMotif: HookNote[];

    if (structureChar === 'A') {
      phraseMotif = [...baseMotif];
      if (phraseIdx > 0) {
        const velocityBoost = 0.08;
        phraseMotif = phraseMotif.map((note, i) => ({
          ...note,
          velocity: clamp(note.velocity + velocityBoost, 0.6, 0.98)
        }));
      }
    } else {
      const varIdx = Math.floor(deterministicRange(`${token}:var-type:${phraseIdx}`, 0, variationTypes.length));
      const varType = variationTypes[varIdx] ?? 'rhythm';
      phraseMotif = applyHookVariation([...baseMotif], varType, token, phraseIdx);
    }

    const phraseOffset = phraseIdx * phraseBars * 4;
    for (const note of phraseMotif) {
      melody.push({
        ...note,
        time: phraseOffset + note.time
      });
    }
  }

  const humanized = humanizeHook(melody, `${token}:hook`);
  return humanized.sort((a, b) => a.time - b.time);
}