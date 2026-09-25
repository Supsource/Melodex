import type { GenNote } from '../../../core-music/types';
import type { SectionHarmonyPlan } from '../../../core-music/types/chord';
import type { SectionIntent, SongIntent } from '../../../core-music/types/song';
import type { ArticulationType } from '../../../core-music/types/performance';
import { deterministicPick, deterministicRange, deterministicUnit } from '../../../core-music/prng';
import { getChordTones, parseProjectKey } from '../../harmonicContext';
import {
  ACOUSTIC_GUITAR_BROKEN_CELLS,
  ACOUSTIC_GUITAR_FINGERPICK_CELLS,
  ACOUSTIC_GUITAR_SPARSE_CELLS,
  ACOUSTIC_GUITAR_STRUM_CELLS,
  ACOUSTIC_GUITAR_SYNC_CELLS,
  type AcousticGuitarPhraseCell,
  type AcousticGuitarVoice,
} from './acousticGuitarPhraseCells';
import { resolveAcousticGuitarStyle } from './resolveAcousticGuitarProfile';
import {
  ACOUSTIC_GUITAR_SECTION_DENSITY,
  type AcousticGuitarStyleId,
  type AcousticGuitarStyleProfile,
  type AcousticGuitarTexture,
} from './acousticGuitarStyleProfiles';
import {
  ACOUSTIC_GUITAR_FLOOR,
  ACOUSTIC_GUITAR_FLOOR_WITH_BASS,
  ACOUSTIC_GUITAR_MIDI_MAX,
  ACOUSTIC_GUITAR_MIDI_MIN,
} from './acousticGuitarIdentity';

export interface AcousticGuitarGenerationContext {
  key: string;
  chords?: string[];
  harmonicPlan?: SectionHarmonyPlan;
  sectionType: string;
  genre: string;
  energy?: number;
  mood?: string;
  bars: number;
  seed: string;
  densityMul?: number;
  profileId?: AcousticGuitarStyleId;
  prompt?: string;
  bpm?: number;
  channel?: number;
  sectionStartBar?: number;
  bassPresent?: boolean;
  role?: string;
}

export interface AcousticGuitarGenerationResult {
  notes: GenNote[];
  profileId: AcousticGuitarStyleId;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

function chordAtBar(
  ctx: AcousticGuitarGenerationContext,
  barInSection: number,
  tonic: string,
  isMinor: boolean
): { symbol: string; pitchClasses: number[] } {
  const steps = ctx.harmonicPlan?.progression.chords;
  if (steps && steps.length > 0) {
    let step = steps[0]!;
    for (const candidate of steps) {
      if (candidate.bar <= barInSection) step = candidate;
    }
    const pcs = step.chordNotes.map((note) => pitchClass(note));
    return {
      symbol: step.chord,
      pitchClasses: pcs.length > 0 ? pcs : getChordTones(step.chord, tonic, isMinor),
    };
  }
  const symbols = ctx.chords && ctx.chords.length > 0 ? ctx.chords : [isMinor ? `${tonic}m` : tonic];
  const symbol = symbols[barInSection % symbols.length] ?? symbols[0] ?? (isMinor ? `${tonic}m` : tonic);
  return { symbol, pitchClasses: getChordTones(symbol, tonic, isMinor) };
}

function nearestMidiForPc(pc: number, target: number, minMidi: number, maxMidi: number): number {
  let best = clamp(target, minMidi, maxMidi);
  let bestDist = 99;
  for (let candidate = minMidi; candidate <= maxMidi; candidate += 1) {
    if (pitchClass(candidate) !== pc) continue;
    const dist = Math.abs(candidate - target);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

function compactGuitarVoicing(
  pitchClasses: number[],
  minMidi: number,
  maxMidi: number,
  previous: number[],
  seed: string,
  voiceCount: number
): number[] {
  const pcs = [...new Set(pitchClasses.map((pc) => pitchClass(pc)))];
  if (pcs.length === 0) {
    return [clamp(60, minMidi, maxMidi)];
  }
  const centroid = previous.length > 0
    ? previous.reduce((sum, pitch) => sum + pitch, 0) / previous.length
    : 62;
  const chosen: number[] = [];
  for (const pc of pcs) {
    const prior = previous.find((pitch) => pitchClass(pitch) === pc);
    chosen.push(nearestMidiForPc(pc, prior ?? centroid, minMidi, maxMidi));
  }
  chosen.sort((left, right) => left - right);
  const unique = chosen.filter((pitch, index) => chosen.indexOf(pitch) === index);

  while (unique.length > voiceCount) {
    const spanLow = unique[unique.length - 1]! - unique[1]!;
    const spanHigh = unique[unique.length - 2]! - unique[0]!;
    if (Math.abs(unique[0]! - centroid) > Math.abs(unique[unique.length - 1]! - centroid) && spanLow <= 16) {
      unique.shift();
    } else if (spanHigh <= 16) {
      unique.pop();
    } else {
      unique.pop();
    }
  }

  while (unique.length > 3 && unique[unique.length - 1]! - unique[0]! > 16) {
    const dropLow = Math.abs(unique[0]! - centroid) >= Math.abs(unique[unique.length - 1]! - centroid);
    if (dropLow) unique.shift();
    else unique.pop();
  }

  const root = pcs[0] ?? pitchClass(unique[0] ?? 60);
  while (unique.length < Math.min(3, voiceCount)) {
    const extra = nearestMidiForPc(
      root,
      (unique[0] ?? centroid) + (deterministicUnit(`${seed}:oct:${unique.length}`) > 0.5 ? 12 : 0),
      minMidi,
      maxMidi
    );
    if (!unique.includes(extra)) unique.push(extra);
    else break;
    unique.sort((left, right) => left - right);
  }

  return unique.slice(0, Math.max(3, Math.min(5, voiceCount)));
}

function cellsForTexture(texture: AcousticGuitarTexture): AcousticGuitarPhraseCell[] {
  if (texture === 'fingerpick') return ACOUSTIC_GUITAR_FINGERPICK_CELLS;
  if (texture === 'broken') return ACOUSTIC_GUITAR_BROKEN_CELLS;
  if (texture === 'strum') return ACOUSTIC_GUITAR_STRUM_CELLS;
  if (texture === 'syncopated') return ACOUSTIC_GUITAR_SYNC_CELLS;
  return ACOUSTIC_GUITAR_SPARSE_CELLS;
}

function pickCell(profile: AcousticGuitarStyleProfile, seed: string, bar: number): AcousticGuitarPhraseCell {
  const pool = cellsForTexture(profile.texture);
  if (deterministicUnit(`${seed}:sync:${bar}`) < profile.syncopation && profile.texture !== 'syncopated') {
    return deterministicPick(`${seed}:sync-cell:${bar}`, ACOUSTIC_GUITAR_SYNC_CELLS);
  }
  return deterministicPick(`${seed}:cell:${bar}`, pool);
}

function voiceAt(voicing: number[], voice: AcousticGuitarVoice, altBass: boolean, beat: number): number {
  if (voicing.length === 0) return 60;
  if (voice === 0) {
    if (altBass && Math.floor(beat) % 2 === 1 && voicing.length > 1) {
      return voicing[1] ?? voicing[0]!;
    }
    return voicing[0]!;
  }
  if (voice === 2) return voicing[voicing.length - 1]!;
  const mid = Math.floor((voicing.length - 1) / 2);
  return voicing[Math.max(1, mid)] ?? voicing[0]!;
}

function humanizeBeats(ms: number, bpm: number, seed: string): number {
  const beatMs = 60000 / Math.max(40, bpm);
  const maxBeats = (ms / beatMs) * 0.45;
  return deterministicRange(seed, -maxBeats, maxBeats);
}

function emitNote(
  notes: GenNote[],
  args: {
    pitch: number;
    startBeat: number;
    duration: number;
    velocity: number;
    channel: number;
    id: string;
    minMidi: number;
    maxMidi: number;
    articulation?: ArticulationType;
  }
): void {
  notes.push({
    pitch: clamp(Math.round(args.pitch), args.minMidi, args.maxMidi),
    startBeat: Math.max(0, args.startBeat),
    duration: Math.max(0.08, args.duration),
    velocity: clamp(args.velocity, 0.18, 0.95),
    channel: args.channel,
    id: args.id,
    ...(args.articulation ? { articulation: args.articulation } : {}),
  });
}

export function generateAcousticGuitarPart(ctx: AcousticGuitarGenerationContext): AcousticGuitarGenerationResult {
  const parsed = parseProjectKey(ctx.key);
  const profile = resolveAcousticGuitarStyle(
    ctx.genre,
    ctx.mood ?? 'chill',
    ctx.bpm ?? 90,
    ctx.prompt ?? '',
    ctx.profileId
  );
  const density = (ACOUSTIC_GUITAR_SECTION_DENSITY[ctx.sectionType] ?? 0.85) * (ctx.densityMul ?? 1);
  const bassFloor = ctx.bassPresent ? ACOUSTIC_GUITAR_FLOOR_WITH_BASS : ACOUSTIC_GUITAR_FLOOR;
  const minMidi = Math.max(profile.midiMin, bassFloor, ACOUSTIC_GUITAR_MIDI_MIN);
  const maxMidi = Math.min(profile.midiMax, ACOUSTIC_GUITAR_MIDI_MAX);
  const channel = ctx.channel ?? 0;
  const seed = ctx.seed;
  const bpm = ctx.bpm ?? 90;
  const lead = ctx.role === 'lead' || ctx.role === 'melody';
  const voiceCount = lead
    ? profile.voiceCount[1]
    : Math.round(deterministicRange(`${seed}:voices`, profile.voiceCount[0], profile.voiceCount[1] + 0.99));
  const altBass = profile.altBass && !ctx.bassPresent;
  const notes: GenNote[] = [];
  let previous: number[] = [];
  const phraseBars = profile.phraseBars;
  let phraseRest = false;

  for (let bar = 0; bar < ctx.bars; bar += 1) {
    if (bar % phraseBars === 0) {
      phraseRest = deterministicUnit(`${seed}:rest:${bar}`) < profile.restProbability * (lead ? 0.45 : 1);
    }
    if (phraseRest && !lead) {
      continue;
    }

    const chord = chordAtBar(ctx, bar, parsed.tonic, parsed.isMinor);
    const voicing = compactGuitarVoicing(
      chord.pitchClasses,
      minMidi,
      maxMidi,
      previous,
      `${seed}:voice:${bar}`,
      clamp(voiceCount, 3, 5)
    );
    previous = voicing;
    const cell = pickCell(profile, seed, bar);
    const densityKeep = Math.min(1, 0.55 + density * 0.45);

    for (let index = 0; index < cell.length; index += 1) {
      const event = cell[index]!;
      if (event.kind === 'rest') continue;
      if (deterministicUnit(`${seed}:keep:${bar}:${index}`) > densityKeep) continue;

      const startBeat = bar * 4 + event.beat + humanizeBeats(profile.humanizeMs, bpm, `${seed}:h:${bar}:${index}`);
      const nextBeat = cell[index + 1]?.beat ?? 4;
      const gap = Math.max(0.2, nextBeat - event.beat);

      if (event.kind === 'finger') {
        emitNote(notes, {
          pitch: voiceAt(voicing, event.voice, altBass, event.beat),
          startBeat,
          duration: Math.min(0.72, gap * 0.85),
          velocity: deterministicRange(`${seed}:v:${bar}:${index}`, profile.velocityRange[0], profile.velocityRange[1]),
          channel,
          id: `${seed}-ag-${bar}-${index}`,
          minMidi,
          maxMidi,
          articulation: event.voice === 0 ? 'tenuto' : 'normal',
        });
        continue;
      }

      const muted = event.direction === 'mute' || deterministicUnit(`${seed}:mute:${bar}:${index}`) < profile.muteRate;
      const spread = event.direction === 'up' ? -profile.strumSpreadBeats : profile.strumSpreadBeats;
      const ordered = event.direction === 'up' ? [...voicing].reverse() : voicing;
      const strumNotes = muted ? ordered.slice(0, Math.min(3, ordered.length)) : ordered;
      for (let stringIndex = 0; stringIndex < strumNotes.length; stringIndex += 1) {
        emitNote(notes, {
          pitch: strumNotes[stringIndex]!,
          startBeat: startBeat + stringIndex * Math.abs(spread),
          duration: muted ? 0.12 : Math.min(1.1, gap * (event.direction === 'up' ? 0.45 : 0.7)),
          velocity: deterministicRange(
            `${seed}:sv:${bar}:${index}:${stringIndex}`,
            profile.velocityRange[0] - (muted ? 0.12 : 0) - stringIndex * 0.015,
            profile.velocityRange[1] - stringIndex * 0.02
          ),
          channel,
          id: `${seed}-ag-${bar}-${index}-${stringIndex}`,
          minMidi,
          maxMidi,
          articulation: muted ? 'ghost' : event.direction === 'down' ? 'accent' : 'staccato',
        });
      }
    }

    const phraseEnd = (bar + 1) % phraseBars === 0;
    if (phraseEnd && deterministicUnit(`${seed}:fill:${bar}`) < profile.fillRate * density) {
      const fillCount = Math.round(deterministicRange(`${seed}:fill-n:${bar}`, 1, 4.99));
      for (let fill = 0; fill < fillCount; fill += 1) {
        const pc = chord.pitchClasses[fill % chord.pitchClasses.length] ?? pitchClass(voicing[0] ?? 60);
        emitNote(notes, {
          pitch: nearestMidiForPc(pc, (voicing[voicing.length - 1] ?? 64) + (fill % 2 === 0 ? 0 : -2), minMidi, maxMidi),
          startBeat: bar * 4 + 3 + fill * 0.22,
          duration: 0.18,
          velocity: profile.velocityRange[0] + 0.06,
          channel,
          id: `${seed}-ag-fill-${bar}-${fill}`,
          minMidi,
          maxMidi,
          articulation: 'staccato',
        });
      }
    }
  }

  if (notes.length === 0) {
    const chord = chordAtBar(ctx, 0, parsed.tonic, parsed.isMinor);
    const voicing = compactGuitarVoicing(chord.pitchClasses, minMidi, maxMidi, [], `${seed}:fallback`, 4);
    voicing.forEach((pitch, index) => {
      emitNote(notes, {
        pitch,
        startBeat: index * 0.018,
        duration: 1.4,
        velocity: profile.velocityRange[0] + 0.08,
        channel,
        id: `${seed}-ag-fallback-${index}`,
        minMidi,
        maxMidi,
        articulation: 'accent',
      });
    });
  }

  notes.sort((left, right) => left.startBeat - right.startBeat || left.pitch - right.pitch);
  return { notes, profileId: profile.id };
}

export function generateAcousticGuitarPartForSection(
  section: SectionIntent,
  intent: SongIntent,
  harmonicPlan: SectionHarmonyPlan | undefined,
  token: string,
  densityMul: number,
  channel: number,
  prompt?: string,
  extra?: { bassPresent?: boolean; role?: string }
): AcousticGuitarGenerationResult {
  const chords = harmonicPlan?.progression.chords.map((step) => step.chord) ?? intent.explicitProgression;
  return generateAcousticGuitarPart({
    key: intent.key,
    ...(harmonicPlan ? { harmonicPlan } : {}),
    ...(chords && chords.length > 0 ? { chords } : {}),
    sectionType: section.type,
    genre: intent.genre,
    energy: section.energy,
    mood: intent.mood,
    bars: section.length,
    seed: `${token}:acoustic:${section.id}`,
    densityMul,
    ...(prompt ? { prompt } : {}),
    bpm: intent.tempo,
    channel,
    sectionStartBar: section.startBar,
    ...(extra?.bassPresent !== undefined ? { bassPresent: extra.bassPresent } : {}),
    ...(extra?.role ? { role: extra.role } : {}),
  });
}
