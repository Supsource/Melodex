import { resolveClipNotes } from "../../../../src/common/patterns";
import { getClipLength } from "../../../../src/common/project";
import { getTrackClips } from "../../../../src/common/tracks";
import type { Clip, MidiNoteEvent, MusicProject, Track } from "../../../../src/common/types";
import { barsToTick } from "../../../../src/common/midiViewLayout";
import { updateClipNotesInProject } from "../../../../src/services/projectMutation";

import type { GridSize } from "@/daw/math/timeline-math";

import {
  clampDurationTicks,
  clampMidiPitch,
  clampStartTick,
  DEFAULT_NOTE_VELOCITY,
  gridTicksFor,
  newNoteId,
  snapDurationTicks,
  snapStartTick,
} from "./edit-math";

export function findClip(project: MusicProject, trackId: string, clipId: string): Clip | undefined {
  const track = project.tracks.find((item) => item.id === trackId);
  if (!track) return undefined;
  return getTrackClips(track).find((clip) => clip.id === clipId);
}

export function locateClip(
  project: MusicProject,
  clipId: string | null | undefined,
  preferredTrackId?: string | null
): { track: Track; clip: Clip } | undefined {
  if (!clipId) return undefined;
  const preferred = preferredTrackId
    ? project.tracks.find((item) => item.id === preferredTrackId)
    : undefined;
  if (preferred) {
    const clip = getTrackClips(preferred).find((item) => item.id === clipId);
    if (clip) return { track: preferred, clip };
  }
  for (const item of project.tracks) {
    const clip = getTrackClips(item).find((candidate) => candidate.id === clipId);
    if (clip) return { track: item, clip };
  }
  return undefined;
}

export function isEditableMidiClip(clip: Clip | undefined): clip is Clip {
  return Boolean(clip) && clip?.kind !== "audio";
}

export function firstEditableMidiClip(project: MusicProject, trackId: string): Clip | undefined {
  const track = project.tracks.find((item) => item.id === trackId);
  if (!track) return undefined;
  return getTrackClips(track).find((clip) => isEditableMidiClip(clip));
}

export function clipLengthTicks(clip: Clip, beatsPerBar: number): number {
  return Math.max(1, barsToTick(getClipLength(clip), beatsPerBar));
}

export function sourceClipNotes(project: MusicProject, clip: Clip): MidiNoteEvent[] {
  return resolveClipNotes(clip, project);
}

export function buildNote(input: {
  pitch: number;
  startTick: number;
  durationTicks: number;
  velocity?: number;
  channel?: number;
  id?: string;
}): MidiNoteEvent {
  return {
    id: input.id ?? newNoteId(),
    pitch: clampMidiPitch(input.pitch),
    startTick: Math.max(0, input.startTick),
    durationTicks: Math.max(1, input.durationTicks),
    velocity: Math.max(1, Math.min(127, input.velocity ?? DEFAULT_NOTE_VELOCITY)),
    channel: input.channel ?? 0,
  };
}

export function addNoteToClip(
  project: MusicProject,
  trackId: string,
  clipId: string,
  note: MidiNoteEvent
): MusicProject {
  const clip = findClip(project, trackId, clipId);
  if (!isEditableMidiClip(clip)) return project;
  return updateClipNotesInProject(project, trackId, clipId, [...sourceClipNotes(project, clip), note]);
}

export function moveNotesInClip(
  project: MusicProject,
  trackId: string,
  clipId: string,
  noteIds: string[],
  deltaTicks: number,
  deltaPitch: number,
  gridSize: GridSize,
  beatsPerBar: number
): MusicProject {
  const clip = findClip(project, trackId, clipId);
  if (!isEditableMidiClip(clip)) return project;
  const selected = new Set(noteIds);
  const lengthTicks = clipLengthTicks(clip, beatsPerBar);
  const next = sourceClipNotes(project, clip).map((note) => {
    if (!selected.has(note.id)) return note;
    const durationTicks = Math.max(1, note.durationTicks);
    const startTick = clampStartTick(
      snapStartTick(note.startTick + deltaTicks, gridSize, beatsPerBar),
      durationTicks,
      lengthTicks
    );
    return {
      ...note,
      startTick,
      pitch: clampMidiPitch(note.pitch + deltaPitch),
    };
  });
  return updateClipNotesInProject(project, trackId, clipId, next);
}

export function previewMovedNotes(
  notes: MidiNoteEvent[],
  noteIds: string[],
  deltaTicks: number,
  deltaPitch: number,
  gridSize: GridSize,
  beatsPerBar: number,
  lengthTicks: number
): MidiNoteEvent[] {
  const selected = new Set(noteIds);
  return notes.map((note) => {
    if (!selected.has(note.id)) return note;
    const durationTicks = Math.max(1, note.durationTicks);
    return {
      ...note,
      startTick: clampStartTick(
        snapStartTick(note.startTick + deltaTicks, gridSize, beatsPerBar),
        durationTicks,
        lengthTicks
      ),
      pitch: clampMidiPitch(note.pitch + deltaPitch),
    };
  });
}

export function resizeNoteInClip(
  project: MusicProject,
  trackId: string,
  clipId: string,
  noteId: string,
  nextDurationTicks: number,
  gridSize: GridSize,
  beatsPerBar: number
): MusicProject {
  const clip = findClip(project, trackId, clipId);
  if (!isEditableMidiClip(clip)) return project;
  const lengthTicks = clipLengthTicks(clip, beatsPerBar);
  const minTicks = gridTicksFor(gridSize, beatsPerBar);
  const next = sourceClipNotes(project, clip).map((note) => {
    if (note.id !== noteId) return note;
    const durationTicks = clampDurationTicks(
      snapDurationTicks(nextDurationTicks, gridSize, beatsPerBar),
      note.startTick,
      lengthTicks,
      minTicks
    );
    return { ...note, durationTicks };
  });
  return updateClipNotesInProject(project, trackId, clipId, next);
}

export function previewResizedNotes(
  notes: MidiNoteEvent[],
  noteId: string,
  nextDurationTicks: number,
  gridSize: GridSize,
  beatsPerBar: number,
  lengthTicks: number
): MidiNoteEvent[] {
  const minTicks = gridTicksFor(gridSize, beatsPerBar);
  return notes.map((note) => {
    if (note.id !== noteId) return note;
    return {
      ...note,
      durationTicks: clampDurationTicks(
        snapDurationTicks(nextDurationTicks, gridSize, beatsPerBar),
        note.startTick,
        lengthTicks,
        minTicks
      ),
    };
  });
}

export function resizeNoteLeftInClip(
  project: MusicProject,
  trackId: string,
  clipId: string,
  noteId: string,
  nextStartTick: number,
  gridSize: GridSize,
  beatsPerBar: number
): MusicProject {
  const clip = findClip(project, trackId, clipId);
  if (!isEditableMidiClip(clip)) return project;
  const lengthTicks = clipLengthTicks(clip, beatsPerBar);
  const minTicks = gridTicksFor(gridSize, beatsPerBar);
  const next = sourceClipNotes(project, clip).map((note) => {
    if (note.id !== noteId) return note;
    return resizeNoteFromLeft(note, nextStartTick, gridSize, beatsPerBar, lengthTicks, minTicks);
  });
  return updateClipNotesInProject(project, trackId, clipId, next);
}

export function previewResizedLeftNotes(
  notes: MidiNoteEvent[],
  noteId: string,
  nextStartTick: number,
  gridSize: GridSize,
  beatsPerBar: number,
  lengthTicks: number
): MidiNoteEvent[] {
  const minTicks = gridTicksFor(gridSize, beatsPerBar);
  return notes.map((note) => {
    if (note.id !== noteId) return note;
    return resizeNoteFromLeft(note, nextStartTick, gridSize, beatsPerBar, lengthTicks, minTicks);
  });
}

function resizeNoteFromLeft(
  note: MidiNoteEvent,
  nextStartTick: number,
  gridSize: GridSize,
  beatsPerBar: number,
  lengthTicks: number,
  minTicks: number
): MidiNoteEvent {
  const endTick = note.startTick + Math.max(1, note.durationTicks);
  const startTick = Math.max(0, Math.min(snapStartTick(nextStartTick, gridSize, beatsPerBar), endTick - minTicks));
  const durationTicks = clampDurationTicks(endTick - startTick, startTick, lengthTicks, minTicks);
  return { ...note, startTick, durationTicks };
}

export function setNotesVelocityInClip(
  project: MusicProject,
  trackId: string,
  clipId: string,
  noteIds: string[],
  velocity: number
): MusicProject {
  const clip = findClip(project, trackId, clipId);
  if (!isEditableMidiClip(clip)) return project;
  const selected = new Set(noteIds);
  const nextVelocity = Math.max(1, Math.min(127, Math.round(velocity)));
  const next = sourceClipNotes(project, clip).map((note) =>
    selected.has(note.id) ? { ...note, velocity: nextVelocity } : note
  );
  return updateClipNotesInProject(project, trackId, clipId, next);
}

export function previewVelocityNotes(notes: MidiNoteEvent[], noteIds: string[], velocity: number): MidiNoteEvent[] {
  const selected = new Set(noteIds);
  const nextVelocity = Math.max(1, Math.min(127, Math.round(velocity)));
  return notes.map((note) => (selected.has(note.id) ? { ...note, velocity: nextVelocity } : note));
}

export function nudgeNotesInClip(
  project: MusicProject,
  trackId: string,
  clipId: string,
  noteIds: string[],
  deltaTicks: number,
  deltaPitch: number,
  beatsPerBar: number
): MusicProject {
  const clip = findClip(project, trackId, clipId);
  if (!isEditableMidiClip(clip)) return project;
  const selected = new Set(noteIds);
  const lengthTicks = clipLengthTicks(clip, beatsPerBar);
  const next = sourceClipNotes(project, clip).map((note) => {
    if (!selected.has(note.id)) return note;
    const durationTicks = Math.max(1, note.durationTicks);
    return {
      ...note,
      startTick: clampStartTick(note.startTick + deltaTicks, durationTicks, lengthTicks),
      pitch: clampMidiPitch(note.pitch + deltaPitch),
    };
  });
  return updateClipNotesInProject(project, trackId, clipId, next);
}

export function deleteNotesInClip(
  project: MusicProject,
  trackId: string,
  clipId: string,
  noteIds: string[]
): MusicProject {
  const clip = findClip(project, trackId, clipId);
  if (!isEditableMidiClip(clip)) return project;
  const remove = new Set(noteIds);
  const next = sourceClipNotes(project, clip).filter((note) => !remove.has(note.id));
  return updateClipNotesInProject(project, trackId, clipId, next);
}

export function createNoteInClip(
  project: MusicProject,
  trackId: string,
  clipId: string,
  input: {
    pitch: number;
    startTick: number;
    gridSize: GridSize;
    beatsPerBar: number;
    channel?: number;
    velocity?: number;
  }
): { project: MusicProject; note: MidiNoteEvent | null } {
  const clip = findClip(project, trackId, clipId);
  if (!isEditableMidiClip(clip)) {
    return { project, note: null };
  }
  const lengthTicks = clipLengthTicks(clip, input.beatsPerBar);
  const minTicks = gridTicksFor(input.gridSize, input.beatsPerBar);
  const durationTicks = clampDurationTicks(minTicks, 0, lengthTicks, minTicks);
  const startTick = clampStartTick(
    snapStartTick(input.startTick, input.gridSize, input.beatsPerBar),
    durationTicks,
    lengthTicks
  );
  const note = buildNote({
    pitch: input.pitch,
    startTick,
    durationTicks,
    velocity: input.velocity,
    channel: input.channel,
  });
  return { project: addNoteToClip(project, trackId, clipId, note), note };
}

export function pasteNotesToClip(
  project: MusicProject,
  trackId: string,
  clipId: string,
  notes: MidiNoteEvent[],
  offsetTicks: number,
  beatsPerBar: number
): { project: MusicProject; noteIds: string[] } {
  const clip = findClip(project, trackId, clipId);
  if (!isEditableMidiClip(clip) || notes.length === 0) {
    return { project, noteIds: [] };
  }
  const lengthTicks = clipLengthTicks(clip, beatsPerBar);
  const pasted = notes.map((note) => {
    const durationTicks = Math.max(1, note.durationTicks);
    return buildNote({
      pitch: note.pitch,
      startTick: clampStartTick(note.startTick + offsetTicks, durationTicks, lengthTicks),
      durationTicks,
      velocity: note.velocity,
      channel: note.channel,
    });
  });
  return {
    project: updateClipNotesInProject(project, trackId, clipId, [...sourceClipNotes(project, clip), ...pasted]),
    noteIds: pasted.map((note) => note.id),
  };
}
