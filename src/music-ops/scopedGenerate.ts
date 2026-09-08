import { barsToTicks, ticksToBars } from '../common/clips';
import { DEFAULT_DRUM_LANE_MIDIS } from '../common/midiViewLayout';
import type { MidiNoteEvent, MusicProject, Track, TrackType } from '../common/types';
import { PPQ } from '../common/types';
import { chordTonesAtBar } from './harmonyAtBar';
import type { MusicalMutation, PatternSubdivision } from './types';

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
  host?: Pick<Track, 'type'>
): MidiNoteEvent[] {
  const beats = beatsPerBar(project.timeSignature ?? '4/4');
  const ticksPerBar = barsToTicks(1);
  const ticksPerBeat = Math.max(1, Math.round(ticksPerBar / beats));
  if (isDrumKitTrackType(host?.type) || isDrumKitTrackType(mutation.createTrack?.trackType)) {
    return generateDrumGroove(mutation, clipStartBar, beats, ticksPerBeat);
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
