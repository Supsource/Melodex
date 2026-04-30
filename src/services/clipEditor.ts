import { findSectionAtBar } from '../common/project';
import type {
  ArrangementSection,
  MidiClip,
  MidiNoteEvent,
  MusicProject,
  Track
} from '../common/types';
import { shiftClipNotes, syncClipFields, trimClipNotes } from '../common/clips';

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

function sectionForBar(project: MusicProject, barStart: number): { id: string; type: ArrangementSection } {
  const match = findSectionAtBar(project, barStart);
  return {
    id: match?.id ?? 'section-freeform',
    type: match?.type ?? 'verse'
  };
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
  const section = sectionForBar(project, barStart);

  return syncClipFields({
    id: crypto.randomUUID(),
    trackId: track.id,
    sectionId: section.id,
    startBar: barStart,
    length: barLength,
    section: section.type,
    pattern: patternForTrack(track),
    notes: buildClipNotes(project, track, barStart, barLength),
    updatedAt: new Date().toISOString()
  });
}

/**
 * A truly empty MIDI clip — no auto-seeded notes. This is the new default for
 * click-drag-to-draw on a lane and for the auto-seeded clip on a freshly added
 * MIDI track. Users can either draw notes themselves in the clip editor or hit
 * the "Generate" pill on the empty clip to ask the AI to fill it in.
 */
export function createBlankMidiClip(
  project: MusicProject,
  track: Track,
  barStart: number,
  barLength: number
): MidiClip {
  const section = sectionForBar(project, barStart);

  return syncClipFields({
    id: crypto.randomUUID(),
    trackId: track.id,
    sectionId: section.id,
    startBar: barStart,
    length: barLength,
    section: section.type,
    pattern: patternForTrack(track),
    notes: [],
    updatedAt: new Date().toISOString()
  });
}

export function resizeMidiClip(
  project: MusicProject,
  clip: MidiClip,
  barStart: number,
  barLength: number
): MidiClip {
  const section = sectionForBar(project, barStart);

  return syncClipFields({
    ...clip,
    sectionId: section.id,
    startBar: barStart,
    length: barLength,
    section: section.type,
    notes: trimClipNotes(clip.notes, barStart, barLength),
    updatedAt: new Date().toISOString()
  });
}

export function moveMidiClip(
  project: MusicProject,
  track: Track,
  clip: MidiClip,
  startBar: number
): MidiClip {
  const deltaBars = startBar - clip.startBar;
  const section = sectionForBar(project, startBar);

  return syncClipFields({
    ...clip,
    trackId: track.id,
    sectionId: section.id,
    startBar,
    length: clip.lengthBars,
    section: section.type,
    notes: shiftClipNotes(clip.notes, deltaBars),
    updatedAt: new Date().toISOString()
  });
}

export function splitMidiClip(
  project: MusicProject,
  clip: MidiClip,
  splitBar: number
): [MidiClip, MidiClip] | null {
  const leftLength = splitBar - clip.startBar;
  const rightLength = clip.startBar + clip.lengthBars - splitBar;

  if (leftLength <= 0 || rightLength <= 0) {
    return null;
  }

  const left = syncClipFields({
    ...clip,
    id: crypto.randomUUID(),
    sectionId: sectionForBar(project, clip.startBar).id,
    startBar: clip.startBar,
    length: leftLength,
    section: sectionForBar(project, clip.startBar).type,
    notes: trimClipNotes(clip.notes, clip.startBar, leftLength),
    updatedAt: new Date().toISOString()
  });
  const right = syncClipFields({
    ...clip,
    id: crypto.randomUUID(),
    sectionId: sectionForBar(project, splitBar).id,
    startBar: splitBar,
    length: rightLength,
    section: sectionForBar(project, splitBar).type,
    notes: trimClipNotes(clip.notes, splitBar, rightLength),
    updatedAt: new Date().toISOString()
  });

  return [left, right];
}
