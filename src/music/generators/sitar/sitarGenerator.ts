import type { GenNote } from '../../../core-music/types';
import type { SectionHarmonyPlan } from '../../../core-music/types/chord';
import type { SectionIntent, SongIntent } from '../../../core-music/types/song';
import { deterministicPick, deterministicRange, deterministicUnit } from '../../../core-music/prng';
import {
  getChordTones,
  NOTE_TO_SEMITONE,
  parseProjectKey,
  pickMelodicPitchForTime,
} from '../../harmonicContext';
import {
  SITAR_ENDING_INTERVALS,
  SITAR_INTERVAL_SHAPES,
  SITAR_PICKUP_CELLS,
  SITAR_RHYTHM_CELLS,
  SITAR_SYNC_CELLS,
} from './sitarPhraseCells';
import { resolveSitarStyle } from './resolveSitarProfile';
import {
  SITAR_SECTION_DENSITY,
  type SitarScaleMode,
  type SitarStyleId,
  type SitarStyleProfile,
} from './sitarStyleProfiles';
import { SITAR_FLOOR, SITAR_MIDI_MAX, SITAR_MIDI_MIN } from './sitarIdentity';

const SCALE_INTERVALS: Record<SitarScaleMode, number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  minor_pentatonic: [0, 3, 5, 7, 10],
};

export interface SitarExpressiveEvent {
  type: 'pitch_bend';
  startBeat: number;
  durationBeats: number;
  fromPitch: number;
  toPitch: number;
}

export interface SitarGenerationContext {
  key: string;
  chords?: string[] | undefined;
  harmonicPlan?: SectionHarmonyPlan | undefined;
  sectionType: string;
  genre: string;
  energy?: number | undefined;
  mood?: string | undefined;
  bars: number;
  seed: string;
  densityMul?: number | undefined;
  profileId?: SitarStyleId | undefined;
  prompt?: string | undefined;
  bpm?: number | undefined;
  channel?: number | undefined;
  sectionStartBar?: number | undefined;
}

export interface SitarGenerationResult {
  notes: GenNote[];
  expressiveEvents: SitarExpressiveEvent[];
  profileId: SitarStyleId;
}

interface DraftNote {
  startBeat: number;
  pitch: number;
  duration: number;
  velocity: number;
  articulation?: GenNote['articulation'];
  strong: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

function scalePitchClasses(tonicPc: number, mode: SitarScaleMode): number[] {
  return SCALE_INTERVALS[mode].map((interval) => (tonicPc + interval) % 12);
}

function nearestInClasses(pitch: number, classes: number[], minMidi: number, maxMidi: number): number {
  if (classes.length === 0) return clamp(pitch, minMidi, maxMidi);
  let best = clamp(pitch, minMidi, maxMidi);
  let bestDist = 99;
  for (let candidate = minMidi; candidate <= maxMidi; candidate += 1) {
    if (!classes.includes(pitchClass(candidate))) continue;
    const dist = Math.abs(candidate - pitch);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

function chordAtBar(
  ctx: SitarGenerationContext,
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

function pickCell(profile: SitarStyleProfile, seed: string, phraseIndex: number): number[] {
  if (deterministicUnit(`${seed}:pickup:${phraseIndex}`) < profile.pickupRate) {
    return deterministicPick(`${seed}:pickup-cell:${phraseIndex}`, SITAR_PICKUP_CELLS);
  }
  if (deterministicUnit(`${seed}:sync:${phraseIndex}`) < profile.syncopation) {
    return deterministicPick(`${seed}:sync-cell:${phraseIndex}`, SITAR_SYNC_CELLS);
  }
  return deterministicPick(`${seed}:cell:${phraseIndex}`, SITAR_RHYTHM_CELLS);
}

function motifAction(phraseIndex: number): 'statement' | 'variation' | 'rest' | 'return' {
  const slot = phraseIndex % 4;
  if (slot === 0) return 'statement';
  if (slot === 1) return 'variation';
  if (slot === 2) return 'rest';
  return 'return';
}

function humanizeBeats(ms: number, bpm: number, seed: string): number {
  const beatMs = 60000 / Math.max(40, bpm);
  const maxBeats = (ms / beatMs) * 0.5;
  return deterministicRange(seed, -maxBeats, maxBeats);
}

function applyApproach(
  pitch: number,
  scalePcs: number[],
  minMidi: number,
  maxMidi: number,
  seed: string,
  rate: number
): { approach?: number; pitch: number } {
  if (deterministicUnit(`${seed}:approach`) >= rate) {
    return { pitch };
  }
  const direction = deterministicUnit(`${seed}:dir`) > 0.5 ? -1 : 1;
  const chromatic = pitch + direction;
  const neighbor = nearestInClasses(pitch + direction * 2, scalePcs, minMidi, maxMidi);
  const from = deterministicUnit(`${seed}:chrom`) < 0.35 ? chromatic : neighbor;
  if (from === pitch || from < minMidi || from > maxMidi) {
    return { pitch };
  }
  return { approach: from, pitch };
}

export function generateSitarMelody(ctx: SitarGenerationContext): SitarGenerationResult {
  const parsed = parseProjectKey(ctx.key);
  const tonicPc = NOTE_TO_SEMITONE[parsed.tonic] ?? 0;
  const profile = resolveSitarStyle(ctx.genre, ctx.mood ?? '', ctx.bpm, ctx.prompt, ctx.profileId);
  const minMidi = Math.max(SITAR_FLOOR, profile.midiMin, SITAR_MIDI_MIN - 3);
  const maxMidi = Math.min(SITAR_MIDI_MAX, profile.midiMax);
  const scalePcs = scalePitchClasses(tonicPc, profile.scale);
  const sectionMul = SITAR_SECTION_DENSITY[ctx.sectionType] ?? 0.6;
  const densityMul = ctx.densityMul ?? 1;
  const energy = ctx.energy ?? 0.55;
  const bpm = ctx.bpm ?? 90;
  const seed = ctx.seed;
  const bars = Math.max(1, Math.round(ctx.bars));
  const channel = ctx.channel ?? 0;
  const chords = ctx.chords && ctx.chords.length > 0
    ? ctx.chords
    : ctx.harmonicPlan?.progression.chords.map((step) => step.chord) ?? [];

  const targetPerBar = clamp(
    deterministicRange(`${seed}:npb`, profile.notesPerBar[0], profile.notesPerBar[1]) * sectionMul * densityMul,
    0.25,
    profile.notesPerBar[1] * 1.35
  );

  const notes: DraftNote[] = [];
  const expressiveEvents: SitarExpressiveEvent[] = [];
  let statement: DraftNote[] = [];
  let previousPitch = nearestInClasses(64, scalePcs, minMidi, maxMidi);

  const phraseCount = Math.ceil(bars / profile.phraseBars);

  for (let phraseIndex = 0; phraseIndex < phraseCount; phraseIndex += 1) {
    const phraseStartBar = phraseIndex * profile.phraseBars;
    if (phraseStartBar >= bars) break;
    const action = motifAction(phraseIndex);
    const restRoll = deterministicUnit(`${seed}:rest:${phraseIndex}`);
    if (action === 'rest' && restRoll < profile.restProbability + (1 - sectionMul) * 0.25) {
      continue;
    }

    let onsets = pickCell(profile, `${seed}:cellpick:${phraseIndex}`, phraseIndex);
    if (action === 'rest') {
      onsets = onsets.slice(0, Math.max(1, Math.ceil(onsets.length * 0.4)));
    }
    if (action === 'return' && statement.length > 0) {
      const statementOrigin = Math.floor(statement[0]!.startBeat / (profile.phraseBars * 4)) * (profile.phraseBars * 4);
      onsets = statement.map((note) => note.startBeat - statementOrigin);
    }

    const shape = deterministicPick(`${seed}:shape:${phraseIndex}`, SITAR_INTERVAL_SHAPES);
    const phraseNotes: DraftNote[] = [];
    let pitchCursor = action === 'return' && statement[0]
      ? statement[0].pitch + (deterministicUnit(`${seed}:oct:${phraseIndex}`) > 0.55 ? 12 : 0)
      : previousPitch;

    if (action === 'return') {
      pitchCursor = nearestInClasses(pitchCursor, scalePcs, minMidi, maxMidi);
    }

    for (let i = 0; i < onsets.length; i += 1) {
      const rawBeat = onsets[i]!;
      const startBeat = phraseStartBar * 4 + rawBeat;
      if (startBeat >= bars * 4 - 0.05) continue;
      const barInSection = Math.min(bars - 1, Math.floor(startBeat / 4));
      const chord = chordAtBar(ctx, barInSection, parsed.tonic, parsed.isMinor);
      const strong = Math.abs((startBeat % 1) - 0) < 0.08 || Math.abs((startBeat % 2) - 0) < 0.08;
      const interval = shape[i] ?? shape[shape.length - 1] ?? 0;
      let target = pitchCursor + interval;

      if (i === onsets.length - 1) {
        const ending = deterministicPick(
          `${seed}:end:${phraseIndex}`,
          [...SITAR_ENDING_INTERVALS]
        );
        const root = nearestInClasses(
          Math.floor(minMidi / 12) * 12 + (chord.pitchClasses[0] ?? tonicPc),
          chord.pitchClasses,
          minMidi,
          maxMidi
        );
        target = action === 'variation' ? root : nearestInClasses(pitchCursor + ending, chord.pitchClasses, minMidi, maxMidi);
      } else if (strong) {
        target = nearestInClasses(target, chord.pitchClasses, minMidi, maxMidi);
      } else if (deterministicUnit(`${seed}:pent:${phraseIndex}:${i}`) < 0.35) {
        const pent = scalePitchClasses(tonicPc, 'minor_pentatonic');
        target = nearestInClasses(target, pent, minMidi, maxMidi);
      } else {
        target = pickMelodicPitchForTime({
          chordProgression: chords.length > 0 ? chords : [chord.symbol],
          time: startBeat / 4,
          previousPitch: pitchCursor,
          scalePitchClasses: scalePcs,
          tonic: parsed.tonic,
          isMinor: parsed.isMinor,
          seed: `${seed}:pitch:${phraseIndex}:${i}`,
          barsPerChord: 1,
          minMidi,
          maxMidi,
          chordTonePreference: 0.42,
          melodicContourHint: profile.contour === 'wave' ? 'wave' : profile.contour,
        });
      }

      target = clamp(target, minMidi, maxMidi);
      const approached = applyApproach(target, scalePcs, minMidi, maxMidi, `${seed}:app:${phraseIndex}:${i}`, profile.ornamentRate);
      const duration = clamp(deterministicRange(`${seed}:dur:${phraseIndex}:${i}`, 0.32, 0.85), 0.22, 1.1);
      const velocity = clamp(
        deterministicRange(
          `${seed}:vel:${phraseIndex}:${i}`,
          profile.velocityRange[0],
          profile.velocityRange[1]
        ) + (strong ? 0.06 : 0) + (energy - 0.5) * 0.08,
        0.28,
        0.92
      );
      const timing = humanizeBeats(profile.humanizeMs, bpm, `${seed}:hum:${phraseIndex}:${i}`);
      const noteStart = Math.max(phraseStartBar * 4, startBeat + timing);

      if (approached.approach !== undefined && noteStart > 0.12) {
        phraseNotes.push({
          startBeat: Math.max(0, noteStart - 0.18),
          pitch: approached.approach,
          duration: 0.16,
          velocity: velocity * 0.72,
          articulation: 'ghost',
          strong: false,
        });
        if (deterministicUnit(`${seed}:slide:${phraseIndex}:${i}`) < 0.55) {
          expressiveEvents.push({
            type: 'pitch_bend',
            startBeat: Math.max(0, noteStart - 0.2),
            durationBeats: 0.22,
            fromPitch: approached.approach,
            toPitch: approached.pitch,
          });
        }
      }

      phraseNotes.push({
        startBeat: noteStart,
        pitch: approached.pitch,
        duration,
        velocity,
        articulation: strong ? 'accent' : 'staccato',
        strong,
      });
      pitchCursor = approached.pitch;
    }

    if (phraseNotes.length === 0) continue;
    if (action === 'statement') statement = phraseNotes.map((note) => ({ ...note }));
    if (action === 'variation' && statement.length > 0) {
      phraseNotes[phraseNotes.length - 1] = {
        ...phraseNotes[phraseNotes.length - 1]!,
        pitch: nearestInClasses(
          phraseNotes[phraseNotes.length - 1]!.pitch - 2,
          chordAtBar(ctx, phraseStartBar, parsed.tonic, parsed.isMinor).pitchClasses,
          minMidi,
          maxMidi
        ),
        articulation: 'tenuto',
      };
    }
    notes.push(...phraseNotes);
    previousPitch = phraseNotes[phraseNotes.length - 1]?.pitch ?? previousPitch;
  }

  const maxNotes = Math.max(1, Math.round(targetPerBar * bars));
  const sorted = notes
    .filter((note) => note.startBeat < bars * 4)
    .sort((left, right) => left.startBeat - right.startBeat || left.pitch - right.pitch);

  let kept = sorted;
  if (sorted.length > maxNotes) {
    const ranked = sorted
      .map((note, index) => ({ note, index, score: (note.strong ? 2 : 0) + note.velocity }))
      .sort((left, right) => right.score - left.score)
      .slice(0, maxNotes)
      .sort((left, right) => left.index - right.index)
      .map((entry) => entry.note);
    kept = ranked;
  }

  const genNotes: GenNote[] = kept.map((note, index) => ({
    pitch: clamp(Math.round(note.pitch), SITAR_FLOOR, SITAR_MIDI_MAX),
    startBeat: note.startBeat,
    duration: note.duration,
    velocity: note.velocity,
    channel,
    id: `${seed}-sitar-${index}`,
    ...(note.articulation ? { articulation: note.articulation } : {}),
  }));

  if (genNotes.length === 0) {
    const chord = chordAtBar(ctx, 0, parsed.tonic, parsed.isMinor);
    const pitch = nearestInClasses(60, chord.pitchClasses, minMidi, maxMidi);
    genNotes.push({
      pitch,
      startBeat: 0,
      duration: 0.7,
      velocity: profile.velocityRange[0],
      channel,
      id: `${seed}-sitar-fallback`,
      articulation: 'accent',
    });
  }

  const keptStarts = new Set(genNotes.map((note) => Number(note.startBeat.toFixed(3))));
  const keptEvents = expressiveEvents.filter((event) =>
    keptStarts.has(Number(event.startBeat.toFixed(3))) || keptStarts.has(Number((event.startBeat + 0.18).toFixed(3)))
  ).slice(0, Math.max(1, Math.floor(genNotes.length * 0.2)));

  return {
    notes: genNotes,
    expressiveEvents: keptEvents,
    profileId: profile.id,
  };
}

export function generateSitarMelodyForSection(
  section: SectionIntent,
  intent: SongIntent,
  harmonicPlan: SectionHarmonyPlan | undefined,
  token: string,
  densityMul: number,
  channel: number,
  prompt?: string
): SitarGenerationResult {
  return generateSitarMelody({
    key: intent.key,
    harmonicPlan,
    chords: harmonicPlan?.progression.chords.map((step) => step.chord) ?? intent.explicitProgression,
    sectionType: section.type,
    genre: intent.genre,
    energy: section.energy,
    mood: intent.mood,
    bars: section.length,
    seed: `${token}:sitar:${section.id}`,
    densityMul,
    prompt,
    bpm: intent.tempo,
    channel,
    sectionStartBar: section.startBar,
  });
}
