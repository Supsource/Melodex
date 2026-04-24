import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';
import { applyMelodyVariation } from './melodyVariation';
import type { SongBrain } from '../musicEngine/songBrain';
import { getChordForBar, getSectionEnergy } from '../musicEngine/songBrain';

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

const MIN_OCTAVE = 4;
const MAX_OCTAVE = 6;
const MIN_MIDI = 60;
const MAX_MIDI = 84;

const RHYTHM_PATTERNS: Record<string, number[]> = {
  LOFI: [0.5, 0.5, 1, 1],
  HIPHOP: [0.25, 0.75, 0.5, 0.5, 1],
  CINEMATIC: [1, 0.5, 0.5, 2]
};

type ScaleType = 'major' | 'minor' | 'dorian' | 'phrygian' | 'lydian';
type Density = 'low' | 'medium' | 'high';
type Contour = 'ascending' | 'descending' | 'arch' | 'wave';
type PhraseStructure = 'A' | "A'" | 'B' | 'A2';
type MoodType = 'chill' | 'focused' | 'emotional' | 'energetic';

export interface MotifInterval {
  interval: number;
  duration: number;
}

export interface Note {
  time: number;
  pitch: number;
  velocity: number;
  duration: number;
}

export interface GenerateMelodyParams {
  key: string;
  scale: ScaleType;
  chords: string[];
  bars: number;
  mood: MoodType;
  density: Density;
  octaveRange?: [number, number];
  token: string;
  sectionType?: string;
}

const _motifCache: Map<string, MotifInterval[]> = new Map();

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function getScaleNotes(key: string, scaleType: ScaleType): number[] {
  const root = NOTE_TO_SEMITONE[key] ?? 0;
  const intervals = SCALE_INTERVALS[scaleType] ?? [0, 2, 4, 5, 7, 9, 11];
  const notes: number[] = [];

  for (let octave = MIN_OCTAVE; octave <= MAX_OCTAVE; octave++) {
    for (const interval of intervals) {
      const midi = 12 * (octave + 1) + root + interval;
      if (midi >= MIN_MIDI && midi <= MAX_MIDI) {
        notes.push(midi);
      }
    }
  }

  return notes;
}

function getScaleDegrees(key: string, scaleType: ScaleType): number[] {
  const root = NOTE_TO_SEMITONE[key] ?? 0;
  const intervals = SCALE_INTERVALS[scaleType] ?? [0, 2, 4, 5, 7, 9, 11];
  return intervals.map(i => (root + i) % 12);
}

function parseChordSymbolLocal(symbol: string, key: string, octave: number): number[] {
  const match = symbol.trim().match(/^([A-G](?:#|b)?)(maj|min|m|dim|aug|sus2|sus4|add)?(\d+)?([#b]\d+)?(?:\/([A-G](?:#|b)?))?$/i);
  const rootNote = NOTE_TO_SEMITONE[key] ?? 0;

  if (!match) {
    const root = 12 * (octave + 1) + rootNote;
    return [root, root + 4, root + 7];
  }

  const [, rootToken = key, qualityToken, extensionToken] = match;
  const rootName = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const rootMidi = 12 * (octave + 1) + (NOTE_TO_SEMITONE[rootName] ?? rootNote);
  const quality = (qualityToken ?? '').toLowerCase();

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

  const notes = [...intervals];
  const extension = extensionToken ? Number(extensionToken) : 0;

  if (extension >= 7) notes.push(quality === 'min' || quality === 'm' ? 10 : 11);

  return notes.map(i => rootMidi + i).sort((a, b) => a - b);
}

function getChordTones(chordSymbol: string, key: string, octave: number): number[] {
  return parseChordSymbolLocal(chordSymbol, key, octave);
}

function selectContour(token: string, section: string): Contour {
  const value = deterministicUnit(`${token}:contour:${section}`);
  if (value < 0.25) return 'ascending';
  if (value < 0.5) return 'descending';
  if (value < 0.75) return 'arch';
  return 'wave';
}

function selectRhythmPattern(token: string, mood: MoodType): string[] {
  let patternPool: string[];
  if (mood === 'emotional') {
    patternPool = ['CINEMATIC'];
  } else if (mood === 'energetic') {
    patternPool = ['HIPHOP', 'HIPHOP', 'CINEMATIC'];
  } else {
    patternPool = ['LOFI', 'LOFI', 'HIPHOP'];
  }

  const index = deterministicRange(`${token}:rhythm`, 0, patternPool.length);
  const selected = patternPool[Math.floor(index)];
  return selected ? [selected] : ['LOFI'];
}

function generateMotif(
  scaleNotes: number[],
  chordTones: number[],
  octaveRange: [number, number],
  token: string,
  section: string,
  sectionType: string = 'verse'
): MotifInterval[] {
  const cacheKey = `motif:${section}:${sectionType}`;
  const cached = _motifCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const sectionComplexity: Record<string, number> = {
    intro: 3,
    verse: 4,
    chorus: 5,
    bridge: 4,
    outro: 3,
    build: 4,
    break: 3
  };
  const motifLength = deterministicRange(`${token}:motif-length:${section}`, 
    sectionComplexity[sectionType] ?? 4, 
    sectionComplexity[sectionType] ?? 4
  );
  const length = Math.floor(clamp(motifLength, 3, 5));

  const motif: MotifInterval[] = [];
  let lastInterval = 0;

  for (let i = 0; i < length; i++) {
    const beatPosition = i;
    const isStrongBeat = beatPosition === 0;
    const isStepwise = deterministicUnit(`${token}:stepwise:${section}:${i}`) < 0.70;
    const maxJump = isStepwise ? 2 : 5;
    const direction = deterministicUnit(`${token}:direction:${section}:${i}`) > 0.5 ? 1 : -1;

    let interval: number;
    if (i === 0) {
      const chordIndex = deterministicRange(`${token}:chord-note:${section}`, 0, chordTones.length);
      const chordPitch = chordTones[Math.floor(chordIndex)] ?? chordTones[0] ?? 60;
      const rootScale = scaleNotes.find(n => Math.abs(n - chordPitch) < 12) ?? scaleNotes[0] ?? 60;
      interval = chordPitch - rootScale;
    } else if (isStrongBeat && chordTones.length > 0) {
      const chordIndex = deterministicRange(`${token}:chord-beat:${section}:${i}`, 0, chordTones.length);
      const chordPitch = chordTones[Math.floor(chordIndex)] ?? chordTones[0] ?? 60;
      const rootScale = scaleNotes.find(n => n >= chordPitch - 12 && n <= chordPitch + 12) ?? scaleNotes[0] ?? 60;
      interval = chordPitch - rootScale;
    } else {
      const stepSize = deterministicRange(`${token}:step:${section}:${i}`, 0, maxJump + 1);
      interval = lastInterval + Math.round(stepSize) * direction;

      if (Math.abs(interval) > 7) {
        interval = lastInterval + (interval > 0 ? 1 : -1);
      }
    }

    const duration = selectNoteDuration(token, section, i, sectionType);

    motif.push({ interval: clamp(interval, -12, 12), duration: clamp(duration, 0.25, 1) });
    lastInterval = interval;
  }

  _motifCache.set(cacheKey, motif);
  return motif;
}

function selectNoteDuration(
  token: string, 
  section: string, 
  noteIndex: number,
  sectionType: string = 'verse'
): number {
  const beatPosition = noteIndex % 4;
  const isLastNote = noteIndex === 0;
  
  if (isLastNote) {
    return deterministicRange(`${token}:duration-last:${section}`, 0.75, 1.0);
  }

  if (beatPosition === 0 || beatPosition === 2) {
    const rand = deterministicUnit(`${token}:dur-strong:${section}:${noteIndex}`);
    if (rand < 0.5) return 1.0;
    if (rand < 0.85) return 0.75;
    return 0.5;
  }

  const rand = deterministicUnit(`${token}:dur-weak:${section}:${noteIndex}`);
  if (rand < 0.35) return 0.5;
  if (rand < 0.65) return 0.75;
  if (rand < 0.85) return 0.25;
  return 1.0;
}

type VariationType = 'rhythm' | 'inversion' | 'delete' | 'lastNote' | 'rhythmShift' | 'octaveShift';

function applyVariation(
  motif: MotifInterval[],
  variationType: VariationType,
  token: string,
  index: number,
  chordTones: number[] = []
): MotifInterval[] {
  const seed = `${token}:variation:${variationType}:${index}`;

  if (variationType === 'delete') {
    const deleteIndex = deterministicRange(`${seed}:del`, 0, motif.length);
    return motif.filter((_, i) => i !== Math.floor(deleteIndex));
  }

  if (variationType === 'inversion') {
    return motif.map(m => ({ ...m, interval: -m.interval }));
  }

  if (variationType === 'lastNote' && motif.length > 1 && chordTones.length > 0) {
    const lastIdx = motif.length - 1;
    const chordIndex = deterministicRange(`${seed}:chord-last`, 0, chordTones.length);
    const targetChordNote = chordTones[Math.floor(chordIndex)] ?? chordTones[0] ?? 0;
    const currentInterval = motif[lastIdx]?.interval ?? 0;
    return motif.map((m, i) => {
      if (i === lastIdx) {
        return { ...m, interval: targetChordNote % 12 };
      }
      return m;
    });
  }

  if (variationType === 'rhythmShift') {
    return motif.map((m, i) => {
      if (i === 0) return m;
      const shiftFactor = deterministicUnit(`${seed}:shift:${i}`) > 0.5 ? 0.75 : 1.25;
      return { ...m, duration: clamp(m.duration * shiftFactor, 0.25, 1.0) };
    });
  }

  if (variationType === 'octaveShift') {
    const shiftOctave = deterministicUnit(`${seed}:octave`) > 0.5 ? 12 : -12;
    return motif.map((m, i) => {
      if (i === 0) return m;
      return deterministicUnit(`${seed}:apply:${i}`) > 0.7 
        ? { ...m, interval: m.interval + shiftOctave }
        : m;
    });
  }

  return motif.map((m, i) => ({
    ...m,
    duration: m.duration * (deterministicUnit(`${seed}:${i}`) > 0.5 ? 0.5 : 1.5)
  }));
}

function buildPhrase(
  motif: MotifInterval[],
  chordTones: number[],
  scaleNotes: number[],
  structure: PhraseStructure,
  token: string,
  phraseIndex: number
): MotifInterval[] {
  if (structure === 'A') {
    return motif;
  }

  if (structure === "A'") {
    const rand = deterministicUnit(`${token}:var:${phraseIndex}`);
    let variationType: VariationType;
    
    if (rand < 0.25) {
      variationType = 'lastNote';
    } else if (rand < 0.50) {
      variationType = 'rhythmShift';
    } else if (rand < 0.70) {
      variationType = 'rhythm';
    } else if (rand < 0.85) {
      variationType = 'inversion';
    } else {
      variationType = 'delete';
    }

    return applyVariation(motif, variationType, token, phraseIndex, chordTones);
  }

  if (structure === 'A' + String.fromCharCode(39) + String.fromCharCode(39)) {
    const rand = deterministicUnit(`${token}:var2:${phraseIndex}`);
    let variationType: VariationType;
    
    if (rand < 0.4) {
      variationType = 'lastNote';
    } else if (rand < 0.7) {
      variationType = 'rhythmShift';
    } else {
      variationType = 'octaveShift';
    }

    const varied = applyVariation(motif, variationType, token, phraseIndex, chordTones);
    
    const lastIdx = varied.length - 1;
    if (lastIdx >= 0 && chordTones.length > 0) {
      const chordIndex = deterministicRange(`${token}:resolve:${phraseIndex}`, 0, chordTones.length);
      const targetNote = chordTones[Math.floor(chordIndex)] ?? chordTones[0] ?? 60;
      const currentNote = varied[lastIdx];
      if (currentNote) {
        const currentInterval = currentNote.interval;
        const octave = Math.floor(currentInterval / 12);
        const currentDuration = currentNote.duration ?? 0.75;
        varied[lastIdx] = { 
          interval: (targetNote % 12) + octave * 12,
          duration: currentDuration
        };
      }
    }
    
    return varied;
  }

  const contrastLength = deterministicRange(`${token}:contrast:${phraseIndex}`, 3, 5);
  const length = Math.floor(clamp(contrastLength, 3, 5));
  const contrast: MotifInterval[] = [];

  let lastInterval = 0;
  for (let i = 0; i < length; i++) {
    const direction = deterministicUnit(`${token}:dir:${phraseIndex}:${i}`) > 0.5 ? 1 : -1;
    const stepSize = deterministicRange(`${token}:step:${phraseIndex}:${i}`, 1, 4);
    const interval = i === 0
      ? (chordTones[0] ?? 60) - (scaleNotes[0] ?? 60)
      : lastInterval + Math.round(stepSize) * direction;

    const duration = selectNoteDuration(token, `${phraseIndex}:${i}`, i, 'verse');
    contrast.push({ interval: clamp(interval, -12, 12), duration: clamp(duration, 0.25, 1) });
    lastInterval = interval;
  }

  return contrast;
}

function getBeatForTime(time: number): number {
  const beatInBar = time % 4;
  if (beatInBar < 1) return 1;
  if (beatInBar < 2) return 2;
  if (beatInBar < 3) return 3;
  return 4;
}

function selectPitchForBeat(
  beat: number,
  chordTones: number[],
  scaleNotes: number[],
  basePitch: number,
  token: string,
  noteIndex: number
): number {
  const strongBeat = beat === 1 || beat === 3;

  if (strongBeat && chordTones.length > 0) {
    const chordIndex = deterministicRange(`${token}:chord:${beat}:${noteIndex}`, 0, chordTones.length);
    return chordTones[Math.floor(chordIndex)] ?? 60;
  }

  const scaleIndex = deterministicRange(`${token}:scale:${beat}:${noteIndex}`, 0, scaleNotes.length);
  return scaleNotes[Math.floor(scaleIndex)] ?? 60;
}

function transposeMotifToChord(
  motif: MotifInterval[],
  chordRoot: number,
  scaleNotes: number[],
  token: string,
  barIndex: number
): number[] {
  const basePitch = scaleNotes.find(n => Math.abs(n - chordRoot) < 12) ?? scaleNotes[0] ?? 60;

  return motif.map(m => clamp(basePitch + m.interval, MIN_MIDI, MAX_MIDI));
}

function resolveTension(pitch: number, chordTones: number[]): number {
  const chromaticTensions = [1, 3, 5, 6, 8, 10, 11];
  const pitchClass = ((pitch % 12) + 12) % 12;

  if (chromaticTensions.includes(pitchClass)) {
    const initialChord = chordTones[0] ?? 60;
    const closestChord = chordTones.reduce((closest, chord) =>
      Math.abs(chord - pitch) < Math.abs(closest - pitch) ? chord : closest
    , initialChord);
    return closestChord;
  }

  return pitch;
}

function resolveToTonic(
  currentPitch: number, 
  key: string, 
  scale: string,
  scaleNotes: number[]
): number {
  const NOTE_TO_SEMITONE: Record<string, number> = {
    C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
    E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
    Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
  };
  
  const tonic = key.replace(/\s.*$/, '');
  const tonicSemitone = NOTE_TO_SEMITONE[tonic] ?? 0;
  
  const SCALE_INTERVALS: Record<string, number[]> = {
    major: [0, 2, 4, 5, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10],
    dorian: [0, 2, 3, 5, 7, 9, 10],
    phrygian: [0, 1, 3, 5, 7, 8, 10],
    lydian: [0, 2, 4, 6, 7, 9, 11]
  };
  
  const intervals = SCALE_INTERVALS[scale] ?? SCALE_INTERVALS.major ?? [0, 2, 4, 5, 7, 9, 11];
  const rootNote = 12 * 5 + tonicSemitone;
  const thirdNote = rootNote + (intervals[2] ?? 4);
  
  const targetNotes = [rootNote, thirdNote];
  const nearest = targetNotes.reduce((closest, target) =>
    Math.abs(target - currentPitch) < Math.abs(closest - currentPitch) ? target : closest
  , rootNote);
  
  const octave = Math.floor(currentPitch / 12);
  return nearest + octave * 12;
}

function humanize(notes: Note[], token: string): Note[] {
  return notes.map((note, i) => {
    const velocityDelta = (deterministicUnit(`${token}:vel:${i}`) - 0.5) * 0.2;
    const timeDelta = (deterministicUnit(`${token}:time:${i}`) - 0.5) * 0.04;

    return {
      time: note.time + timeDelta,
      pitch: clamp(note.pitch, MIN_MIDI, MAX_MIDI),
      velocity: clamp(note.velocity + velocityDelta, 0.1, 1),
      duration: note.duration
    };
  });
}

function getDensityNotes(density: Density): { min: number; max: number } {
  switch (density) {
    case 'low': return { min: 3, max: 5 };
    case 'medium': return { min: 5, max: 8 };
    case 'high': return { min: 8, max: 12 };
  }
}

export function generateMelody(params: GenerateMelodyParams): Note[] {
  const {
    key,
    scale,
    chords,
    bars,
    mood,
    density,
    octaveRange = [MIN_OCTAVE, MAX_OCTAVE],
    token,
    sectionType = 'verse'
  } = params;

  const sectionModifiers: Record<string, { complexity: number; octaveShift: number; densityMult: number; velocityBase: number }> = {
    intro: { complexity: 3, octaveShift: 0, densityMult: 0.6, velocityBase: 0.65 },
    verse: { complexity: 4, octaveShift: 0, densityMult: 1.0, velocityBase: 0.75 },
    chorus: { complexity: 5, octaveShift: 1, densityMult: 1.2, velocityBase: 0.82 },
    bridge: { complexity: 4, octaveShift: -1, densityMult: 0.85, velocityBase: 0.7 },
    outro: { complexity: 3, octaveShift: 0, densityMult: 0.5, velocityBase: 0.6 },
    build: { complexity: 4, octaveShift: 0, densityMult: 1.1, velocityBase: 0.78 },
    break: { complexity: 3, octaveShift: 0, densityMult: 0.7, velocityBase: 0.65 }
  };
  
  const defaultModifier = { complexity: 4, octaveShift: 0, densityMult: 1.0, velocityBase: 0.75 };
  const modifier = sectionModifiers[sectionType] ?? defaultModifier;
  const adjustedOctaveRange: [number, number] = [
    octaveRange[0] + modifier.octaveShift,
    octaveRange[1] + modifier.octaveShift
  ];

  const scaleNotes = getScaleNotes(key, scale);
  const scaleDegrees = getScaleDegrees(key, scale);
  const chordTones = getChordTones(chords[0] ?? 'Cmaj', key, adjustedOctaveRange[0]);

  const densityRange = getDensityNotes(density);
  const notesPerBar = deterministicRange(
    `${token}:density`,
    densityRange.min * modifier.densityMult,
    densityRange.max * modifier.densityMult
  );
  const targetNotes = Math.floor(clamp(notesPerBar, densityRange.min, densityRange.max));

  const rhythmType = selectRhythmPattern(token, mood)[0] ?? 'LOFI';
  const rhythmPattern = RHYTHM_PATTERNS[rhythmType] ?? RHYTHM_PATTERNS.LOFI;

  const contour = selectContour(token, 'main');
  const sectionStructure: PhraseStructure[] = ['A', "A'", 'A', 'A2'];

  const allNotes: Note[] = [];
  let currentChordIndex = 0;

  for (let bar = 0; bar < bars; bar++) {
    const chordSymbol = chords[currentChordIndex % chords.length] ?? 'Cmaj';
    const currentChordTones = getChordTones(chordSymbol, key, adjustedOctaveRange[0]);
    const chordRoot = currentChordTones[0] ?? 60;

    const phraseStructure = sectionStructure[bar % sectionStructure.length] ?? 'A';
    const phraseIndex = Math.floor(bar / 4);

    const motifKey = `section:${phraseIndex}`;
    const baseMotif = generateMotif(scaleNotes, currentChordTones, adjustedOctaveRange, token, motifKey, sectionType);
    const phrase = buildPhrase(baseMotif, currentChordTones, scaleNotes, phraseStructure, token, phraseIndex);

    const pitchSequence = transposeMotifToChord(phrase, chordRoot, scaleNotes, token, bar);

    let timeOffset = bar;
    for (let i = 0; i < phrase.length && allNotes.length < targetNotes * (bar + 1); i++) {
      const motifNote = phrase[i];
      if (!motifNote) continue;
      const time = timeOffset + (i === 0 ? 0 : motifNote.duration * 0.5);
      const beat = getBeatForTime(time);

      const basePitch = pitchSequence[i] ?? chordRoot;
      const beatPitch = selectPitchForBeat(
        beat,
        currentChordTones,
        scaleNotes,
        basePitch,
        token,
        i
      );

      let finalPitch = beatPitch;
      
      if (bar >= bars - 2 && i === phrase.length - 1) {
        finalPitch = resolveToTonic(beatPitch, key, scale, scaleNotes);
      } else if (bar === bars - 1 && i === phrase.length - 1) {
        finalPitch = resolveTension(beatPitch, currentChordTones);
      }

      const velocityBase = phraseStructure.includes('A') && phraseStructure.length > 1 
        ? modifier.velocityBase 
        : modifier.velocityBase - 0.1;
      const velocity = deterministicRange(`${token}:vel:${bar}:${i}`, velocityBase - 0.1, velocityBase + 0.1);

      allNotes.push({
        time,
        pitch: clamp(finalPitch, MIN_MIDI, MAX_MIDI),
        velocity: clamp(velocity, 0.2, 0.9),
        duration: motifNote.duration * 0.8
      });

      timeOffset += motifNote.duration;
    }

    if (bar % 2 === 1) {
      currentChordIndex++;
    }
  }

  const humanizedNotes = humanize(allNotes, token).sort((a, b) => a.time - b.time);

  const variationNotes = applyMelodyVariation(humanizedNotes, scaleNotes, {
    variationRate: 0.3,
    seed: token
  });

  const debugMotif = _motifCache.get('motif:section:0');
  const motifIntervals = debugMotif?.map(m => m.interval >= 0 ? `+${m.interval}` : `${m.interval}`).join(',') ?? 'none';

  console.log(`MelodyEngine:`);
  console.log(`  motif = [${motifIntervals}]`);
  console.log(`  phraseStructure = ${sectionStructure.join(' ')}`);
  console.log(`  notesGenerated = ${variationNotes.length}`);

  return variationNotes;
}

export function clearMotifCache(): void {
  _motifCache.clear();
}

export interface BrainMelodyParams {
  brain: SongBrain;
  sectionType: string;
  bars: number;
  token: string;
  density?: 'low' | 'medium' | 'high';
  octaveRange?: [number, number];
}

export function generateMelodyFromBrain(params: BrainMelodyParams): Note[] {
  const { brain, sectionType, bars, token, density = 'medium', octaveRange = [MIN_OCTAVE, MAX_OCTAVE] } = params;
  
  const key = brain.key;
  const scale = brain.isMinor ? 'minor' : 'major';
  const chords = brain.chordProgression;
  
  return generateMelody({
    key,
    scale,
    chords,
    bars,
    mood: 'chill',
    density,
    octaveRange,
    token,
    sectionType
  });
}