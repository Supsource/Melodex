import { describe, expect, it } from "vitest";

import { getTrackClips } from "../../../src/common/tracks";
import { pianoNoteProject } from "../playback/minimal-project";
import { clipDurationSeconds, collectClipNoteEvents, collectProjectNoteEvents } from "../playback/schedule";
import { minimalMusicProject } from "./fixtures";

describe("playground player schedule", () => {
  it("loads note events from a minimal MusicProject", () => {
    const events = collectProjectNoteEvents(minimalMusicProject());
    expect(events.length).toBeGreaterThan(0);
    expect(events[0]?.pitch).toBe(36);
    expect(events[0]?.isDrum).toBe(true);
    expect(events[0]?.velocity).toBe(90);
    expect(events[0]?.duration).toBeGreaterThan(0);
  });

  it("schedules a single piano note for the minimal MIDI test", () => {
    const events = collectProjectNoteEvents(pianoNoteProject());
    expect(events).toHaveLength(1);
    expect(events[0]?.pitch).toBe(60);
    expect(events[0]?.isDrum).toBe(false);
    expect(events[0]?.program).toBe(0);
  });

  it("schedules only the selected clip and rebases time to the clip start", () => {
    const base = minimalMusicProject();
    const source = getTrackClips(base.tracks[0]!)[0]!;
    const moved = { ...source, startBar: 5, barStart: 5 };
    const project = minimalMusicProject({
      tracks: [
        {
          ...base.tracks[0]!,
          clips: [moved],
          midiData: { clips: [moved] },
        },
      ],
    });
    const clipEvents = collectClipNoteEvents(project, "track-drums", "clip-1");
    const songEvents = collectProjectNoteEvents(project);
    expect(clipEvents.length).toBeGreaterThan(0);
    expect(clipEvents[0]?.time).toBeLessThan(0.05);
    expect(songEvents[0]?.time).toBeGreaterThan(1);
    expect(clipDurationSeconds(moved, project.bpm)).toBeCloseTo((8 * 4 * 60) / 85, 5);
  });

  it("omits muted tracks and respects solo", () => {
    const muted = minimalMusicProject({
      tracks: [{ ...minimalMusicProject().tracks[0]!, muted: true }],
    });
    expect(collectProjectNoteEvents(muted)).toHaveLength(0);

    const bassClip = {
      ...minimalMusicProject().tracks[0]!.clips[0]!,
      id: "clip-bass",
      trackId: "track-bass",
      notes: [
        {
          id: "bass-1",
          pitch: 40,
          startTick: 0,
          durationTicks: 480,
          velocity: 80,
          channel: 0,
        },
      ],
    };
    const bass = {
      ...minimalMusicProject().tracks[0]!,
      id: "track-bass",
      name: "Bass",
      type: "bass" as const,
      role: "bass" as const,
      muted: false,
      solo: true,
      clips: [bassClip],
      midiData: { clips: [bassClip] },
    };
    const soloed = minimalMusicProject({
      tracks: [{ ...minimalMusicProject().tracks[0]!, solo: false }, bass],
    });
    const events = collectProjectNoteEvents(soloed);
    expect(events.every((event) => event.trackId === "track-bass")).toBe(true);
    expect(events[0]?.pitch).toBe(40);
  });
});
