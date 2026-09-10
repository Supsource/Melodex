import { getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { MusicProject } from '../common/types';
import { parseChordSymbol } from '../core-music/harmony/chordSymbols';
import type { ChordQuality, ChordStep, SectionHarmonyPlan } from '../core-music/types/chord';
import { isCounterMelodyTrack, noteAbsStartBar, resolvedTrackRole } from './notes';
import type { BarRange } from './types';

const QUALITY_INTERVALS: Record<ChordQuality, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '9': [0, 4, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  '7#9': [0, 4, 7, 10, 15],
  '7b9': [0, 4, 7, 10, 13],
  '7#11': [0, 4, 7, 10, 18],
  '7b13': [0, 4, 7, 10, 20],
  'maj7#11': [0, 4, 7, 11, 18],
  '11': [0, 4, 7, 10, 17],
  '13': [0, 4, 7, 10, 21]
};

function readStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const symbols = value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());
  return symbols.length > 0 ? symbols : undefined;
}

export function explicitProgression(project: MusicProject): string[] | undefined {
  const fromPlan = readStringArray(
    (project.metadata?.musicPlan as { harmony?: { progression?: unknown } } | undefined)?.harmony?.progression
  );
  if (fromPlan) {
    return fromPlan;
  }
  const fromIntent = readStringArray(
    (project.metadata?.coreMusicIntent as { explicitProgression?: unknown } | undefined)?.explicitProgression
  );
  if (fromIntent) {
    return fromIntent;
  }
  for (const track of project.tracks) {
    const fromTrack = readStringArray(track.midiData?.chordProgression);
    if (fromTrack) {
      return fromTrack;
    }
  }
  return undefined;
}

function clampPitch(pitch: number): number {
  return Math.max(0, Math.min(127, pitch));
}

function midiFromPc(pc: number, octave: number): number {
  return clampPitch((octave + 1) * 12 + pc);
}

function tonesFromSymbol(symbol: string, octave: number): number[] | undefined {
  const parsed = parseChordSymbol(symbol);
  if (!parsed) {
    return undefined;
  }
  const intervals = QUALITY_INTERVALS[parsed.quality] ?? QUALITY_INTERVALS.maj;
  return intervals.map((interval) => midiFromPc(parsed.rootPc + interval, octave));
}

function keyTriad(key: string, octave: number): number[] {
  const match = key.trim().match(/^([A-G](?:#|b)?)\s*(minor|min|m|major|maj)?/i);
  const token = match?.[1] ?? 'C';
  const parsed = parseChordSymbol(`${token}${/min/i.test(match?.[2] ?? '') ? 'm' : ''}`);
  if (parsed) {
    const intervals = QUALITY_INTERVALS[parsed.quality] ?? QUALITY_INTERVALS.maj;
    return intervals.slice(0, 3).map((interval) => midiFromPc(parsed.rootPc + interval, octave));
  }
  return [midiFromPc(0, octave), midiFromPc(4, octave), midiFromPc(7, octave)];
}

function harmonyPitchClassesInBar(project: MusicProject, bar: number): number[] {
  const seen: number[] = [];
  for (const track of project.tracks) {
    if (isCounterMelodyTrack(track)) {
      continue;
    }
    const role = resolvedTrackRole(track).toLowerCase();
    if (role !== 'harmony') {
      continue;
    }
    for (const clip of getTrackClips(track)) {
      const clipStart = getClipStartBar(clip);
      for (const note of clip.notes) {
        const abs = Math.floor(noteAbsStartBar(note.startTick, clipStart));
        if (abs !== bar) {
          continue;
        }
        const pc = ((note.pitch % 12) + 12) % 12;
        if (!seen.includes(pc)) {
          seen.push(pc);
        }
      }
    }
  }
  return seen;
}

export function chordTonesAtBar(
  project: MusicProject,
  bar: number,
  range: BarRange,
  octave: number
): number[] {
  const symbols = explicitProgression(project);
  if (symbols && symbols.length > 0) {
    const index = (bar - range.startBar) % symbols.length;
    const symbol = symbols[(index + symbols.length) % symbols.length];
    const tones = symbol ? tonesFromSymbol(symbol, octave) : undefined;
    if (tones && tones.length > 0) {
      return tones;
    }
  }
  const pcs = harmonyPitchClassesInBar(project, bar);
  if (pcs.length > 0) {
    return pcs.map((pc) => midiFromPc(pc, octave));
  }
  return keyTriad(project.key ?? 'C', octave);
}

const BASS_HARMONY_OCTAVE = 3;

function chordQualityAtBar(project: MusicProject, bar: number, range: BarRange): ChordQuality {
  const symbols = explicitProgression(project);
  if (symbols && symbols.length > 0) {
    const index = (bar - range.startBar) % symbols.length;
    const symbol = symbols[(index + symbols.length) % symbols.length];
    const parsed = symbol ? parseChordSymbol(symbol) : null;
    if (parsed) {
      return parsed.quality;
    }
  }
  return /min/i.test(project.key ?? '') ? 'min' : 'maj';
}

function chordSymbolAtBar(project: MusicProject, bar: number, range: BarRange): string {
  const symbols = explicitProgression(project);
  if (symbols && symbols.length > 0) {
    const index = (bar - range.startBar) % symbols.length;
    return symbols[(index + symbols.length) % symbols.length] ?? '';
  }
  return '';
}

/**
 * Harmony for BassLine over a bar range, using the same project sources as `chordTonesAtBar`.
 * `rootMidi` is in the same register HarmonicArchitect uses (octave 3) so BassLine's -12 drop lands in bass range.
 */
export function sectionHarmonyPlanForRange(
  project: MusicProject,
  range: BarRange,
  octave = BASS_HARMONY_OCTAVE
): SectionHarmonyPlan {
  const bars = Math.max(0, range.endBar - range.startBar);
  const chords: ChordStep[] = [];
  for (let i = 0; i < bars; i += 1) {
    const bar = range.startBar + i;
    const tones = chordTonesAtBar(project, bar, range, octave);
    const rootMidi = tones[0] ?? midiFromPc(0, octave);
    const symbol = chordSymbolAtBar(project, bar, range);
    chords.push({
      bar: i,
      chord: symbol,
      rootMidi,
      quality: chordQualityAtBar(project, bar, range),
      chordNotes: tones,
      tension: 0.5
    });
  }
  const key = project.key ?? 'C';
  return {
    sectionId: `edit-${range.startBar}-${range.endBar}`,
    progression: {
      romanNumerals: chords.map((step) => step.chord),
      chords,
      key,
      tonic: (chords[0]?.rootMidi ?? 48) % 12,
      isMinor: /min/i.test(key)
    },
    voicingDensity: 'medium',
    tensionArc: chords.map(() => 0.5)
  };
}
