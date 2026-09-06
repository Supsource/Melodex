import { barsToTicks, ticksToBars } from '../common/clips';
import type { MidiNoteEvent, MusicProject } from '../common/types';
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

export function generateScopedPattern(
  project: MusicProject,
  mutation: Extract<MusicalMutation, { type: 'generatePattern' }>,
  clipStartBar: number
): MidiNoteEvent[] {
  const beats = beatsPerBar(project.timeSignature ?? '4/4');
  const ticksPerBar = barsToTicks(1);
  const ticksPerBeat = Math.max(1, Math.round(ticksPerBar / beats));
  const divisor = divisorFor(mutation.subdivision);
  const durationTicks = Math.max(1, Math.round(ticksPerBeat / divisor));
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
      const startTick = barTick + step * durationTicks;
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
