import { describe, expect, it } from "vitest";

import { resolveClipNotes } from "../../../src/common/patterns";
import { getTrackClips } from "../../../src/common/tracks";
import type { MusicProject } from "../../../src/common/types";
import { clampMidiPitch, snapStartTick } from "../daw/piano-roll/edit-math";
import {
  createNoteInClip,
  deleteNotesInClip,
  findClip,
  moveNotesInClip,
  nudgeNotesInClip,
  resizeNoteInClip,
  resizeNoteLeftInClip,
  setNotesVelocityInClip,
  sourceClipNotes,
} from "../daw/piano-roll/edit-notes";
import { emptyGridSelectReleaseAction, noteIdsInMarquee } from "../daw/piano-roll/selection";
import { collectProjectNoteEvents } from "../playback/schedule";
import { minimalMusicProject } from "./fixtures";

function snapshot(project: MusicProject): string {
  return JSON.stringify(project);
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

describe("playground piano-roll mutations", () => {
  it("creates a note without mutating the original project", () => {
    const project = minimalMusicProject();
    const before = snapshot(project);
    const { project: next, note } = createNoteInClip(project, "track-drums", "clip-1", {
      pitch: 60,
      startTick: 480,
      gridSize: "1/4",
      beatsPerBar: 4,
      channel: 9,
    });
    expect(snapshot(project)).toBe(before);
    expect(note?.pitch).toBe(60);
    expect(note?.startTick).toBe(480);
    expect(note?.durationTicks).toBe(480);
    const notes = sourceClipNotes(next, findClip(next, "track-drums", "clip-1")!);
    expect(notes.some((item) => item.id === note?.id && item.pitch === 60)).toBe(true);
  });

  it("moves a note horizontally and snaps startTick to the grid", () => {
    const project = minimalMusicProject();
    const next = moveNotesInClip(project, "track-drums", "clip-1", ["n1"], 500, 0, "1/4", 4);
    const note = sourceClipNotes(next, findClip(next, "track-drums", "clip-1")!).find((item) => item.id === "n1");
    expect(note?.startTick).toBe(480);
    expect(note?.pitch).toBe(36);
  });

  it("moves a note vertically", () => {
    const project = minimalMusicProject();
    const next = moveNotesInClip(project, "track-drums", "clip-1", ["n1"], 0, 12, "1/4", 4);
    const note = sourceClipNotes(next, findClip(next, "track-drums", "clip-1")!).find((item) => item.id === "n1");
    expect(note?.pitch).toBe(48);
    expect(note?.startTick).toBe(0);
  });

  it("resizes a note to at least one grid unit", () => {
    const project = minimalMusicProject();
    const next = resizeNoteInClip(project, "track-drums", "clip-1", "n1", 1000, "1/4", 4);
    const note = sourceClipNotes(next, findClip(next, "track-drums", "clip-1")!).find((item) => item.id === "n1");
    expect(note?.durationTicks).toBe(960);
    expect(note?.durationTicks).toBeGreaterThan(0);
  });

  it("deletes selected notes", () => {
    const project = minimalMusicProject();
    const next = deleteNotesInClip(project, "track-drums", "clip-1", ["n1"]);
    expect(sourceClipNotes(next, findClip(next, "track-drums", "clip-1")!)).toHaveLength(0);
  });

  it("snaps startTick to the selected grid", () => {
    expect(snapStartTick(0, "1/4", 4)).toBe(0);
    expect(snapStartTick(100, "1/4", 4)).toBe(0);
    expect(snapStartTick(480, "1/4", 4)).toBe(480);
    expect(snapStartTick(130, "1/16", 4)).toBe(120);
  });

  it("clamps pitch to 0–127", () => {
    expect(clampMidiPitch(-4)).toBe(0);
    expect(clampMidiPitch(200)).toBe(127);
    const next = moveNotesInClip(minimalMusicProject(), "track-drums", "clip-1", ["n1"], 0, 200, "1/4", 4);
    const note = sourceClipNotes(next, findClip(next, "track-drums", "clip-1")!).find((item) => item.id === "n1");
    expect(note?.pitch).toBe(127);
  });

  it("never produces a negative startTick", () => {
    const next = moveNotesInClip(minimalMusicProject(), "track-drums", "clip-1", ["n1"], -10_000, 0, "1/4", 4);
    const note = sourceClipNotes(next, findClip(next, "track-drums", "clip-1")!).find((item) => item.id === "n1");
    expect(note?.startTick).toBe(0);
  });

  it("writes pattern-linked clip edits into the pattern bank", () => {
    const project = patternLinkedProject();
    const { project: next, note } = createNoteInClip(project, "track-drums", "clip-1", {
      pitch: 42,
      startTick: 480,
      gridSize: "1/4",
      beatsPerBar: 4,
      channel: 9,
    });
    const clip = findClip(next, "track-drums", "clip-1")!;
    expect(clip.patternRef).toBe("pat-1");
    expect(clip.notes).toHaveLength(0);
    const pattern = next.patterns?.find((item) => item.id === "pat-1");
    expect(pattern?.notes.some((item) => item.id === note?.id && item.pitch === 42)).toBe(true);
    expect(resolveClipNotes(clip, next).some((item) => item.pitch === 42)).toBe(true);
  });

  it("schedules the modified MIDI after a pitch change", () => {
    const next = moveNotesInClip(minimalMusicProject(), "track-drums", "clip-1", ["n1"], 0, 4, "1/4", 4);
    const events = collectProjectNoteEvents(next);
    expect(events.some((event) => event.pitch === 40)).toBe(true);
    expect(events.some((event) => event.pitch === 36)).toBe(false);
  });

  it("does not create notes on an audio clip", () => {
    const project = minimalMusicProject({
      tracks: [
        {
          ...minimalMusicProject().tracks[0]!,
          clips: [{ ...minimalMusicProject().tracks[0]!.clips[0]!, kind: "audio" }],
          midiData: {
            clips: [{ ...minimalMusicProject().tracks[0]!.midiData!.clips[0]!, kind: "audio" }],
          },
        },
      ],
    });
    const { project: next, note } = createNoteInClip(project, "track-drums", "clip-1", {
      pitch: 60,
      startTick: 0,
      gridSize: "1/4",
      beatsPerBar: 4,
    });
    expect(note).toBeNull();
    expect(next).toBe(project);
  });

  it("resizes a note from the left without moving the end", () => {
    const next = resizeNoteLeftInClip(minimalMusicProject(), "track-drums", "clip-1", "n1", 120, "1/16", 4);
    const note = sourceClipNotes(next, findClip(next, "track-drums", "clip-1")!).find((item) => item.id === "n1");
    expect(note?.startTick).toBe(120);
    expect((note?.startTick ?? 0) + (note?.durationTicks ?? 0)).toBe(240);
  });

  it("writes velocity onto selected notes", () => {
    const next = setNotesVelocityInClip(minimalMusicProject(), "track-drums", "clip-1", ["n1"], 40);
    const note = sourceClipNotes(next, findClip(next, "track-drums", "clip-1")!).find((item) => item.id === "n1");
    expect(note?.velocity).toBe(40);
  });

  it("nudges notes by one tick without grid snap", () => {
    const next = nudgeNotesInClip(minimalMusicProject(), "track-drums", "clip-1", ["n1"], 1, 0, 4);
    const note = sourceClipNotes(next, findClip(next, "track-drums", "clip-1")!).find((item) => item.id === "n1");
    expect(note?.startTick).toBe(1);
  });

  it("picks notes that intersect a marquee", () => {
    expect(emptyGridSelectReleaseAction({ w: 0, h: 0 }, false)).toBe("create");
    expect(emptyGridSelectReleaseAction({ w: 12, h: 12 }, false)).toBe("marquee");
    const notes = sourceClipNotes(minimalMusicProject(), findClip(minimalMusicProject(), "track-drums", "clip-1")!);
    const ids = noteIdsInMarquee(notes, { x: 0, y: 1260, w: 40, h: 30 }, 160, 4, 14);
    expect(ids).toContain("n1");
    expect(noteIdsInMarquee(notes, { x: 400, y: 0, w: 10, h: 10 }, 160, 4, 14)).toEqual([]);
  });
});
