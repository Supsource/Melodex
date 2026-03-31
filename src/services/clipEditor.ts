import type {
  ArrangementSection,
  MidiClip,
  MidiNoteEvent,
  MusicProject,
  Track
} from '../common/types';
import { patternFromMidiNotes, generateMidiFromPattern } from '../musicEngine/patternToMidi';
import {
  type PatternGrid,
  addStepEvent as gridAddStepEvent,
  moveStepEvent as gridMoveStepEvent,
  removeStepEvent as gridRemoveStepEvent
} from '../musicEngine/patternGrid';

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11
};

interface ArrangementBlock {
  section: ArrangementSection;
  barStart: number;
  barLength: number;
}

function parseKey(key: string): { tonic: string; isMinor: boolean } {
  const normalized = key.trim() || 'A Minor';
  const [tonicRaw, modeRaw] = normalized.split(/\s+/);
  const tonicCandidate = tonicRaw ?? 'A';
  const tonic = NOTE_TO_SEMITONE[tonicCandidate] !== undefined ? tonicCandidate : 'A';

  return {
    tonic,
    isMinor: modeRaw?.toLowerCase().includes('minor') ?? true
  };
}

function midiToPitch(midi: number): string {
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const note = noteNames[((midi % 12) + 12) % 12] ?? 'C';
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
}

function note(midi: number, time: number, duration: number, velocity: number): MidiNoteEvent {
  return {
    id: crypto.randomUUID(),
    midi,
    pitch: midiToPitch(midi),
    time,
    duration,
    velocity
  };
}

function tonicMidi(tonic: string, octave: number): number {
  return 12 * (octave + 1) + (NOTE_TO_SEMITONE[tonic] ?? 9);
}

function chordTones(root: number, isMinor: boolean): number[] {
  return [root, root + (isMinor ? 3 : 4), root + 7];
}

function isArrangementBlock(value: unknown): value is ArrangementBlock {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;

  return (
    (candidate.section === 'intro' ||
      candidate.section === 'verse' ||
      candidate.section === 'chorus' ||
      candidate.section === 'bridge' ||
      candidate.section === 'outro') &&
    typeof candidate.barStart === 'number' &&
    typeof candidate.barLength === 'number'
  );
}

function sectionForBar(project: MusicProject, barStart: number): ArrangementSection {
  const rawArrangement = project.metadata.arrangement;
  const arrangement: ArrangementBlock[] = Array.isArray(rawArrangement)
    ? rawArrangement.reduce<ArrangementBlock[]>((sections, section) => {
        if (isArrangementBlock(section)) {
          sections.push(section);
        }

        return sections;
      }, [])
    : [];

  const match = arrangement.find(
    (section) => barStart >= section.barStart && barStart < section.barStart + section.barLength
  );

  return match?.section ?? 'verse';
}

function patternForTrack(track: Track): string {
  switch (track.type) {
    case 'drums':
      return 'manual-drums';
    case 'percussion':
      return 'manual-percussion';
    case 'bass':
      return 'manual-bass';
    case 'piano':
      return 'manual-chords';
    case 'pads':
      return 'manual-pads';
    case 'lead':
      return 'manual-lead';
    case 'guitar':
      return 'manual-guitar';
    case 'synth':
      return 'manual-pad';
    case 'strings':
      return 'manual-strings';
    case 'ambient':
      return 'manual-ambient';
    case 'vocals':
      return 'manual-vocals';
    case 'fx':
      return 'manual-fx';
    default:
      return 'manual-clip';
  }
}

function buildClipNotes(project: MusicProject, track: Track, barStart: number, barLength: number): MidiNoteEvent[] {
  const key = parseKey(project.key);
  const rootLow = tonicMidi(key.tonic, 2);
  const rootMid = tonicMidi(key.tonic, 4);
  const rootHigh = tonicMidi(key.tonic, 5);
  const notes: MidiNoteEvent[] = [];
  const clipOffset = barStart - 1;

  if (track.type === 'drums') {
    for (let bar = 0; bar < barLength; bar += 1) {
      const start = clipOffset + bar;
      notes.push(note(36, start, 0.2, 0.82));
      notes.push(note(42, start, 0.08, 0.46));
      notes.push(note(38, start + 0.5, 0.16, 0.72));
      notes.push(note(42, start + 0.5, 0.08, 0.42));
    }

    return notes;
  }

  if (track.type === 'percussion') {
    for (let bar = 0; bar < barLength; bar += 1) {
      const start = clipOffset + bar;
      notes.push(note(54, start, 0.08, 0.34));
      notes.push(note(54, start + 0.25, 0.08, 0.28));
      notes.push(note(37, start + 0.5, 0.06, 0.3));
      notes.push(note(54, start + 0.75, 0.08, 0.32));
    }

    return notes;
  }

  if (track.type === 'bass') {
    for (let bar = 0; bar < barLength; bar += 1) {
      const start = clipOffset + bar;
      notes.push(note(rootLow, start, 0.48, 0.74));
      notes.push(note(rootLow + 7, start + 0.5, 0.28, 0.52));
    }

    return notes;
  }

  if (track.type === 'piano') {
    const chord = chordTones(rootMid, key.isMinor);

    for (let bar = 0; bar < barLength; bar += 2) {
      const start = clipOffset + bar;
      chord.forEach((midi) => {
        notes.push(note(midi, start, Math.min(1.8, barLength - bar), 0.62));
      });
    }

    return notes;
  }

  if (track.type === 'lead') {
    for (let bar = 0; bar < barLength; bar += 2) {
      const start = clipOffset + bar;
      notes.push(note(rootHigh + 12, start, 0.24, 0.54));
      notes.push(note(rootHigh + 15, start + 0.5, 0.18, 0.5));
      notes.push(note(rootHigh + 19, start + 1, 0.28, 0.58));
    }

    return notes;
  }

  if (track.type === 'guitar') {
    const chord = chordTones(rootMid, key.isMinor);

    for (let bar = 0; bar < barLength; bar += 1) {
      const start = clipOffset + bar;
      chord.forEach((midi, index) => {
        notes.push(note(midi + 7, start + index * 0.08, 0.42, 0.5 - index * 0.04));
      });
    }

    return notes;
  }

  if (track.type === 'pads' || track.type === 'synth' || track.type === 'strings' || track.type === 'ambient' || track.type === 'vocals') {
    const chord = chordTones(rootMid, key.isMinor);
    const sustain = Math.max(1.5, Math.min(3.5, barLength - 0.1));

    chord.forEach((midi, index) => {
      const registerOffset =
        track.type === 'strings' ? 12 :
        track.type === 'ambient' ? 19 :
        track.type === 'vocals' ? 7 :
        0;
      notes.push(note(midi + registerOffset + (index === 0 ? 12 : 0), clipOffset, sustain, 0.44));
    });

    return notes;
  }

  notes.push(note(rootHigh + 7, clipOffset, 0.6, 0.3));
  notes.push(note(rootHigh + 12, clipOffset + Math.max(0.5, barLength - 0.5), 0.45, 0.22));
  return notes;
}

export function createManualMidiClip(
  project: MusicProject,
  track: Track,
  barStart: number,
  barLength: number
): MidiClip {
  const notes = buildClipNotes(project, track, barStart, barLength);
  const stepGrid = patternFromMidiNotes(notes, barStart, barLength, project.bpm);

  return {
    id: crypto.randomUUID(),
    section: sectionForBar(project, barStart),
    barStart,
    barLength,
    pattern: patternForTrack(track),
    notes,
    stepGrid,
    updatedAt: new Date().toISOString()
  };
}

export function resizeMidiClip(
  project: MusicProject,
  track: Track,
  clip: MidiClip,
  barStart: number,
  barLength: number
): MidiClip {
  const notes = buildClipNotes(project, track, barStart, barLength);
  const stepGrid = patternFromMidiNotes(notes, barStart, barLength, project.bpm);

  return {
    ...clip,
    section: sectionForBar(project, barStart),
    barStart,
    barLength,
    notes,
    stepGrid,
    updatedAt: new Date().toISOString()
  };
}

// ---------------------------------------------------------------------------
// Pattern editing helpers
// These operate on clip.stepGrid and re-derive clip.notes via patternToMidi.
// ---------------------------------------------------------------------------

/**
 * Move a step event within a clip's pattern grid.
 * Returns an updated clip with both `stepGrid` and `notes` refreshed.
 */
export function moveClipStepEvent(
  clip: MidiClip,
  eventId: string,
  newStep: number,
  bpm: number
): MidiClip {
  if (!clip.stepGrid) {
    return clip;
  }

  const updatedGrid = gridMoveStepEvent(clip.stepGrid as PatternGrid, eventId, newStep);
  const notes = generateMidiFromPattern(updatedGrid as PatternGrid, bpm, clip.barStart);

  return { ...clip, stepGrid: updatedGrid, notes, updatedAt: new Date().toISOString() };
}

/**
 * Add a new step event to a clip's pattern grid.
 * Returns an updated clip with both `stepGrid` and `notes` refreshed.
 */
export function addClipStepEvent(
  clip: MidiClip,
  step: number,
  pitch: number,
  velocity: number,
  durationSteps: number,
  bpm: number,
  label?: string
): MidiClip {
  const currentGrid: PatternGrid = clip.stepGrid
    ? (clip.stepGrid as PatternGrid)
    : { bars: clip.barLength, stepsPerBar: 16, events: [] };

  const updatedGrid = gridAddStepEvent(currentGrid, step, pitch, velocity, durationSteps, label);
  const notes = generateMidiFromPattern(updatedGrid, bpm, clip.barStart);

  return { ...clip, stepGrid: updatedGrid, notes, updatedAt: new Date().toISOString() };
}

/**
 * Remove a step event from a clip's pattern grid.
 * Returns an updated clip with both `stepGrid` and `notes` refreshed.
 */
export function removeClipStepEvent(
  clip: MidiClip,
  eventId: string,
  bpm: number
): MidiClip {
  if (!clip.stepGrid) {
    return clip;
  }

  const updatedGrid = gridRemoveStepEvent(clip.stepGrid as PatternGrid, eventId);
  const notes = generateMidiFromPattern(updatedGrid as PatternGrid, bpm, clip.barStart);

  return { ...clip, stepGrid: updatedGrid, notes, updatedAt: new Date().toISOString() };
}

/**
 * Regenerate a clip's MIDI notes from its step grid.
 * Call this after any bulk edit to the stepGrid.
 */
export function regenerateMidiFromStepGrid(
  clip: MidiClip,
  bpm: number
): MidiClip {
  if (!clip.stepGrid) {
    return clip;
  }

  const notes = generateMidiFromPattern(clip.stepGrid as PatternGrid, bpm, clip.barStart);
  return { ...clip, notes, updatedAt: new Date().toISOString() };
}

/**
 * Back-fill a step grid for a legacy clip that only has MIDI notes.
 * Safe to call on clips that already have a stepGrid (returns unchanged).
 */
export function ensureClipStepGrid(
  clip: MidiClip,
  bpm: number
): MidiClip {
  if (clip.stepGrid) {
    return clip;
  }

  const stepGrid = patternFromMidiNotes(clip.notes, clip.barStart, clip.barLength, bpm);
  return { ...clip, stepGrid };
}
