import { getClipLength, getClipStartBar } from "../../../src/common/project";
import { getTrackClips } from "../../../src/common/tracks";
import type { Clip, MidiNoteEvent, MusicProject } from "../../../src/common/types";

import {
  allClipIds,
  cloneClip,
  coverAllClips,
  deleteSelectedClips,
  duplicateSelectedClips,
  findClipLocation,
  moveClipOnTrack,
  moveClipsOnTracks,
  moveClipsToAdjacentTrack,
  pasteClipsAtBar,
  selectionAfterDelete,
} from "@/daw/arrangement/edit-clips";
import { gridStepBars, projectBeatsPerBar, snapClipStartBar, type GridSize } from "@/daw/math/timeline-math";
import { gridTicksFor } from "@/daw/piano-roll/edit-math";
import {
  deleteNotesInClip,
  locateClip,
  moveNotesInClip,
  nudgeNotesInClip,
  pasteNotesToClip,
  sourceClipNotes,
} from "@/daw/piano-roll/edit-notes";

export type EditorFocus = "arrangement" | "piano-roll";

export type ClipClipboardItem = {
  trackId: string;
  clip: Clip;
};

export type EditWorkspace = {
  project: MusicProject | null;
  selectedTrackId: string | null;
  selectedClipId: string | null;
  selectedClipIds: string[];
  selectedNoteIds: string[];
  gridSize: GridSize;
  editorFocus: EditorFocus;
  clipClipboard: ClipClipboardItem[];
  noteClipboard: MidiNoteEvent[];
  pianoRollOpen?: boolean;
};

export type EditPatch = Partial<
  Pick<
    EditWorkspace,
    | "project"
    | "selectedTrackId"
    | "selectedClipId"
    | "selectedClipIds"
    | "selectedNoteIds"
    | "clipClipboard"
    | "noteClipboard"
  >
>;

function resolvedClipIds(state: EditWorkspace): string[] {
  if (state.selectedClipIds.length > 0) return state.selectedClipIds;
  return state.selectedClipId ? [state.selectedClipId] : [];
}

function pianoClip(state: EditWorkspace) {
  if (!state.project) return undefined;
  return locateClip(state.project, state.selectedClipId, state.selectedTrackId);
}

function cloneNotes(notes: MidiNoteEvent[]): MidiNoteEvent[] {
  return notes.map((note) => ({ ...note }));
}

export function notesAreFocused(state: EditWorkspace): boolean {
  if (state.pianoRollOpen === false) return false;
  return state.editorFocus === "piano-roll" && Boolean(pianoClip(state)?.clip);
}

export function canUndo(pastCount: number): boolean {
  return pastCount > 0;
}

export function canRedo(futureCount: number): boolean {
  return futureCount > 0;
}

export function canCopy(state: EditWorkspace): boolean {
  if (!state.project) return false;
  if (notesAreFocused(state)) return state.selectedNoteIds.length > 0;
  return resolvedClipIds(state).length > 0;
}

export function canPaste(state: EditWorkspace): boolean {
  if (!state.project) return false;
  if (notesAreFocused(state)) return state.noteClipboard.length > 0;
  return state.clipClipboard.length > 0;
}

export function canDelete(state: EditWorkspace): boolean {
  return canCopy(state);
}

export function canMove(state: EditWorkspace): boolean {
  return canCopy(state);
}

export function copySelection(state: EditWorkspace): EditPatch {
  if (!state.project) return {};
  if (notesAreFocused(state)) {
    const located = pianoClip(state);
    if (!located || state.selectedNoteIds.length === 0) return {};
    const selected = new Set(state.selectedNoteIds);
    return {
      noteClipboard: cloneNotes(sourceClipNotes(state.project, located.clip).filter((note) => selected.has(note.id))),
    };
  }
  const items: ClipClipboardItem[] = [];
  for (const clipId of resolvedClipIds(state)) {
    const location = findClipLocation(state.project, clipId);
    if (location) {
      items.push({ trackId: location.trackId, clip: cloneClip(location.clip) });
    }
  }
  return items.length > 0 ? { clipClipboard: items } : {};
}

export function deleteSelection(state: EditWorkspace): EditPatch {
  if (!state.project) return {};
  if (notesAreFocused(state)) {
    const located = pianoClip(state);
    if (!located || state.selectedNoteIds.length === 0) return {};
    return {
      project: deleteNotesInClip(state.project, located.track.id, located.clip.id, state.selectedNoteIds),
      selectedNoteIds: [],
    };
  }
  const clipIds = resolvedClipIds(state);
  if (clipIds.length === 0) return {};
  const deleted = new Set(clipIds);
  const next = deleteSelectedClips(state.project, clipIds);
  const follow = selectionAfterDelete(next, deleted, state.selectedTrackId);
  return {
    project: next,
    selectedClipId: follow.clipId,
    selectedClipIds: follow.clipId ? [follow.clipId] : [],
    selectedTrackId: follow.trackId,
    selectedNoteIds: [],
  };
}

export function cutSelection(state: EditWorkspace): EditPatch {
  const copied = copySelection(state);
  if (!copied.clipClipboard && !copied.noteClipboard) return {};
  return { ...copied, ...deleteSelection({ ...state, ...copied }) };
}

export function duplicateSelection(state: EditWorkspace): EditPatch {
  if (!state.project) return {};
  if (notesAreFocused(state)) {
    const located = pianoClip(state);
    if (!located || state.selectedNoteIds.length === 0) return {};
    const selected = new Set(state.selectedNoteIds);
    const notes = sourceClipNotes(state.project, located.clip).filter((note) => selected.has(note.id));
    const pasted = pasteNotesToClip(
      state.project,
      located.track.id,
      located.clip.id,
      notes,
      gridTicksFor(state.gridSize, projectBeatsPerBar(state.project)),
      projectBeatsPerBar(state.project)
    );
    return { project: pasted.project, selectedNoteIds: pasted.noteIds };
  }
  const specs = resolvedClipIds(state)
    .map((clipId) => findClipLocation(state.project!, clipId))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .map((item) => ({ trackId: item.trackId, clipId: item.clip.id }));
  if (specs.length === 0) return {};
  const before = new Set(allClipIds(state.project));
  const next = duplicateSelectedClips(state.project, specs, state.gridSize);
  const created = next.tracks
    .flatMap((track) => getTrackClips(track).map((clip) => ({ trackId: track.id, clip })))
    .filter((item) => !before.has(item.clip.id))
    .sort(
      (left, right) =>
        getClipStartBar(left.clip) - getClipStartBar(right.clip) || getClipLength(right.clip) - getClipLength(left.clip)
    );
  const first = created[0];
  return {
    project: next,
    selectedClipId: first?.clip.id ?? state.selectedClipId,
    selectedClipIds: created.map((item) => item.clip.id),
    selectedTrackId: first?.trackId ?? state.selectedTrackId,
    selectedNoteIds: [],
  };
}

export function pasteSelection(state: EditWorkspace, pasteBarStart = 1): EditPatch {
  if (!state.project) return {};
  if (notesAreFocused(state)) {
    const located = pianoClip(state);
    if (!located || state.noteClipboard.length === 0) return {};
    const pasted = pasteNotesToClip(
      state.project,
      located.track.id,
      located.clip.id,
      state.noteClipboard,
      gridTicksFor(state.gridSize, projectBeatsPerBar(state.project)),
      projectBeatsPerBar(state.project)
    );
    return { project: pasted.project, selectedNoteIds: pasted.noteIds };
  }
  if (state.clipClipboard.length === 0) return {};
  const fallbackTrackId = state.selectedTrackId ?? state.clipClipboard[0]?.trackId ?? state.project.tracks[0]?.id;
  if (!fallbackTrackId) return {};
  const before = new Set(allClipIds(state.project));
  const next = pasteClipsAtBar(state.project, state.clipClipboard, pasteBarStart, fallbackTrackId, state.gridSize);
  const created = next.tracks
    .flatMap((track) => getTrackClips(track).map((clip) => ({ trackId: track.id, clip })))
    .filter((item) => !before.has(item.clip.id));
  const first = created[0];
  return {
    project: next,
    selectedClipId: first?.clip.id ?? state.selectedClipId,
    selectedClipIds: created.map((item) => item.clip.id),
    selectedTrackId: first?.trackId ?? state.selectedTrackId,
    selectedNoteIds: [],
  };
}

export function selectAll(state: EditWorkspace): EditPatch {
  if (!state.project) return {};
  if (notesAreFocused(state)) {
    const located = pianoClip(state);
    if (!located) return {};
    return { selectedNoteIds: sourceClipNotes(state.project, located.clip).map((note) => note.id) };
  }
  const clipIds = allClipIds(state.project);
  const first = clipIds[0]
    ? findClipLocation(state.project, clipIds[0])
    : null;
  return {
    selectedClipIds: clipIds,
    selectedClipId: clipIds[clipIds.length - 1] ?? null,
    selectedTrackId: first?.trackId ?? state.selectedTrackId,
    selectedNoteIds: [],
  };
}

export function clearSelection(state: EditWorkspace): EditPatch {
  if (notesAreFocused(state) && state.selectedNoteIds.length > 0) {
    return { selectedNoteIds: [] };
  }
  return {
    selectedClipId: null,
    selectedClipIds: [],
    selectedNoteIds: [],
  };
}

export function moveSelection(
  state: EditWorkspace,
  axis: "left" | "right" | "up" | "down",
  fine = false
): EditPatch {
  if (!state.project) return {};
  const beatsPerBar = projectBeatsPerBar(state.project);
  if (notesAreFocused(state)) {
    const located = pianoClip(state);
    if (!located || state.selectedNoteIds.length === 0) return {};
    if (axis === "up" || axis === "down") {
      const delta = axis === "up" ? 1 : -1;
      return {
        project: nudgeNotesInClip(
          state.project,
          located.track.id,
          located.clip.id,
          state.selectedNoteIds,
          0,
          delta,
          beatsPerBar
        ),
      };
    }
    const step = fine ? 1 : gridTicksFor(state.gridSize, beatsPerBar);
    const delta = axis === "left" ? -step : step;
    if (fine) {
      return {
        project: nudgeNotesInClip(
          state.project,
          located.track.id,
          located.clip.id,
          state.selectedNoteIds,
          delta,
          0,
          beatsPerBar
        ),
      };
    }
    return {
      project: moveNotesInClip(
        state.project,
        located.track.id,
        located.clip.id,
        state.selectedNoteIds,
        delta,
        0,
        state.gridSize,
        beatsPerBar
      ),
    };
  }
  const clipIds = resolvedClipIds(state);
  if (clipIds.length === 0) return {};
  if (axis === "up" || axis === "down") {
    const next = moveClipsToAdjacentTrack(state.project, clipIds, axis === "up" ? -1 : 1);
    if (next === state.project) return {};
    const first = findClipLocation(next, clipIds[0]!);
    return {
      project: coverAllClips(next),
      selectedTrackId: first?.trackId ?? state.selectedTrackId,
    };
  }
  const step = gridStepBars(state.gridSize) ?? 0.25;
  const delta = axis === "left" ? -step : step;
  const moves = clipIds
    .map((clipId) => findClipLocation(state.project!, clipId))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .map((item) => ({
      trackId: item.trackId,
      clipId: item.clip.id,
      nextStartBar: snapClipStartBar(getClipStartBar(item.clip) + delta, state.gridSize),
    }));
  if (moves.length === 0) return {};
  if (moves.length === 1) {
    const move = moves[0]!;
    return {
      project: moveClipOnTrack(state.project, move.trackId, move.clipId, move.nextStartBar, state.gridSize),
    };
  }
  return { project: moveClipsOnTracks(state.project, moves, state.gridSize) };
}
