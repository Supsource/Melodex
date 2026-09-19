import { describe, expect, it } from "vitest";

import { pianoNoteProject } from "../playback/minimal-project";
import { collectProjectNoteEvents } from "../playback/schedule";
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
});
