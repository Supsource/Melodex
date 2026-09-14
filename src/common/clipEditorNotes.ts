import { healMidiNoteTimingForClip } from './clips';
import { isMidiNoteAudibleInClip } from './midiSchedule';
import { filterValidNotes } from './midiViewLayout';
import { resolveClipNotes } from './patterns';
import type { Clip, MidiNoteEvent, MusicProject } from './types';

function normalizeEditorNote(note: MidiNoteEvent, defaultChannel: number): MidiNoteEvent {
  const pitch =
    typeof note.pitch === 'number' && Number.isFinite(note.pitch)
      ? note.pitch
      : typeof note.midi === 'number' && Number.isFinite(note.midi)
        ? note.midi
        : Number.NaN;
  const channel =
    typeof note.channel === 'number' && Number.isFinite(note.channel) ? note.channel : defaultChannel;
  const startTick =
    typeof note.startTick === 'number' && Number.isFinite(note.startTick) ? note.startTick : 0;
  const durationTicks =
    typeof note.durationTicks === 'number' && Number.isFinite(note.durationTicks)
      ? note.durationTicks
      : 1;
  return { ...note, pitch, channel, startTick, durationTicks };
}

/**
 * Notes the piano roll / drum editor / header / clip preview all share:
 * pattern-resolved, pitch/channel healed, clip-relative ticks, onset inside the clip window.
 */
export function resolveEditableClipNotes(
  clip: Clip,
  project: Pick<MusicProject, 'patterns'> | null | undefined,
  beatsPerBar = 4,
  defaultChannel = 0
): MidiNoteEvent[] {
  const bpb = Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4;
  return filterValidNotes(
    resolveClipNotes(clip, project).map((note) =>
      healMidiNoteTimingForClip(normalizeEditorNote(note, defaultChannel), clip, bpb)
    )
  ).filter((note) => isMidiNoteAudibleInClip(clip, note, bpb));
}
