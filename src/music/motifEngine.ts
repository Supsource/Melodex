import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';

export interface MotifNote {
  time: number;
  pitch: number;
  velocity: number;
  duration: number;
}

export type ScaleType = 'major' | 'minor' | 'dorian' | 'phrygian' | 'lydian';

export type Density = 'sparse' | 'medium' | 'dense';

export type SectionType = 'intro' | 'verse' | 'chorus' | 'outro' | 'bridge' | 'break' | 'build';

export type VariationType = 
  | 'TRANSPOSE'
  | 'RHYTHMIC_SHIFT'
  | 'NOTE_SUBSTITUTE'
  | 'OCTAVE_SHIFT'
  | 'DENSITY_CHANGE';

export interface MotifConfig {
  key: string;
  scale: ScaleType;
  chordProgression: string[];
  bars: 2 | 3 | 4;
  density: Density;
  octaveRange: [number, number];
  token: string;
}

export interface SectionConfig {
  totalBars: 8 | 12 | 16;
  variationLevel: number;
  sectionType: SectionType;
  token: string;
}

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

function getScaleDegrees(key: string, scaleType: ScaleType): number[] {
  const root = NOTE_TO_SEMITONE[key] ?? 0;
  const intervals = SCALE_INTERVALS[scaleType] ?? [0, 2, 4, 5, 7, 9, 11];
  return intervals.map(i => (root + i) % 12);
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

function getStableTones(chordTones: number[]): number[] {
  if (chordTones.length < 2) return chordTones;
  return [chordTones[0] ?? 60, chordTones[1] ?? 64, chordTones[2] ?? chordTones[0] ?? 67];
}

function getChordForBarIndex(chordProgression: string[], barIndex: number, barsPerChord: number = 1): string {
  const index = Math.floor(barIndex / barsPerChord);
  return chordProgression[index % chordProgression.length] ?? 'Cmaj';
}

function getDensityNotes(density: Density): { min: number; max: number } {
  switch (density) {
    case 'sparse': return { min: 2, max: 4 };
    case 'medium': return { min: 4, max: 6 };
    case 'dense': return { min: 6, max: 8 };
  }
}

const SECTION_MODIFIERS: Record<SectionType, { densityMult: number; octaveShift: number; velocityBase: number; variationMult: number }> = {
  intro: { densityMult: 0.6, octaveShift: -1, velocityBase: 0.65, variationMult: 0 },
  verse: { densityMult: 1.0, octaveShift: 0, velocityBase: 0.75, variationMult: 0.3 },
  chorus: { densityMult: 1.8, octaveShift: 1, velocityBase: 0.90, variationMult: 0.6 },
  outro: { densityMult: 0.6, octaveShift: -1, velocityBase: 0.60, variationMult: 0.2 },
  bridge: { densityMult: 1.3, octaveShift: 0, velocityBase: 0.80, variationMult: 0.4 },
  break: { densityMult: 0.4, octaveShift: -1, velocityBase: 0.55, variationMult: 0.1 },
  build: { densityMult: 1.7, octaveShift: 0, velocityBase: 0.82, variationMult: 0.5 }
};

function debugLog(message: string, ...args: unknown[]): void {
  if (process.env.DEBUG_MELODY === 'true') {
    console.log(`[MotifEngine] ${message}`, ...args);
  }
}

export function generateMotif(config: MotifConfig): MotifNote[] {
  const { key, scale, chordProgression, bars, density, octaveRange, token } = config;
  
  const adjustedOctaveRange: [number, number] = [
    octaveRange[0],
    octaveRange[1]
  ];

  const scaleNotes = getScaleNotes(key, scale, adjustedOctaveRange);
  const scaleDegrees = getScaleDegrees(key, scale);
  const densityRange = getDensityNotes(density);
  const targetNotes = Math.floor(deterministicRange(
    `${token}:motif-density`,
    densityRange.min,
    densityRange.max
  ));

  const chordSymbol = getChordForBarIndex(chordProgression, 0);
  const chordTones = getChordTones(chordSymbol, key, adjustedOctaveRange[0]);
  const stableTones = getStableTones(chordTones);

  const rhythmSeed = `${token}:rhythm`;
  const rhythmPattern: number[] = [];
  const totalBeats = bars * 4;
  
  let rhythmCursor = 0;
  while (rhythmCursor < totalBeats) {
    const beatDuration = deterministicRange(`${rhythmSeed}:${rhythmPattern.length}`, 0.5, 2);
    rhythmPattern.push(beatDuration);
    rhythmCursor += beatDuration;
  }

  const motif: MotifNote[] = [];
  let lastPitch = stableTones[0] ?? stableTones[1] ?? 60;
  let rhythmIndex = 0;
  let currentTime = 0;

  for (let i = 0; i < rhythmPattern.length && motif.length < targetNotes; i++) {
    const beatPosition = currentTime;
    const isStrongBeat = beatPosition % 4 < 0.5 || Math.abs(beatPosition % 4 - 4) < 0.5;
    
    let pitch: number;
    if (i === 0) {
      const idx = Math.floor(deterministicRange(`${token}:start-note`, 0, stableTones.length));
      pitch = stableTones[idx] ?? stableTones[0] ?? 60;
    } else if (i === rhythmPattern.length - 1) {
      const idx = Math.floor(deterministicRange(`${token}:end-note`, 0, stableTones.length));
      pitch = stableTones[idx] ?? stableTones[0] ?? 60;
    } else if (isStrongBeat && chordTones.length > 0) {
      const idx = Math.floor(deterministicRange(`${token}:chord-tone:${i}`, 0, chordTones.length));
      pitch = chordTones[idx] ?? chordTones[0] ?? 60;
    } else {
      const stepwise = deterministicUnit(`${token}:stepwise:${i}`) < 0.75;
      const maxJump = stepwise ? 2 : 5;
      
      const candidates = scaleNotes.filter(n => {
        const interval = n - lastPitch;
        return Math.abs(interval) <= maxJump;
      });
      
      if (candidates.length > 0) {
        const idx = Math.floor(deterministicRange(`${token}:passing:${i}`, 0, candidates.length));
        pitch = candidates[idx] ?? lastPitch + 2;
      } else {
        pitch = lastPitch + (deterministicUnit(`${token}:fallback:${i}`) > 0.5 ? 2 : -2);
        pitch = clamp(pitch, MIN_MIDI, MAX_MIDI);
      }
    }

    const beatDuration = rhythmPattern[i] ?? 1;
    const velocity = 0.65 + deterministicUnit(`${token}:vel:${i}`) * 0.25;

    motif.push({
      time: currentTime,
      pitch: clamp(pitch, MIN_MIDI, MAX_MIDI),
      velocity: clamp(velocity, 0.5, 0.95),
      duration: beatDuration
    });

    lastPitch = pitch;
    currentTime += beatDuration;
    rhythmIndex++;
  }

  debugLog('Generated motif:', motif.map(n => `${n.pitch}@${n.time.toFixed(2)}`));

  return motif;
}

export function applyMotifVariation(
  motif: MotifNote[],
  variationType: VariationType,
  level: number,
  config: MotifConfig
): MotifNote[] {
  if (level <= 0 || motif.length === 0) {
    return motif;
  }

  const { token, scale, key, octaveRange } = config;
  const scaleNotes = getScaleNotes(key, scale, octaveRange);
  const scaleDegrees = getScaleDegrees(key, scale);

  debugLog(`Applying variation: ${variationType} (level: ${level})`);

  switch (variationType) {
    case 'TRANSPOSE': {
      const maxSteps = Math.floor(level * 5);
      if (maxSteps === 0) return motif;
      
      const steps = Math.floor(deterministicRange(`${token}:transpose`, -maxSteps, maxSteps + 1));
      const semitoneShift = steps * 2;
      
      return motif.map((note, i) => {
        const newPitch = note.pitch + semitoneShift;
        if (newPitch >= MIN_MIDI && newPitch <= MAX_MIDI) {
          return { ...note, pitch: newPitch };
        }
        return note;
      });
    }

    case 'RHYTHMIC_SHIFT': {
      const maxShift = level * 0.125;
      if (maxShift < 0.05) return motif;
      
      return motif.map((note, i) => {
        if (i === 0 || i === motif.length - 1) return note;
        const shift = deterministicRange(`${token}:rhythm-shift:${i}`, -maxShift, maxShift);
        return { ...note, time: note.time + shift };
      });
    }

    case 'NOTE_SUBSTITUTE': {
      const substitutionChance = level * 0.3;
      
      return motif.map((note, i) => {
        if (i === 0 || i === motif.length - 1) return note;
        if (deterministicUnit(`${token}:substitute:${i}`) > substitutionChance) return note;
        
        const currentDegree = note.pitch % 12;
        const availableDegrees = scaleDegrees.filter(d => Math.abs(d - currentDegree) <= 3);
        
        if (availableDegrees.length > 0) {
          const idx = Math.floor(deterministicRange(`${token}:new-degree:${i}`, 0, availableDegrees.length));
          const newDegree = availableDegrees[idx] ?? currentDegree;
          const octave = Math.floor(note.pitch / 12);
          const newPitch = octave * 12 + newDegree;
          
          if (newPitch >= MIN_MIDI && newPitch <= MAX_MIDI) {
            return { ...note, pitch: newPitch };
          }
        }
        
        return note;
      });
    }

    case 'OCTAVE_SHIFT': {
      const shiftChance = level * 0.2;
      
      return motif.map((note, i) => {
        if (deterministicUnit(`${token}:octave-shift:${i}`) > shiftChance) return note;
        
        const direction = deterministicUnit(`${token}:octave-dir:${i}`) > 0.5 ? 12 : -12;
        const newPitch = note.pitch + direction;
        
        if (newPitch >= MIN_MIDI && newPitch <= MAX_MIDI) {
          return { ...note, pitch: newPitch, velocity: note.velocity * 0.85 };
        }
        
        return note;
      });
    }

    case 'DENSITY_CHANGE': {
      const densityChange = level * 0.2;
      const result: MotifNote[] = [];
      
      for (let i = 0; i < motif.length; i++) {
        const currentNote = motif[i];
        if (!currentNote) continue;
        result.push(currentNote);
        
        if (i > 0 && i < motif.length - 1 && deterministicUnit(`${token}:density:${i}`) < densityChange) {
          const prevNote = motif[i - 1];
          if (!prevNote) continue;
          const fillPitch = prevNote.pitch + (deterministicUnit(`${token}:fill:${i}`) > 0.5 ? 2 : -2);
          
          if (scaleNotes.some(s => Math.abs(s - fillPitch) < 1)) {
            result.push({
              time: prevNote.time + prevNote.duration * 0.5,
              pitch: fillPitch,
              velocity: prevNote.velocity * 0.5,
              duration: prevNote.duration * 0.25
            });
          }
        }
      }
      
      return result.sort((a, b) => a.time - b.time);
    }

    default:
      return motif;
  }
}

export function buildMelodyFromMotif(
  motif: MotifNote[],
  sectionConfig: SectionConfig
): MotifNote[] {
  const { totalBars, variationLevel, sectionType, token } = sectionConfig;
  const modifier = SECTION_MODIFIERS[sectionType] ?? SECTION_MODIFIERS.verse;
  
  const barsPerMotif = 2;
  const lastMotifNote = motif[motif.length - 1];
  const motifDuration = lastMotifNote ? lastMotifNote.time + lastMotifNote.duration : 4;
  const motifBars = Math.ceil(motifDuration / 4);
  
  const melody: MotifNote[] = [];
  
  for (let bar = 0; bar < totalBars; bar += motifBars) {
    const isVariationBar = (bar / motifBars) % 2 === 1 && variationLevel > 0;
    const variationChance = modifier.variationMult * variationLevel;
    
    let barMotif: MotifNote[];
    
    if (isVariationBar && deterministicUnit(`${token}:variation-trigger:${bar}`) < variationChance) {
      const variationTypes: VariationType[] = ['TRANSPOSE', 'RHYTHMIC_SHIFT', 'NOTE_SUBSTITUTE', 'OCTAVE_SHIFT', 'DENSITY_CHANGE'];
      const varIdx = Math.floor(deterministicRange(`${token}:var-type:${bar}`, 0, variationTypes.length));
      const selectedType = variationTypes[varIdx] ?? 'TRANSPOSE';
      
      const tempConfig: MotifConfig = {
        key: 'C',
        scale: 'major',
        chordProgression: ['Cmaj'],
        bars: 2,
        density: 'medium',
        octaveRange: [4, 5],
        token
      };
      
      barMotif = applyMotifVariation(motif, selectedType, variationLevel * 0.5, tempConfig);
      debugLog(`Bar ${bar}: Applied ${selectedType}`);
    } else {
      barMotif = [...motif];
    }
    
    let barOffset = bar;
    
    for (const note of barMotif) {
      melody.push({
        ...note,
        time: barOffset + note.time
      });
    }
  }

  debugLog(`Built melody: ${melody.length} notes over ${totalBars} bars`);

  return melody;
}

export function humanizeMotif(notes: MotifNote[], seed: string): MotifNote[] {
  const timingVariation = 0.015;
  const velocityVariation = 0.08;

  const result = notes.map((note, i) => {
    const noteSeed = `${seed}:${i}:${note.pitch}`;
    
    const timeOffset = deterministicRange(`${noteSeed}:time`, -timingVariation, timingVariation);
    const velocityOffset = deterministicRange(`${noteSeed}:vel`, -velocityVariation, velocityVariation);
    
    return {
      ...note,
      time: Math.max(0, note.time + timeOffset),
      velocity: clamp(note.velocity + velocityOffset, 0.4, 1.0)
    };
  });

  debugLog(`Humanized ${result.length} notes`);

  return result.sort((a, b) => a.time - b.time);
}

export function generateMotifMelody(
  config: MotifConfig,
  sectionConfig: SectionConfig
): MotifNote[] {
  debugLog('=== Starting Motif-Based Melody Generation ===');
  debugLog(`Config: ${config.key} ${config.scale}, ${config.bars} bars, ${config.density}`);
  debugLog(`Section: ${sectionConfig.sectionType}, ${sectionConfig.totalBars} bars, variation: ${sectionConfig.variationLevel}`);

  const baseMotif = generateMotif(config);
  
  const adjustedSectionConfig: SectionConfig = {
    ...sectionConfig,
    totalBars: sectionConfig.totalBars as 8 | 12 | 16,
    variationLevel: sectionConfig.variationLevel * SECTION_MODIFIERS[sectionConfig.sectionType].variationMult
  };
  
  const melody = buildMelodyFromMotif(baseMotif, adjustedSectionConfig);
  
  const humanized = humanizeMotif(melody, config.token);

  debugLog('=== Motif Melody Generation Complete ===');

  return humanized;
}

export { SECTION_MODIFIERS };