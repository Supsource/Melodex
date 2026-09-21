import { describe, expect, it } from "vitest";

import { resolveEditableClipNotes } from "../../../src/common/clipEditorNotes";
import { getClipLength, getClipStartBar } from "../../../src/common/project";
import { getTrackClips } from "../../../src/common/tracks";
import type { MusicProject } from "../../../src/common/types";
import {
  clientXToBarPosition,
  pixelsPerBar,
  snapClipLengthBars,
  snapClipStartBar,
  xToBarPosition,
} from "../daw/math/timeline-math";
import {
  deleteSelectedClips,
  duplicateSelectedClips,
  findClip,
  moveClipOnTrack,
  moveClipsToAdjacentTrack,
  resizeClipRight,
} from "../daw/arrangement/edit-clips";
import { persistWorkspaceNow, loadWorkspace, memoryStorage } from "../lib/project-persist";
import { barsToSeconds, collectProjectNoteEvents } from "../playback/schedule";
import { useProjectStore } from "../store/project-store";
import { minimalMusicProject } from "./fixtures";

function snapshot(project: MusicProject): string {
  return JSON.stringify(project);
}

function clipOn(project: MusicProject, trackId = "track-drums", clipId = "clip-1") {
  return findClip(project, trackId, clipId)!;
}

function twoClipProject(): MusicProject {
  const base = minimalMusicProject();
  const first = getTrackClips(base.tracks[0]!)[0]!;
  const second = {
    ...first,
    id: "clip-2",
    startBar: 9,
    length: 2,
    lengthBars: 2,
    notes: [
      {
        id: "n2",
        pitch: 38,
        startTick: 0,
        durationTicks: 240,
        velocity: 80,
        channel: 9,
      },
    ],
  };
  const firstShort = {
    ...first,
    length: 2,
    lengthBars: 2,
    notes: [
      {
        ...first.notes[0]!,
        durationTicks: 8 * 4 * 480,
      },
    ],
  };
  return {
    ...base,
    durationBars: 16,
    arrangement: [{ id: "sec-1", type: "verse", startBar: 1, length: 16 }],
    tracks: [
      {
        ...base.tracks[0]!,
        clips: [firstShort, second],
        midiData: { clips: [firstShort, second] },
      },
    ],
  };
}

function patternLinkedProject(): MusicProject {
  const base = minimalMusicProject();
  const source = getTrackClips(base.tracks[0]!)[0]!;
  const clip = { ...source, notes: [], patternRef: "pat-1" };
  return {
    ...base,
    patterns: [
      {
        id: "pat-1",
        name: "Drums",
        trackType: "drums",
        lengthBars: 8,
        notes: source.notes.map((note) => ({ ...note })),
      },
    ],
    tracks: [
      {
        ...base.tracks[0]!,
        clips: [clip],
        midiData: { clips: [clip] },
      },
    ],
  };
}

describe("arrangement clip coordinate math", () => {
  it("converts content X to 1-based bars and accounts for scrollLeft", () => {
    expect(pixelsPerBar(1, 4)).toBe(160);
    expect(xToBarPosition(0, 1, 4)).toBe(1);
    expect(xToBarPosition(320, 1, 4)).toBe(3);
    const containerLeft = 220;
    const scrollLeft = 320;
    const contentLeft = containerLeft - scrollLeft;
    expect(clientXToBarPosition(containerLeft + 160, contentLeft, 1, 4)).toBe(4);
  });

  it("snaps clip start to the grid and never below bar 1", () => {
    expect(snapClipStartBar(1.1, "1/4")).toBe(1);
    expect(snapClipStartBar(1.2, "1/4")).toBe(1.25);
    expect(snapClipStartBar(-4, "1/8")).toBe(1);
    expect(snapClipLengthBars(0, "1/16")).toBe(0.0625);
  });
});

describe("arrangement clip mutations", () => {
  it("moves a clip forward without mutating the original project", () => {
    const project = minimalMusicProject();
    const before = snapshot(project);
    const next = moveClipOnTrack(project, "track-drums", "clip-1", 3, "1/4");
    expect(snapshot(project)).toBe(before);
    expect(getClipStartBar(clipOn(next))).toBe(3);
    expect(clipOn(next).id).toBe("clip-1");
    expect(clipOn(next).notes[0]?.startTick).toBe(0);
  });

  it("moves a clip backward", () => {
    const project = moveClipOnTrack(minimalMusicProject(), "track-drums", "clip-1", 5, "1/4");
    const next = moveClipOnTrack(project, "track-drums", "clip-1", 2, "1/4");
    expect(getClipStartBar(clipOn(next))).toBe(2);
  });

  it("snaps clip start to the current grid", () => {
    const next = moveClipOnTrack(minimalMusicProject(), "track-drums", "clip-1", 1.2, "1/4");
    expect(getClipStartBar(clipOn(next))).toBe(1.25);
  });

  it("never allows a negative clip start", () => {
    const next = moveClipOnTrack(minimalMusicProject(), "track-drums", "clip-1", -12, "1/16");
    expect(getClipStartBar(clipOn(next))).toBe(1);
  });

  it("resizes a clip from the right", () => {
    const next = resizeClipRight(minimalMusicProject(), "track-drums", "clip-1", 4, "1/4");
    expect(getClipLength(clipOn(next))).toBe(4);
    expect(getClipStartBar(clipOn(next))).toBe(1);
  });

  it("enforces a minimum clip duration of one grid unit", () => {
    const next = resizeClipRight(minimalMusicProject(), "track-drums", "clip-1", 0, "1/4");
    expect(getClipLength(clipOn(next))).toBe(0.25);
    expect(getClipLength(clipOn(next))).toBeGreaterThan(0);
  });

  it("deletes a clip without deleting the track", () => {
    const project = twoClipProject();
    const next = deleteSelectedClips(project, ["clip-1"]);
    expect(next.tracks).toHaveLength(1);
    expect(getTrackClips(next.tracks[0]!).map((clip) => clip.id)).toEqual(["clip-2"]);
  });

  it("moves a clip onto the next track", () => {
    const base = twoClipProject();
    const project: MusicProject = {
      ...base,
      tracks: [
        ...base.tracks,
        {
          ...base.tracks[0]!,
          id: "track-bass",
          name: "Bass",
          type: "bass",
          clips: [],
          midiData: { clips: [] },
        },
      ],
    };
    const next = moveClipsToAdjacentTrack(project, ["clip-1"], 1);
    expect(getTrackClips(next.tracks[0]!).map((clip) => clip.id)).toEqual(["clip-2"]);
    expect(getTrackClips(next.tracks[1]!).some((clip) => clip.id === "clip-1")).toBe(true);
  });

  it("duplicates a clip to the next snapped position", () => {
    const project = twoClipProject();
    const next = duplicateSelectedClips(project, [{ trackId: "track-drums", clipId: "clip-1" }], "1/4");
    const clips = getTrackClips(next.tracks[0]!);
    expect(clips).toHaveLength(3);
    const original = clips.find((clip) => clip.id === "clip-1")!;
    const copies = clips.filter((clip) => clip.id !== "clip-1" && clip.id !== "clip-2");
    expect(copies).toHaveLength(1);
    expect(getClipStartBar(copies[0]!)).toBe(getClipStartBar(original) + getClipLength(original));
    expect(copies[0]!.notes[0]?.pitch).toBe(original.notes[0]?.pitch);
    expect(copies[0]!.notes[0]?.id).not.toBe(original.notes[0]?.id);
  });

  it("keeps a pattern-linked clip valid after move", () => {
    const project = patternLinkedProject();
    const next = moveClipOnTrack(project, "track-drums", "clip-1", 5, "1/4");
    const clip = clipOn(next);
    expect(clip.patternRef).toBe("pat-1");
    expect(next.patterns).toHaveLength(1);
    expect(next.patterns?.[0]?.id).toBe("pat-1");
    expect(resolveEditableClipNotes(clip, next, 4)[0]?.pitch).toBe(36);
  });

  it("keeps a pattern-linked clip valid after resize", () => {
    const project = patternLinkedProject();
    const next = resizeClipRight(project, "track-drums", "clip-1", 2, "1/4");
    const clip = clipOn(next);
    expect(getClipLength(clip)).toBe(2);
    expect(clip.patternRef).toBe("pat-1");
    expect(next.patterns?.[0]?.notes[0]?.pitch).toBe(36);
    expect(resolveEditableClipNotes(clip, next, 4)[0]?.pitch).toBe(36);
  });

  it("omits a deleted clip from the playback schedule", () => {
    const project = twoClipProject();
    const before = collectProjectNoteEvents(project);
    expect(before.some((event) => event.pitch === 36)).toBe(true);
    const next = deleteSelectedClips(project, ["clip-1"]);
    const after = collectProjectNoteEvents(next);
    expect(after.some((event) => event.pitch === 36)).toBe(false);
    expect(after.some((event) => event.pitch === 38)).toBe(true);
  });

  it("schedules a moved clip at the new playback position", () => {
    const project = minimalMusicProject();
    const before = collectProjectNoteEvents(project);
    const next = moveClipOnTrack(project, "track-drums", "clip-1", 5, "1/4");
    const after = collectProjectNoteEvents(next);
    expect(after).toHaveLength(before.length);
    expect(after[0]?.time).toBeCloseTo(barsToSeconds(4, project.bpm), 5);
    expect(after[0]?.time).toBeGreaterThan(before[0]!.time);
  });

  it("schedules two regions after duplicating a clip", () => {
    const project = twoClipProject();
    const next = duplicateSelectedClips(project, [{ trackId: "track-drums", clipId: "clip-1" }], "1/4");
    const events = collectProjectNoteEvents(next).filter((event) => event.pitch === 36);
    expect(events.length).toBeGreaterThanOrEqual(2);
    expect(events[1]!.time).toBeGreaterThan(events[0]!.time);
  });

  it("survives persistence restore after an arrangement mutation", () => {
    const storage = memoryStorage();
    const edited = moveClipOnTrack(minimalMusicProject({ id: "arr-persist" }), "track-drums", "clip-1", 3, "1/4");
    useProjectStore.getState().reset();
    useProjectStore.getState().patchProject(edited);
    useProjectStore.getState().selectClip("clip-1", "track-drums");
    persistWorkspaceNow(useProjectStore.getState(), storage);
    useProjectStore.getState().reset();
    const snapshotRestored = loadWorkspace(storage);
    expect(snapshotRestored).toBeTruthy();
    useProjectStore.getState().hydrateWorkspace(snapshotRestored!);
    const restored = clipOn(useProjectStore.getState().project!);
    expect(getClipStartBar(restored)).toBe(3);
    expect(restored.id).toBe("clip-1");
  });

  it("still resolves piano-roll notes for the same clip after movement", () => {
    const project = minimalMusicProject();
    const original = resolveEditableClipNotes(clipOn(project), project, 4);
    const next = moveClipOnTrack(project, "track-drums", "clip-1", 7, "1/4");
    const moved = clipOn(next);
    expect(moved.id).toBe("clip-1");
    const notes = resolveEditableClipNotes(moved, next, 4);
    expect(notes).toHaveLength(original.length);
    expect(notes[0]?.id).toBe(original[0]?.id);
    expect(notes[0]?.pitch).toBe(36);
    expect(notes[0]?.startTick).toBe(0);
  });
});
