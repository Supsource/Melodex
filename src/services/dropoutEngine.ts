import type { ArrangementSection, MidiNoteEvent } from '../common/types';
import { deterministicRange } from '../musicEngine/grooveHumanizer';

const BEAT_WINDOW = 2;

function getNotesPerBeatWindow(notes: MidiNoteEvent[]): Map<number, MidiNoteEvent[]> {
  const windowMap = new Map<number, MidiNoteEvent[]>();
  for (const note of notes) {
    const beatWindow = Math.floor(note.time / BEAT_WINDOW);
    const existing = windowMap.get(beatWindow) ?? [];
    existing.push(note);
    windowMap.set(beatWindow, existing);
  }
  return windowMap;
}

export function applyDropouts(
  notes: MidiNoteEvent[],
  section: ArrangementSection,
  seed: string
): MidiNoteEvent[] {
  if (notes.length === 0) return notes;

  const density = deterministicRange(`${seed}:${section}:density`, 0, 1);

  if (section === 'intro') {
    const beatWindowMap = getNotesPerBeatWindow(notes);
    return notes.filter((note) => {
      const beatWindow = Math.floor(note.time / BEAT_WINDOW);
      const windowNotes = beatWindowMap.get(beatWindow) ?? [];
      const r = deterministicRange(`${seed}:${note.time}:${note.midi}`, 0, 1);
      if (windowNotes.length <= 2) {
        return true;
      }
      return r > 0.45;
    });
  }

  return notes.filter((note) => {
    const r = deterministicRange(`${seed}:${note.time}:${note.midi}`, 0, 1);
    if (section === 'verse' && density > 0.5) {
      return r > 0.2;
    }
    if (section === 'chorus') {
      return r > 0.1;
    }
    return true;
  });
}
