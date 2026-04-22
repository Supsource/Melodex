import { pickChordProgression } from '../musicEngine/generationVariation';
import type { ChordStep, MusicContext } from './MusicContext';
import type { ArrangementSection } from '@common/types';

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
};

const CHORD_QUALITY_INTERVALS: Record<string, number[]> = {
  '': [0, 4, 7],
  'maj': [0, 4, 7],
  'm': [0, 3, 7],
  'min': [0, 3, 7],
  'dim': [0, 3, 6],
  'aug': [0, 4, 8],
  'sus2': [0, 2, 7],
  'sus4': [0, 5, 7],
  '7': [0, 4, 7, 10],
  'maj7': [0, 4, 7, 11],
  'm7': [0, 3, 7, 10],
  '9': [0, 4, 7, 10, 14],
  'm9': [0, 3, 7, 10, 14]
};

function parseChordSymbolSimple(symbol: string, tonic: string, octave: number): { rootMidi: number; notes: number[]; quality: string } {
  const match = symbol.trim().match(/^([A-G](?:#|b)?)(maj|min|m|dim|aug|sus2|sus4|7|maj7|m9|9)?(\d+)?/i);
  
  if (!match) {
    const rootMidi = 12 * (octave + 1) + (NOTE_TO_SEMITONE[tonic] ?? 9);
    return { rootMidi, notes: [rootMidi, rootMidi + 4, rootMidi + 7], quality: '' };
  }

  const [, rootToken = tonic, qualityToken = '',] = match;
  const rootName = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const rootMidi = 12 * (octave + 1) + (NOTE_TO_SEMITONE[rootName] ?? NOTE_TO_SEMITONE[tonic] ?? 9);
  
  const quality = qualityToken?.toLowerCase() ?? '';
  const intervals = CHORD_QUALITY_INTERVALS[quality] ?? CHORD_QUALITY_INTERVALS[''] ?? [0, 4, 7];
  const notes = intervals.map((interval) => rootMidi + interval);

  return { rootMidi, notes, quality };
}

function voiceChordSimple(notes: number[], intensity: number): number[] {
  const uniqueNotes = [...new Set(notes)].sort((a, b) => a - b);
  const safeChord = uniqueNotes.length > 0 ? uniqueNotes : [48, 52, 55];

  if (intensity < 0.5) {
    return safeChord.slice(0, 3);
  }

  if (intensity < 0.8) {
    return safeChord.slice(0, Math.min(4, safeChord.length));
  }

  if (intensity < 1.0) {
    const spread = safeChord.slice(0, Math.min(5, safeChord.length));
    if (spread.length >= 4) {
      const low = spread[0];
      if (low !== undefined) {
        return [low - 12, ...spread];
      }
    }
    return spread;
  }

  return safeChord;
}

export function generateChordProgressionForSection(
  key: { tonic: string; isMinor: boolean },
  sectionType: ArrangementSection,
  barStart: number,
  barLength: number,
  genre: string,
  intensity: number,
  seed: string
): ChordStep[] {
  const progression = pickChordProgression(
    key.tonic,
    key.isMinor,
    `${seed}:chord:${sectionType}`,
    genre as 'lofi' | 'hiphop' | 'cinematic' | 'edm' | 'jazz' | 'ambient' | 'bollywood'
  );

  const steps: ChordStep[] = [];
  const octave = 4;

  for (let bar = 0; bar < barLength; bar++) {
    const actualBar = barStart + bar;
    const chordIndex = bar % progression.length;
    const chordSymbol = progression[chordIndex] ?? progression[0] ?? 'Am7';

    const parsed = parseChordSymbolSimple(chordSymbol, key.tonic, octave);
    const voiced = voiceChordSimple(parsed.notes, intensity);

    steps.push({
      bar: actualBar,
      chord: chordSymbol,
      rootMidi: parsed.rootMidi,
      chordNotes: voiced,
      quality: parsed.quality
    });
  }

  return steps;
}

export function getChordAtBar(context: MusicContext, bar: number): ChordStep | undefined {
  return context.chordProgression.find((step) => step.bar === bar);
}

export function getChordAtBeat(context: MusicContext, bar: number): ChordStep | undefined {
  const wholeBar = Math.floor(bar);
  return context.chordProgression.find((step) => step.bar === wholeBar);
}

export function getChordRoots(context: MusicContext): number[] {
  return context.chordProgression.map((step) => step.rootMidi);
}

export function getChordNotes(context: MusicContext): number[][] {
  return context.chordProgression.map((step) => step.chordNotes);
}