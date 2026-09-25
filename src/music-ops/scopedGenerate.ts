import { barsToTicks, ticksToBars } from '../common/clips';
import { DEFAULT_DRUM_LANE_MIDIS } from '../common/midiViewLayout';
import type { MidiNoteEvent, MusicProject, Track, TrackType } from '../common/types';
import { PPQ } from '../common/types';
import { generateBassLine } from '../core-music/generator/BassLine';
import { generateSitarMelody, isSitarTrack } from '../music/generators/sitar';
import {
  generateAcousticGuitarPart,
  isAcousticGuitarTrack,
  projectHasBassFloor,
} from '../music/generators/acousticGuitar';
import { chordTonesAtBar, sectionHarmonyPlanForRange } from './harmonyAtBar';
import { isBassTrackType } from './notes';
import type { BarRange, MusicalMutation, PatternSubdivision } from './types';

/**
 * Deterministic in-scope MIDI fill. Never regenerates a whole project.
 * Harmony/counter-melody currently transform existing notes in apply.ts;
 * density thicken uses this echo helper.
 */
export function generateDensityEchoes(notes: MidiNoteEvent[]): MidiNoteEvent[] {
  return notes.flatMap((note) => {
    const echo: MidiNoteEvent = {
      ...note,
      id: `${note.id}-d`,
      startTick: note.startTick + Math.round(PPQ / 2),
      durationTicks: Math.max(1, Math.round(note.durationTicks / 2)),
      velocity: Math.max(1, Math.round(note.velocity * 0.7))
    };
    return [note, echo];
  });
}

function beatsPerBar(timeSignature: string): number {
  const match = timeSignature.trim().match(/^(\d+)\s*\/\s*\d+/);
  const beats = match ? Number(match[1]) : 4;
  return Number.isFinite(beats) && beats > 0 ? beats : 4;
}

function divisorFor(subdivision: PatternSubdivision): number {
  if (subdivision === '16th') {
    return 4;
  }
  if (subdivision === '8th') {
    return 2;
  }
  return 1;
}

function patternNoteId(bar: number, step: number, voice: number): string {
  return `p${bar}_${step}${voice > 0 ? String.fromCharCode(97 + voice) : ''}`.slice(0, 16);
}

const KIT_KICK = DEFAULT_DRUM_LANE_MIDIS[0]!;
const KIT_SNARE = DEFAULT_DRUM_LANE_MIDIS[1]!;
const KIT_HAT = DEFAULT_DRUM_LANE_MIDIS[2]!;
const KIT_OPEN = DEFAULT_DRUM_LANE_MIDIS[3]!;

function isDrumKitTrackType(type: TrackType | undefined): boolean {
  return type === 'drums'
    || type === 'percussion'
    || type === 'kick'
    || type === 'snare'
    || type === 'hihat'
    || type === 'clap';
}

export function bassPatternSeed(projectId: string, trackId: string, range: BarRange): string {
  return `${projectId}:bass:${trackId}:${range.startBar}-${range.endBar}`;
}

export function bassEnergyForMutation(
  mutation: Extract<MusicalMutation, { type: 'generatePattern' }>
): number {
  if (mutation.subdivision === '16th') {
    return 0.72;
  }
  if (mutation.subdivision === 'quarter') {
    return 0.32;
  }
  return 0.55;
}

export function bassGenreFromProject(project: MusicProject): string {
  const style = project.metadata?.style;
  return typeof style === 'string' && style.length > 0 ? style : 'lofi';
}

export function bassMoodFromProject(project: MusicProject): string {
  const mood = project.metadata?.mood;
  return typeof mood === 'string' && mood.length > 0 ? mood : 'chill';
}

export function bassIntentFromProject(project: MusicProject): { genre: string; mood: string } {
  return { genre: bassGenreFromProject(project), mood: bassMoodFromProject(project) };
}

export function phraseNotesToClipEvents(
  phrases: Array<{ pitch: number; startBeat: number; duration: number; velocity: number; articulation?: string }>,
  clipStartBar: number,
  rangeStartBar: number,
  beats: number,
  ticksPerBeat: number
): MidiNoteEvent[] {
  const clipStart0 = clipStartBar - 1;
  const beatOffset = (rangeStartBar - clipStartBar) * beats;
  return phrases.map((phrase, index) => {
    const startTick = Math.max(0, Math.round((beatOffset + phrase.startBeat) * ticksPerBeat));
    const durationTicks = Math.max(1, Math.round(phrase.duration * ticksPerBeat));
    const articulation = phrase.articulation;
    return {
      id: `b${rangeStartBar}_${index}`.slice(0, 16),
      pitch: phrase.pitch,
      startTick,
      durationTicks,
      velocity: Math.max(1, Math.min(127, Math.round(phrase.velocity * 127))),
      channel: 0,
      time: clipStart0 + ticksToBars(startTick),
      duration: ticksToBars(durationTicks),
      ...(articulation === 'legato' || articulation === 'staccato' || articulation === 'tenuto'
        || articulation === 'accent' || articulation === 'ghost' || articulation === 'normal'
        ? { articulation }
        : {})
    };
  });
}

function generateBassGroove(
  project: MusicProject,
  mutation: Extract<MusicalMutation, { type: 'generatePattern' }>,
  clipStartBar: number,
  beats: number,
  ticksPerBeat: number
): MidiNoteEvent[] {
  const bars = Math.max(0, mutation.barRange.endBar - mutation.barRange.startBar);
  if (bars === 0) {
    return [];
  }
  const harmonicPlan = sectionHarmonyPlanForRange(project, mutation.barRange);
  const phrases = generateBassLine(
    bars,
    bassEnergyForMutation(mutation),
    harmonicPlan,
    bassIntentFromProject(project),
    bassPatternSeed(project.id, mutation.trackId, mutation.barRange)
  );
  return phraseNotesToClipEvents(phrases, clipStartBar, mutation.barRange.startBar, beats, ticksPerBeat);
}

function generateSitarGroove(
  project: MusicProject,
  mutation: Extract<MusicalMutation, { type: 'generatePattern' }>,
  clipStartBar: number,
  beats: number,
  ticksPerBeat: number
): MidiNoteEvent[] {
  const bars = Math.max(0, mutation.barRange.endBar - mutation.barRange.startBar);
  if (bars === 0) {
    return [];
  }
  const harmonicPlan = sectionHarmonyPlanForRange(project, mutation.barRange);
  const chords = harmonicPlan.progression.chords.map((step) => step.chord);
  const section = project.arrangement.find((entry) => (
    mutation.barRange.startBar >= entry.startBar
    && mutation.barRange.startBar < entry.startBar + entry.length
  ));
  const generated = generateSitarMelody({
    key: project.key,
    harmonicPlan,
    ...(chords.length > 0 ? { chords } : {}),
    sectionType: section?.type ?? 'verse',
    genre: bassGenreFromProject(project),
    mood: bassMoodFromProject(project),
    bars,
    seed: `${project.id}:sitar:${mutation.trackId}:${mutation.barRange.startBar}-${mutation.barRange.endBar}`,
    bpm: project.bpm,
    sectionStartBar: mutation.barRange.startBar,
  });
  return phraseNotesToClipEvents(generated.notes, clipStartBar, mutation.barRange.startBar, beats, ticksPerBeat);
}

function generateAcousticGuitarGroove(
  project: MusicProject,
  mutation: Extract<MusicalMutation, { type: 'generatePattern' }>,
  clipStartBar: number,
  beats: number,
  ticksPerBeat: number
): MidiNoteEvent[] {
  const bars = Math.max(0, mutation.barRange.endBar - mutation.barRange.startBar);
  if (bars === 0) {
    return [];
  }
  const harmonicPlan = sectionHarmonyPlanForRange(project, mutation.barRange);
  const chords = harmonicPlan.progression.chords.map((step) => step.chord);
  const section = project.arrangement.find((entry) => (
    mutation.barRange.startBar >= entry.startBar
    && mutation.barRange.startBar < entry.startBar + entry.length
  ));
  const generated = generateAcousticGuitarPart({
    key: project.key,
    harmonicPlan,
    ...(chords.length > 0 ? { chords } : {}),
    sectionType: section?.type ?? 'verse',
    genre: bassGenreFromProject(project),
    mood: bassMoodFromProject(project),
    bars,
    seed: `${project.id}:acoustic:${mutation.trackId}:${mutation.barRange.startBar}-${mutation.barRange.endBar}`,
    bpm: project.bpm,
    sectionStartBar: mutation.barRange.startBar,
    bassPresent: projectHasBassFloor(project.tracks),
  });
  return phraseNotesToClipEvents(generated.notes, clipStartBar, mutation.barRange.startBar, beats, ticksPerBeat);
}

function pushKitHit(
  notes: MidiNoteEvent[],
  args: {
    bar: number;
    step: number;
    voice: number;
    pitch: number;
    startTick: number;
    durationTicks: number;
    velocity: number;
    clipStart0: number;
  }
): void {
  notes.push({
    id: patternNoteId(args.bar, args.step, args.voice),
    pitch: args.pitch,
    startTick: args.startTick,
    durationTicks: args.durationTicks,
    velocity: args.velocity,
    channel: 9,
    time: args.clipStart0 + ticksToBars(args.startTick),
    duration: ticksToBars(args.durationTicks)
  });
}

/** Kick/snare/hat groove on GM drum-lane pitches so the drum roll can show hits. */
function generateDrumGroove(
  mutation: Extract<MusicalMutation, { type: 'generatePattern' }>,
  clipStartBar: number,
  beats: number,
  ticksPerBeat: number
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const clipStart0 = clipStartBar - 1;
  const hatTicks = Math.max(1, Math.round(ticksPerBeat / 2));
  const hitTicks = Math.max(1, Math.round(ticksPerBeat / 8));
  for (let bar = mutation.barRange.startBar; bar < mutation.barRange.endBar; bar += 1) {
    const barTick = barsToTicks(bar - clipStartBar);
    for (let beat = 0; beat < beats; beat += 1) {
      const beatTick = barTick + beat * ticksPerBeat;
      if (beat % 2 === 0) {
        pushKitHit(notes, {
          bar,
          step: beat,
          voice: 0,
          pitch: KIT_KICK,
          startTick: beatTick,
          durationTicks: hitTicks,
          velocity: 100,
          clipStart0
        });
      } else {
        pushKitHit(notes, {
          bar,
          step: beat,
          voice: 0,
          pitch: KIT_SNARE,
          startTick: beatTick,
          durationTicks: hitTicks,
          velocity: 96,
          clipStart0
        });
      }
      for (let eighth = 0; eighth < 2; eighth += 1) {
        const openHat = beat === beats - 1 && eighth === 1;
        pushKitHit(notes, {
          bar,
          step: beat * 2 + eighth,
          voice: 1,
          pitch: openHat ? KIT_OPEN : KIT_HAT,
          startTick: beatTick + eighth * hatTicks,
          durationTicks: openHat ? hitTicks * 2 : Math.max(1, Math.round(hatTicks * 0.45)),
          velocity: openHat ? 78 : eighth === 0 ? 70 : 52,
          clipStart0
        });
      }
    }
  }
  return notes;
}

export function generateScopedPattern(
  project: MusicProject,
  mutation: Extract<MusicalMutation, { type: 'generatePattern' }>,
  clipStartBar: number,
  host?: Pick<Track, 'type' | 'instrumentId' | 'gmProgram'>
): MidiNoteEvent[] {
  const beats = beatsPerBar(project.timeSignature ?? '4/4');
  const ticksPerBar = barsToTicks(1);
  const ticksPerBeat = Math.max(1, Math.round(ticksPerBar / beats));
  if (isDrumKitTrackType(host?.type) || isDrumKitTrackType(mutation.createTrack?.trackType)) {
    return generateDrumGroove(mutation, clipStartBar, beats, ticksPerBeat);
  }
  if (isBassTrackType(host?.type) || isBassTrackType(mutation.createTrack?.trackType)) {
    return generateBassGroove(project, mutation, clipStartBar, beats, ticksPerBeat);
  }
  if (
    (host ? isSitarTrack(host) : false)
    || mutation.createTrack?.trackType === 'sitar'
    || mutation.createTrack?.instrumentId === 'sitar'
    || /\bsitar\b/i.test(mutation.createTrack?.name ?? '')
  ) {
    return generateSitarGroove(project, mutation, clipStartBar, beats, ticksPerBeat);
  }
  if (
    (host ? isAcousticGuitarTrack(host) : false)
    || mutation.createTrack?.trackType === 'acoustic_guitar'
    || mutation.createTrack?.instrumentId === 'guitar_acoustic'
    || /\bacoustic guitar\b/i.test(mutation.createTrack?.name ?? '')
  ) {
    return generateAcousticGuitarGroove(project, mutation, clipStartBar, beats, ticksPerBeat);
  }
  const divisor = divisorFor(mutation.subdivision);
  const stepTicks = Math.max(1, Math.round(ticksPerBeat / divisor));
  const durationTicks = mutation.patternType === 'block'
    ? stepTicks
    : Math.max(1, Math.round(stepTicks * 0.7));
  const stepsPerBar = beats * divisor;
  const notes: MidiNoteEvent[] = [];
  const arpCycle = [0, 1, 2, 1];
  const ostinatoCycle = [0, 2, 0, 1];
  const clipStart0 = clipStartBar - 1;

  for (let bar = mutation.barRange.startBar; bar < mutation.barRange.endBar; bar += 1) {
    const tones = chordTonesAtBar(project, bar, mutation.barRange, mutation.octave);
    if (tones.length === 0) {
      continue;
    }
    const barTick = barsToTicks(bar - clipStartBar);
    for (let step = 0; step < stepsPerBar; step += 1) {
      if (mutation.patternType === 'arpeggiated' && step % 4 === 3) {
        continue;
      }
      const startTick = barTick + step * stepTicks;
      const time = clipStart0 + ticksToBars(startTick);
      const duration = ticksToBars(durationTicks);
      if (mutation.patternType === 'block') {
        tones.forEach((pitch, voice) => {
          notes.push({
            id: patternNoteId(bar, step, voice),
            pitch,
            startTick,
            durationTicks,
            velocity: 72,
            channel: 0,
            time,
            duration
          });
        });
        continue;
      }
      const cycle = mutation.patternType === 'arpeggiated' ? arpCycle : ostinatoCycle;
      const cycleIndex = cycle[step % cycle.length] ?? 0;
      const pitch = tones[cycleIndex % tones.length] ?? 60;
      notes.push({
        id: patternNoteId(bar, step, 0),
        pitch,
        startTick,
        durationTicks,
        velocity: 72,
        channel: 0,
        time,
        duration
      });
    }
  }
  return notes;
}
