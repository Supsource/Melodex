import { beforeEach, describe, expect, it } from "vitest";

import { getClipStartBar } from "../../../src/common/project";
import { getTrackClips } from "../../../src/common/tracks";
import type { MusicProject } from "../../../src/common/types";
import { moveClipsToAdjacentTrack } from "../daw/arrangement/edit-clips";
import {
  copySelection,
  cutSelection,
  deleteSelection,
  duplicateSelection,
  notesAreFocused,
  pasteSelection,
  selectAll,
  moveSelection,
  type EditWorkspace,
} from "../daw/edit-commands";
import { editHotkeyFromEvent } from "../daw/edit-keymap";
import { sourceClipNotes } from "../daw/piano-roll/edit-notes";
import { useProjectStore } from "../store/project-store";
import { minimalMusicProject } from "./fixtures";

function workspace(overrides: Partial<EditWorkspace> = {}): EditWorkspace {
  const project = overrides.project ?? minimalMusicProject();
  return {
    project,
    selectedTrackId: "track-drums",
    selectedClipId: "clip-1",
    selectedClipIds: ["clip-1"],
    selectedNoteIds: [],
    gridSize: "1/4",
    editorFocus: "arrangement",
    clipClipboard: [],
    noteClipboard: [],
    pianoRollOpen: true,
    ...overrides,
  };
}

function twoTrackProject(): MusicProject {
  const base = minimalMusicProject();
  const drums = base.tracks[0]!;
  const source = getTrackClips(drums)[0]!;
  const bassClip = {
    ...source,
    id: "clip-bass",
    trackId: "track-bass",
    notes: [{ id: "nb1", pitch: 40, startTick: 0, durationTicks: 480, velocity: 80, channel: 0 }],
  };
  return {
    ...base,
    tracks: [
      drums,
      {
        ...drums,
        id: "track-bass",
        name: "Bass",
        type: "bass",
        role: "bass",
        gmProgram: 33,
        color: "#81C784",
        clips: [bassClip],
        midiData: { clips: [bassClip] },
      },
    ],
  };
}

describe("playground edit keymap", () => {
  it("maps undo, redo, clipboard, and select shortcuts", () => {
    expect(editHotkeyFromEvent({ key: "z", metaKey: true, ctrlKey: false, shiftKey: false })).toEqual({
      action: "undo",
    });
    expect(editHotkeyFromEvent({ key: "Z", metaKey: false, ctrlKey: true, shiftKey: true })).toEqual({
      action: "redo",
    });
    expect(editHotkeyFromEvent({ key: "y", metaKey: false, ctrlKey: true, shiftKey: false })).toEqual({
      action: "redo",
    });
    expect(editHotkeyFromEvent({ key: "x", metaKey: true, ctrlKey: false, shiftKey: false })?.action).toBe("cut");
    expect(editHotkeyFromEvent({ key: "c", metaKey: true, ctrlKey: false, shiftKey: false })?.action).toBe("copy");
    expect(editHotkeyFromEvent({ key: "v", metaKey: true, ctrlKey: false, shiftKey: false })?.action).toBe("paste");
    expect(editHotkeyFromEvent({ key: "d", metaKey: true, ctrlKey: false, shiftKey: false })?.action).toBe("duplicate");
    expect(editHotkeyFromEvent({ key: "d", metaKey: false, ctrlKey: false, shiftKey: false })).toBeNull();
    expect(editHotkeyFromEvent({ key: "a", metaKey: true, ctrlKey: false, shiftKey: false })?.action).toBe("selectAll");
    expect(editHotkeyFromEvent({ key: "Delete", metaKey: false, ctrlKey: false, shiftKey: false })?.action).toBe(
      "delete"
    );
    expect(editHotkeyFromEvent({ key: "Escape", metaKey: false, ctrlKey: false, shiftKey: false })?.action).toBe(
      "deselect"
    );
  });

  it("maps arrows to move, with shift as a fine nudge", () => {
    expect(editHotkeyFromEvent({ key: "ArrowLeft", metaKey: false, ctrlKey: false, shiftKey: false })).toEqual({
      action: "move",
      axis: "left",
      fine: false,
    });
    expect(editHotkeyFromEvent({ key: "ArrowUp", metaKey: false, ctrlKey: false, shiftKey: true })).toEqual({
      action: "move",
      axis: "up",
      fine: true,
    });
    expect(editHotkeyFromEvent({ key: "ArrowRight", metaKey: true, ctrlKey: false, shiftKey: false })).toBeNull();
  });
});

describe("playground edit commands", () => {
  it("copies, pastes, and deletes clips without mutating the original", () => {
    const project = minimalMusicProject();
    const before = JSON.stringify(project);
    const copied = copySelection(workspace({ project }));
    expect(copied.clipClipboard).toHaveLength(1);
    expect(JSON.stringify(project)).toBe(before);

    const pasted = pasteSelection({ ...workspace({ project }), ...copied }, 9);
    expect(getTrackClips(pasted.project!.tracks[0]!)).toHaveLength(2);
    expect(pasted.selectedClipIds).toHaveLength(1);
    expect(pasted.selectedClipIds?.[0]).not.toBe("clip-1");
    expect(JSON.stringify(project)).toBe(before);

    const deleted = deleteSelection(workspace({ project }));
    expect(getTrackClips(deleted.project!.tracks[0]!)).toHaveLength(0);
    expect(deleted.selectedClipId).toBeNull();
  });

  it("cuts a clip onto the clipboard", () => {
    const project = minimalMusicProject();
    const cut = cutSelection(workspace({ project }));
    expect(cut.clipClipboard).toHaveLength(1);
    expect(getTrackClips(cut.project!.tracks[0]!)).toHaveLength(0);
  });

  it("duplicates the selected clip", () => {
    const project = minimalMusicProject();
    const duplicated = duplicateSelection(workspace({ project }));
    expect(getTrackClips(duplicated.project!.tracks[0]!)).toHaveLength(2);
    expect(duplicated.selectedClipIds).toHaveLength(1);
    expect(duplicated.selectedClipIds?.[0]).not.toBe("clip-1");
  });

  it("selects all clips on the arrangement", () => {
    const project = twoTrackProject();
    const next = selectAll(workspace({ project, selectedClipIds: ["clip-1"] }));
    expect(next.selectedClipIds).toEqual(["clip-1", "clip-bass"]);
  });

  it("moves a clip later on the grid", () => {
    const project = minimalMusicProject();
    const next = moveSelection(workspace({ project }), "right");
    expect(getClipStartBar(getTrackClips(next.project!.tracks[0]!)[0]!)).toBe(1.25);
  });

  it("moves a clip to the adjacent track", () => {
    const project = twoTrackProject();
    expect(moveClipsToAdjacentTrack(project, ["clip-1"], 1)).not.toBe(project);
    const next = moveSelection(workspace({ project }), "down");
    expect(getTrackClips(next.project!.tracks[0]!).map((clip) => clip.id)).toEqual([]);
    expect(getTrackClips(next.project!.tracks[1]!).map((clip) => clip.id).sort()).toEqual(["clip-1", "clip-bass"]);
    expect(next.selectedTrackId).toBe("track-bass");
  });

  it("copies and deletes notes when the piano roll is focused", () => {
    const project = minimalMusicProject();
    const notes = workspace({
      project,
      editorFocus: "piano-roll",
      selectedNoteIds: ["n1"],
    });
    expect(notesAreFocused(notes)).toBe(true);
    const copied = copySelection(notes);
    expect(copied.noteClipboard).toHaveLength(1);
    expect(copied.noteClipboard?.[0]?.pitch).toBe(36);

    const deleted = deleteSelection(notes);
    expect(sourceClipNotes(deleted.project!, getTrackClips(deleted.project!.tracks[0]!)[0]!)).toHaveLength(0);

    const pasted = pasteSelection({ ...notes, project: deleted.project!, selectedNoteIds: [], ...copied });
    expect(sourceClipNotes(pasted.project!, getTrackClips(pasted.project!.tracks[0]!)[0]!)).toHaveLength(1);
    expect(pasted.selectedNoteIds).toHaveLength(1);
  });

  it("nudges piano-roll notes with arrows", () => {
    const project = minimalMusicProject();
    const notes = workspace({
      project,
      editorFocus: "piano-roll",
      selectedNoteIds: ["n1"],
    });
    const pitched = moveSelection(notes, "up");
    expect(sourceClipNotes(pitched.project!, getTrackClips(pitched.project!.tracks[0]!)[0]!)[0]?.pitch).toBe(37);
    const shifted = moveSelection({ ...notes, project: pitched.project! }, "right");
    expect(sourceClipNotes(shifted.project!, getTrackClips(shifted.project!.tracks[0]!)[0]!)[0]?.startTick).toBe(480);
  });
});

describe("playground edit history", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
  });

  it("does not record the first loaded project as undo", () => {
    useProjectStore.getState().setProject(minimalMusicProject());
    expect(useProjectStore.getState().past).toHaveLength(0);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project?.id).toBe("proj-test");
  });

  it("undoes and redoes a clip delete", () => {
    useProjectStore.getState().setProject(minimalMusicProject());
    useProjectStore.getState().deleteSelection();
    expect(getTrackClips(useProjectStore.getState().project!.tracks[0]!)).toHaveLength(0);
    useProjectStore.getState().undo();
    expect(getTrackClips(useProjectStore.getState().project!.tracks[0]!)[0]?.id).toBe("clip-1");
    useProjectStore.getState().redo();
    expect(getTrackClips(useProjectStore.getState().project!.tracks[0]!)).toHaveLength(0);
  });

  it("does not push history when copying", () => {
    useProjectStore.getState().setProject(minimalMusicProject());
    useProjectStore.getState().copySelection();
    expect(useProjectStore.getState().past).toHaveLength(0);
    expect(useProjectStore.getState().clipClipboard).toHaveLength(1);
  });

  it("clears history on hydrate", () => {
    useProjectStore.getState().setProject(minimalMusicProject({ id: "local" }));
    useProjectStore.getState().deleteSelection();
    expect(useProjectStore.getState().past.length).toBeGreaterThan(0);
    useProjectStore.getState().hydrateWorkspace({
      project: minimalMusicProject({ id: "restored" }),
      selectedTrackId: "track-drums",
      selectedClipId: "clip-1",
      zoom: 1.5,
    });
    expect(useProjectStore.getState().past).toHaveLength(0);
    expect(useProjectStore.getState().future).toHaveLength(0);
    expect(useProjectStore.getState().project?.id).toBe("restored");
  });

  it("records an AI replacement so undo can restore the previous song", () => {
    useProjectStore.getState().setProject(minimalMusicProject({ id: "first" }));
    useProjectStore.getState().setProject(minimalMusicProject({ id: "from-ai" }));
    expect(useProjectStore.getState().project?.id).toBe("from-ai");
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project?.id).toBe("first");
  });
});
