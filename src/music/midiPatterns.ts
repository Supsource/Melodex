import { barsToTicks } from '@common/clips';
import type { MidiNoteEvent, TrackType } from '@common/types';

export interface MidiPattern {
  id: string;
  name: string;
  category: string;
  tags: string[];
  durationBars: number;
  notes: Array<{
    midi: number;
    timeOffset: number;
    duration: number;
    velocity: number;
  }>;
}

export const midiPatterns: MidiPattern[] = [
  // Drum patterns
  {
    id: 'drum-basic-beat',
    name: 'Basic Beat',
    category: 'Drums',
    tags: ['basic', '4/4', 'backbeat'],
    durationBars: 4,
    notes: [
      { midi: 36, timeOffset: 0, duration: 0.1, velocity: 0.9 },
      { midi: 36, timeOffset: 1, duration: 0.1, velocity: 0.85 },
      { midi: 36, timeOffset: 2, duration: 0.1, velocity: 0.9 },
      { midi: 36, timeOffset: 3, duration: 0.1, velocity: 0.85 },
      { midi: 38, timeOffset: 0.5, duration: 0.1, velocity: 0.8 },
      { midi: 38, timeOffset: 2.5, duration: 0.1, velocity: 0.85 },
      { midi: 42, timeOffset: 0, duration: 0.05, velocity: 0.5 },
      { midi: 42, timeOffset: 0.5, duration: 0.05, velocity: 0.45 },
      { midi: 42, timeOffset: 1, duration: 0.05, velocity: 0.5 },
      { midi: 42, timeOffset: 1.5, duration: 0.05, velocity: 0.45 },
      { midi: 42, timeOffset: 2, duration: 0.05, velocity: 0.5 },
      { midi: 42, timeOffset: 2.5, duration: 0.05, velocity: 0.45 },
      { midi: 42, timeOffset: 3, duration: 0.05, velocity: 0.5 },
      { midi: 42, timeOffset: 3.5, duration: 0.05, velocity: 0.45 },
    ]
  },
  {
    id: 'drum-half-time',
    name: 'Half-Time Groove',
    category: 'Drums',
    tags: ['half-time', 'hiphop', 'groovy'],
    durationBars: 4,
    notes: [
      { midi: 36, timeOffset: 0, duration: 0.15, velocity: 0.95 },
      { midi: 36, timeOffset: 2, duration: 0.15, velocity: 0.9 },
      { midi: 38, timeOffset: 1, duration: 0.12, velocity: 0.8 },
      { midi: 38, timeOffset: 3, duration: 0.12, velocity: 0.85 },
      { midi: 42, timeOffset: 0, duration: 0.05, velocity: 0.4 },
      { midi: 42, timeOffset: 1, duration: 0.05, velocity: 0.35 },
      { midi: 42, timeOffset: 2, duration: 0.05, velocity: 0.4 },
      { midi: 42, timeOffset: 3, duration: 0.05, velocity: 0.35 },
    ]
  },
  {
    id: 'drum-breakbeat',
    name: 'Breakbeat',
    category: 'Drums',
    tags: ['break', 'dnb', 'intense'],
    durationBars: 2,
    notes: [
      { midi: 36, timeOffset: 0, duration: 0.1, velocity: 0.95 },
      { midi: 36, timeOffset: 0.5, duration: 0.1, velocity: 0.85 },
      { midi: 36, timeOffset: 0.75, duration: 0.1, velocity: 0.8 },
      { midi: 38, timeOffset: 0.25, duration: 0.1, velocity: 0.85 },
      { midi: 38, timeOffset: 1, duration: 0.1, velocity: 0.9 },
      { midi: 38, timeOffset: 1.25, duration: 0.1, velocity: 0.8 },
      { midi: 42, timeOffset: 0, duration: 0.05, velocity: 0.5 },
      { midi: 42, timeOffset: 0.25, duration: 0.05, velocity: 0.45 },
      { midi: 42, timeOffset: 0.5, duration: 0.05, velocity: 0.5 },
      { midi: 42, timeOffset: 0.75, duration: 0.05, velocity: 0.45 },
      { midi: 42, timeOffset: 1, duration: 0.05, velocity: 0.5 },
      { midi: 42, timeOffset: 1.25, duration: 0.05, velocity: 0.45 },
    ]
  },
  // Bass patterns
  {
    id: 'bass-walking',
    name: 'Walking Bass',
    category: 'Bass',
    tags: ['walking', 'jazz', 'bassline'],
    durationBars: 4,
    notes: [
      { midi: 36, timeOffset: 0, duration: 0.4, velocity: 0.8 },
      { midi: 38, timeOffset: 0.5, duration: 0.3, velocity: 0.7 },
      { midi: 43, timeOffset: 1, duration: 0.4, velocity: 0.75 },
      { midi: 45, timeOffset: 1.5, duration: 0.3, velocity: 0.7 },
      { midi: 48, timeOffset: 2, duration: 0.4, velocity: 0.8 },
      { midi: 43, timeOffset: 2.5, duration: 0.3, velocity: 0.7 },
      { midi: 45, timeOffset: 3, duration: 0.4, velocity: 0.75 },
      { midi: 43, timeOffset: 3.5, duration: 0.3, velocity: 0.7 },
    ]
  },
  {
    id: 'bass-synth-pattern',
    name: 'Synth Bass Pattern',
    category: 'Bass',
    tags: ['synth', 'electronic', 'pattern'],
    durationBars: 4,
    notes: [
      { midi: 36, timeOffset: 0, duration: 0.2, velocity: 0.85 },
      { midi: 36, timeOffset: 0.5, duration: 0.2, velocity: 0.75 },
      { midi: 36, timeOffset: 1, duration: 0.2, velocity: 0.85 },
      { midi: 36, timeOffset: 1.5, duration: 0.2, velocity: 0.75 },
      { midi: 36, timeOffset: 2, duration: 0.2, velocity: 0.85 },
      { midi: 36, timeOffset: 2.5, duration: 0.2, velocity: 0.8 },
      { midi: 36, timeOffset: 3, duration: 0.2, velocity: 0.85 },
      { midi: 36, timeOffset: 3.5, duration: 0.2, velocity: 0.75 },
    ]
  },
  {
    id: 'bass-808-pattern',
    name: '808 Bass Line',
    category: 'Bass',
    tags: ['808', 'trap', 'hiphop'],
    durationBars: 4,
    notes: [
      { midi: 36, timeOffset: 0, duration: 0.5, velocity: 1.0 },
      { midi: 36, timeOffset: 0.75, duration: 0.25, velocity: 0.7 },
      { midi: 36, timeOffset: 1, duration: 0.5, velocity: 0.9 },
      { midi: 36, timeOffset: 2, duration: 0.5, velocity: 1.0 },
      { midi: 36, timeOffset: 2.75, duration: 0.25, velocity: 0.7 },
      { midi: 36, timeOffset: 3, duration: 0.5, velocity: 0.85 },
      { midi: 36, timeOffset: 3.75, duration: 0.25, velocity: 0.65 },
    ]
  },
  // Chord patterns
  {
    id: 'chord-minor-prog',
    name: 'Minor Pop Progression',
    category: 'Chords',
    tags: ['pop', 'minor', '4-bar'],
    durationBars: 4,
    notes: [
      { midi: 60, timeOffset: 0, duration: 1.5, velocity: 0.7 },
      { midi: 63, timeOffset: 0, duration: 1.5, velocity: 0.65 },
      { midi: 67, timeOffset: 0, duration: 1.5, velocity: 0.6 },
      { midi: 72, timeOffset: 0, duration: 1.5, velocity: 0.55 },
      { midi: 58, timeOffset: 2, duration: 1.5, velocity: 0.7 },
      { midi: 62, timeOffset: 2, duration: 1.5, velocity: 0.65 },
      { midi: 65, timeOffset: 2, duration: 1.5, velocity: 0.6 },
      { midi: 70, timeOffset: 2, duration: 1.5, velocity: 0.55 },
    ]
  },
  {
    id: 'chord-major-lofi',
    name: 'Major LoFi Progression',
    category: 'Chords',
    tags: ['lofi', 'major', 'chill'],
    durationBars: 4,
    notes: [
      { midi: 60, timeOffset: 0, duration: 1.5, velocity: 0.6 },
      { midi: 64, timeOffset: 0, duration: 1.5, velocity: 0.55 },
      { midi: 67, timeOffset: 0, duration: 1.5, velocity: 0.5 },
      { midi: 72, timeOffset: 0, duration: 1.5, velocity: 0.45 },
      { midi: 62, timeOffset: 2, duration: 1.5, velocity: 0.6 },
      { midi: 65, timeOffset: 2, duration: 1.5, velocity: 0.55 },
      { midi: 69, timeOffset: 2, duration: 1.5, velocity: 0.5 },
      { midi: 74, timeOffset: 2, duration: 1.5, velocity: 0.45 },
    ]
  },
  {
    id: 'chord-pad-swell',
    name: 'Pad Swell',
    category: 'Chords',
    tags: ['pad', 'ambient', 'swell'],
    durationBars: 8,
    notes: [
      { midi: 60, timeOffset: 0, duration: 4, velocity: 0.4 },
      { midi: 64, timeOffset: 0, duration: 4, velocity: 0.35 },
      { midi: 67, timeOffset: 0, duration: 4, velocity: 0.3 },
      { midi: 72, timeOffset: 4, duration: 4, velocity: 0.4 },
      { midi: 65, timeOffset: 4, duration: 4, velocity: 0.35 },
      { midi: 69, timeOffset: 4, duration: 4, velocity: 0.3 },
    ]
  },
  // Lead/Melody patterns
  {
    id: 'lead-simple-motif',
    name: 'Simple Melody',
    category: 'Lead',
    tags: ['simple', 'melody', 'pop'],
    durationBars: 4,
    notes: [
      { midi: 72, timeOffset: 0, duration: 0.4, velocity: 0.75 },
      { midi: 74, timeOffset: 0.5, duration: 0.4, velocity: 0.7 },
      { midi: 76, timeOffset: 1, duration: 0.4, velocity: 0.75 },
      { midi: 74, timeOffset: 1.5, duration: 0.4, velocity: 0.7 },
      { midi: 72, timeOffset: 2, duration: 0.4, velocity: 0.75 },
      { midi: 69, timeOffset: 2.5, duration: 0.4, velocity: 0.7 },
      { midi: 67, timeOffset: 3, duration: 0.8, velocity: 0.7 },
    ]
  },
  {
    id: 'lead-arpeggio',
    name: 'Arpeggio Pattern',
    category: 'Lead',
    tags: ['arp', 'arpeggio', 'electronic'],
    durationBars: 2,
    notes: [
      { midi: 60, timeOffset: 0, duration: 0.2, velocity: 0.6 },
      { midi: 64, timeOffset: 0.25, duration: 0.2, velocity: 0.6 },
      { midi: 67, timeOffset: 0.5, duration: 0.2, velocity: 0.6 },
      { midi: 72, timeOffset: 0.75, duration: 0.2, velocity: 0.6 },
      { midi: 67, timeOffset: 1, duration: 0.2, velocity: 0.6 },
      { midi: 64, timeOffset: 1.25, duration: 0.2, velocity: 0.6 },
      { midi: 60, timeOffset: 1.5, duration: 0.2, velocity: 0.6 },
      { midi: 55, timeOffset: 1.75, duration: 0.2, velocity: 0.6 },
    ]
  },
];

export function getPatternById(id: string): MidiPattern | undefined {
  return midiPatterns.find(p => p.id === id);
}

export function getPatternsByCategory(category: string): MidiPattern[] {
  return midiPatterns.filter(p => p.category === category);
}

export function getPatternsForTrackType(trackType: TrackType): MidiPattern[] {
  switch (trackType) {
    case 'drums':
    case 'kick':
    case 'snare':
    case 'hihat':
    case 'clap':
    case 'percussion':
      return getPatternsByCategory('Drums');
    case 'bass':
    case 'sub_bass':
    case 'synth_bass':
      return getPatternsByCategory('Bass');
    case 'piano':
    case 'electric_piano':
    case 'organ':
    case 'pads':
    case 'ambient':
    case 'ambient_pad':
    case 'choir_pad':
    case 'synth':
      return getPatternsByCategory('Chords');
    case 'lead':
    case 'synth_lead':
    case 'pluck':
      return getPatternsByCategory('Lead');
    default:
      return midiPatterns;
  }
}

export function createMidiNotesFromPattern(
  pattern: MidiPattern,
  startBar: number,
  channel: number = 0
): MidiNoteEvent[] {
  void startBar;
  return pattern.notes.map((note) => ({
    id: crypto.randomUUID().replace(/-/g, '').slice(0, 12),
    pitch: note.midi,
    startTick: Math.max(0, barsToTicks(note.timeOffset)),
    durationTicks: Math.max(1, barsToTicks(note.duration)),
    velocity:
      note.velocity <= 1 && note.velocity > 0
        ? Math.max(1, Math.min(127, Math.round(note.velocity * 127)))
        : Math.max(1, Math.min(127, Math.round(note.velocity))),
    channel
  }));
}
