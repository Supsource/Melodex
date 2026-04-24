import { deterministicRange, deterministicUnit } from './grooveHumanizer';
import { pickVariation, pickChordProgression } from './generationVariation';
import type { MusicProject, ArrangementSection, TrackType } from '../common/types';
import type { MusicStyle } from '../common/types';
import type { GenerationStyle } from './generationVariation';
import { pickTemplateForGenre, selectInstruments, ensureRoleCoverage, type StyleProfile } from './templates';

export interface GroovePattern {
  feel: 'lofi' | 'hiphop' | 'cinematic' | 'classical';
  swing: number;
  shuffle: number;
}

export interface SongBrain {
  key: string;
  isMinor: boolean;
  scale: number[];
  chordProgression: string[];
  groove: GroovePattern;
  motif: number[];
  energyCurve: number[];
  seed: string;
  template: string;
  styleProfile: StyleProfile;
  selectedInstruments: { type: TrackType; included: boolean }[];
}

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
};

const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10];

const ENERGY_CURVE_SECTIONS: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];
const DEFAULT_ENERGY_CURVE = [0.72, 0.86, 1.0, 0.84, 0.62];

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function parseKey(key: string): { tonic: string; isMinor: boolean } {
  const normalized = key.trim() || 'A Minor';
  const [tonicRaw, modeRaw] = normalized.split(/\s+/);
  const tonic = NOTE_TO_SEMITONE[tonicRaw ?? 'A'] !== undefined ? tonicRaw ?? 'A' : 'A';
  const isMinor = modeRaw?.toLowerCase().includes('minor') ?? true;
  return { tonic, isMinor };
}

export function getScalePitchClasses(key: string): number[] {
  const { tonic, isMinor } = parseKey(key);
  const root = NOTE_TO_SEMITONE[tonic] ?? 9;
  const intervals = isMinor ? MINOR_INTERVALS : MAJOR_INTERVALS;
  return intervals.map((interval) => (root + interval) % 12);
}

export function buildSongBrain(project: MusicProject): SongBrain {
  const seed = project.id;
  const { tonic, isMinor } = parseKey(project.key ?? 'A Minor');
  
  const scale = getScalePitchClasses(project.key ?? 'A Minor');
  
  const chordProgression = pickChordProgression(
    tonic,
    isMinor,
    `${seed}:progression`,
    (project.metadata?.style ?? 'lofi') as GenerationStyle
  );
  
  const genreStyle = (project.metadata?.style ?? 'lofi') as string;
  const feel = genreStyle === 'cinematic' ? 'cinematic' 
    : genreStyle === 'hiphop' ? 'hiphop'
    : 'lofi';
  
  const styleProfile = pickTemplateForGenre(genreStyle, seed);
  const selectedInstruments = ensureRoleCoverage(
    selectInstruments(styleProfile, seed)
  );
  
  console.log(`[SongBrain] template=${styleProfile.template} trackCount=${selectedInstruments.filter(i => i.included).length} instruments=${selectedInstruments.filter(i => i.included).map(i => i.type).join(',')}`);
  
  const groove: GroovePattern = {
    feel,
    swing: deterministicRange(`${seed}:groove:swing`, 0.02, 0.12),
    shuffle: deterministicRange(`${seed}:groove:shuffle`, 0, 0.3)
  };
  
  const motifSeed = deterministicUnit(`${seed}:motif`);
  let motif: number[];
  if (motifSeed < 0.2) {
    motif = [0, 2, 4, 7];
  } else if (motifSeed < 0.4) {
    motif = [0, 3, 5, 7];
  } else if (motifSeed < 0.6) {
    motif = [0, 2, 4, 5, 7];
  } else if (motifSeed < 0.8) {
    motif = [0, 4, 7, 12];
  } else {
    motif = [0, 2, 5, 7];
  }
  
  const energyCurve = DEFAULT_ENERGY_CURVE.map((base, idx) => {
    const variance = deterministicRange(`${seed}:energy:${idx}`, -0.08, 0.08);
    return clamp(base + variance, 0.5, 1.1);
  });
  
  return {
    key: project.key ?? 'A Minor',
    isMinor,
    scale,
    chordProgression,
    groove,
    motif,
    energyCurve,
    seed,
    template: styleProfile.template,
    styleProfile,
    selectedInstruments
  };
}

export function getSectionEnergy(brain: SongBrain, section: ArrangementSection): number {
  const idx = ENERGY_CURVE_SECTIONS.indexOf(section);
  return idx >= 0 ? brain.energyCurve[idx] ?? 1.0 : 1.0;
}

export function getChordForBar(brain: SongBrain, barIndex: number): string {
  return brain.chordProgression[barIndex % brain.chordProgression.length] ?? 'Cmaj';
}

export function getChordTones(chordSymbol: string, key: string, octave: number = 4): number[] {
  const match = chordSymbol.trim().match(/^([A-G](?:#|b)?)(maj|min|m|dim|aug|sus2|sus4|add)?(\d+)?([#b]\d+)?(?:\/([A-G](?:#|b)?))?$/i);
  const { isMinor } = parseKey(key);
  
  if (!match) {
    const root = getRootMidi(key, octave);
    return [root, root + (isMinor ? 3 : 4), root + 7];
  }

  const [, rootToken = key, qualityToken, extensionToken] = match;
  const rootName = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const rootMidi = getRootMidi(rootName ?? key, octave);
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
  if (extension >= 9) notes.push(14);
  if (extension >= 11) notes.push(17);

  return notes.map((interval) => rootMidi + interval).sort((a, b) => a - b);
}

function getRootMidi(tonic: string, octave: number): number {
  const note = NOTE_TO_SEMITONE[tonic] ?? 9;
  return 12 * (octave + 1) + note;
}

export function getGrooveForSection(brain: SongBrain, section: ArrangementSection): GroovePattern {
  const baseSwing = brain.groove.swing;
  
  let adjustedSwing: number;
  let adjustedShuffle: number;
  
  switch (section) {
    case 'intro':
      adjustedSwing = baseSwing * 0.5;
      adjustedShuffle = brain.groove.shuffle * 0.4;
      break;
    case 'chorus':
      adjustedSwing = baseSwing * 1.2;
      adjustedShuffle = brain.groove.shuffle * 1.1;
      break;
    case 'bridge':
      adjustedSwing = baseSwing * 0.7;
      adjustedShuffle = brain.groove.shuffle * 0.6;
      break;
    case 'outro':
      adjustedSwing = baseSwing * 0.3;
      adjustedShuffle = brain.groove.shuffle * 0.3;
      break;
    default:
      adjustedSwing = baseSwing;
      adjustedShuffle = brain.groove.shuffle;
  }
  
  return {
    feel: brain.groove.feel,
    swing: clamp(adjustedSwing, 0, 0.15),
    shuffle: clamp(adjustedShuffle, 0, 0.4)
  };
}