import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';
import {
  getActiveChordAtTime,
  getChordTones,
  getScaleNotes,
  getScalePitchClasses,
  parseProjectKey,
  pickMelodicPitchForTime,
  resolvePitchToChordRole,
  type ScaleType
} from './harmonicContext';

export interface MotifNote {
  time: number;
  pitch: number;
  velocity: number;
  duration: number;
}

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

const MIN_MIDI = 60;
const MAX_MIDI = 84;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function getStableTones(chordPitchClasses: number[], rootReference: number): number[] {
  if (chordPitchClasses.length === 0) {
    return [clamp(rootReference, MIN_MIDI, MAX_MIDI)];
  }

  return chordPitchClasses
    .slice(0, 3)
    .map((pitchClass, index) => {
      const anchor = index === 0 ? rootReference : rootReference + index * 2;
      const octaveBase = Math.floor(anchor / 12) * 12;
      const midi = octaveBase + pitchClass;
      const voiced = Math.abs(midi - anchor) <= 6 ? midi : (midi < anchor ? midi + 12 : midi - 12);
      return clamp(voiced, MIN_MIDI, MAX_MIDI);
    });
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
  const usesMinorHarmony = scale === 'minor' || scale === 'dorian' || scale === 'phrygian';
  const parsedKey = parseProjectKey(`${key} ${usesMinorHarmony ? 'Minor' : 'Major'}`);
  
  const adjustedOctaveRange: [number, number] = [
    octaveRange[0],
    octaveRange[1]
  ];

  const scaleNotes = getScaleNotes(key, scale, adjustedOctaveRange, MIN_MIDI, MAX_MIDI);
  const scalePitchClasses = getScalePitchClasses(key, scale);
  const densityRange = getDensityNotes(density);
  const targetNotes = Math.floor(deterministicRange(
    `${token}:motif-density`,
    densityRange.min,
    densityRange.max
  ));

  const chordSymbol = getChordForBarIndex(chordProgression, 0);
  const chordPitchClasses = getChordTones(chordSymbol, parsedKey.tonic, parsedKey.isMinor);
  const stableTones = getStableTones(chordPitchClasses, scaleNotes[0] ?? 60);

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
    const noteBarTime = beatPosition / 4;
    
    let pitch: number;
    if (i === 0) {
      const idx = Math.floor(deterministicRange(`${token}:start-note`, 0, stableTones.length));
      pitch = stableTones[idx] ?? stableTones[0] ?? 60;
    } else if (i === rhythmPattern.length - 1) {
      pitch = resolvePitchToChordRole(
        lastPitch,
        chordProgression,
        noteBarTime,
        parsedKey.tonic,
        parsedKey.isMinor,
        `${token}:end-note:${i}`,
        1,
        MIN_MIDI,
        MAX_MIDI
      );
    } else {
      pitch = pickMelodicPitchForTime({
        chordProgression,
        time: noteBarTime,
        previousPitch: lastPitch,
        scalePitchClasses,
        tonic: parsedKey.tonic,
        isMinor: parsedKey.isMinor,
        seed: `${token}:pitch:${i}`,
        barsPerChord: 1,
        minMidi: MIN_MIDI,
        maxMidi: MAX_MIDI
      });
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
  const scaleNotes = getScaleNotes(key, scale, octaveRange, MIN_MIDI, MAX_MIDI);
  const scaleDegrees = getScalePitchClasses(key, scale);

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
  sectionConfig: SectionConfig,
  motifConfig?: MotifConfig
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
    
    const phraseEndBar = Math.min(bar + motifBars, totalBars);
    const shouldResolvePhrase = phraseEndBar === totalBars || phraseEndBar % 4 === 0;

    if (shouldResolvePhrase && barMotif.length > 0 && motifConfig) {
      const resolvedIndex = barMotif.length - 1;
      const resolvedNote = barMotif[resolvedIndex];
      if (resolvedNote) {
        barMotif[resolvedIndex] = {
          ...resolvedNote,
          pitch: resolvePitchToChordRole(
            resolvedNote.pitch,
            motifConfig.chordProgression,
            Math.max(0, phraseEndBar - 0.001),
            motifConfig.key,
            motifConfig.scale === 'minor' || motifConfig.scale === 'dorian' || motifConfig.scale === 'phrygian',
            `${token}:phrase-resolve:${phraseEndBar}`,
            1,
            MIN_MIDI,
            MAX_MIDI
          )
        };
      }
    }

    const barOffset = bar;
    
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
  
  const melody = buildMelodyFromMotif(baseMotif, adjustedSectionConfig, config);
  
  const humanized = humanizeMotif(melody, config.token);

  debugLog('=== Motif Melody Generation Complete ===');

  return humanized;
}

export { SECTION_MODIFIERS };
