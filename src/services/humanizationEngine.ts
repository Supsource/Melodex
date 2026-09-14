import type { ArrangementSection, MidiGenNote, MusicalIntent, TrackType } from '../common/types';
import type { GenNote } from '../core-music/types/note';
import { applyPerformancePlan } from '../core-music/performance/applyPerformancePlan';

export type GrooveTemplate = 'lofi' | 'house' | 'trap' | 'none';

export interface HumanizeOptions {
  trackType: TrackType;
  bpm: number;
  seed: string;
  grooveTemplate: GrooveTemplate;
  /** From project metadata — phrase shaping and dynamic arc. */
  musicalIntent?: MusicalIntent;
  arrangementSection?: ArrangementSection;
}

function roleFromTrackType(trackType: TrackType): string {
  switch (trackType) {
    case 'drums':
    case 'kick':
    case 'snare':
    case 'hihat':
    case 'clap':
    case 'percussion':
      return 'rhythm';
    case 'bass':
    case 'sub_bass':
    case 'synth_bass':
      return 'bass';
    case 'lead':
    case 'vocals':
      return 'melody';
    case 'pads':
    case 'ambient':
    case 'ambient_pad':
    case 'synth':
    case 'fx':
      return 'texture';
    default:
      return 'harmony';
  }
}

function midiToGen(note: MidiGenNote): GenNote {
  const gen: GenNote = {
    pitch: note.midi,
    startBeat: note.time * 4,
    duration: note.duration * 4,
    velocity: note.velocity,
    id: note.id
  };
  return gen;
}

function genToMidi(note: GenNote, original: MidiGenNote): MidiGenNote {
  return {
    ...original,
    midi: note.pitch,
    time: note.startBeat / 4,
    duration: note.duration / 4,
    velocity: note.velocity,
    ...(note.articulation && note.articulation !== 'normal' ? { articulation: note.articulation } : {})
  };
}

/**
 * Thin wrapper around applyPerformancePlan so archived MIDI paths share the
 * Phase 2 performance layer instead of a second humanization stack.
 */
export function humanizeMidi(
  notes: MidiGenNote[],
  options: HumanizeOptions
): MidiGenNote[] {
  if (notes.length === 0) return notes;

  const energy =
    options.grooveTemplate === 'trap' ? 0.75 : options.grooveTemplate === 'house' ? 0.7 : 0.55;

  const performed = applyPerformancePlan(notes.map(midiToGen), {
    genre: options.grooveTemplate === 'none' ? 'pop' : options.grooveTemplate,
    role: roleFromTrackType(options.trackType),
    energy,
    seed: options.seed ?? `humanize:anon:${options.trackType}:${options.bpm}:${notes.length}`,
    ...(options.arrangementSection ? { sectionType: options.arrangementSection } : {})
  });

  return performed.map((note, index) => genToMidi(note, notes[index] ?? notes[0]!));
}

export function applyHumanization(
  trackType: TrackType,
  notes: MidiGenNote[],
  bpm: number,
  template?: string,
  seed?: string
): MidiGenNote[] {
  const templateGroove: GrooveTemplate =
    template === 'lofi' ? 'lofi' : template === 'hiphop' ? 'trap' : 'none';

  return humanizeMidi(notes, {
    trackType,
    bpm,
    seed: seed ?? `humanize:apply:${trackType}:${bpm}:${notes.length}`,
    grooveTemplate: templateGroove
  });
}
