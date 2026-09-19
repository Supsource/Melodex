import { describe, expect, it } from "vitest";

import { buildTimelineView, playheadOffsetPx, timelineWidth } from "../components/mini-daw/model";
import { pianoNoteProject } from "../playback/minimal-project";
import { composePlaygroundProject } from "../lib/compose";
import { minimalMusicProject } from "./fixtures";

describe("mini-DAW timeline model", () => {
  it("derives drum marks from actual MIDI notes", () => {
    const view = buildTimelineView(minimalMusicProject());
    expect(view.tracks).toHaveLength(1);
    expect(view.tracks[0]?.kind).toBe("drums");
    expect(view.tracks[0]?.clips[0]?.marks.length).toBeGreaterThan(0);
    expect(view.durationBars).toBe(8);
  });

  it("derives a piano block from a one-note project", () => {
    const view = buildTimelineView(pianoNoteProject());
    const piano = view.tracks[0];
    expect(piano?.kind).toBe("chords");
    expect(piano?.clips[0]?.marks.length).toBe(1);
    expect(piano?.clips[0]?.marks[0]?.endBar).toBeGreaterThan(piano?.clips[0]?.marks[0]?.startBar ?? 0);
  });

  it("places the playhead from real playback seconds", () => {
    expect(playheadOffsetPx(0, 40, 14)).toBe(0);
    expect(playheadOffsetPx(20, 40, 14)).toBe(timelineWidth(14) / 2);
    expect(playheadOffsetPx(40, 40, 14)).toBe(timelineWidth(14));
  });

  it("updates when an edited project is supplied", () => {
    const original = composePlaygroundProject({
      prompt: "Create a chill lo-fi beat at 85 BPM with warm piano and bass",
      seed: 42,
      mode: "generate",
      actions: [{ type: "create_song", parameters: { style: "lofi", mood: "chill", bpm: 85, key: "A Minor", lengthBars: 16 } }],
    });
    const edited = composePlaygroundProject({
      prompt: "Make the drums punchier",
      seed: 42,
      mode: "edit",
      currentProject: original,
      actions: [],
    });
    const before = buildTimelineView(original);
    const after = buildTimelineView(edited);
    expect(after.tracks.length).toBeGreaterThan(0);
    expect(after.durationBars).toBeLessThanOrEqual(16);
    const drumBefore = before.tracks.find((track) => track.kind === "drums")?.clips.flatMap((clip) => clip.marks) ?? [];
    const drumAfter = after.tracks.find((track) => track.kind === "drums")?.clips.flatMap((clip) => clip.marks) ?? [];
    expect(drumAfter.length).toBeGreaterThan(0);
    expect(drumBefore.length).toBeGreaterThan(0);
  });
});
