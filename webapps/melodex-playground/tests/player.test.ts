import { describe, expect, it } from "vitest";

import { pianoNoteProject } from "../playback/minimal-project";
import { PlaygroundPlayer } from "../playback/player";
import { collectProjectNoteEvents } from "../playback/schedule";
import { minimalMusicProject } from "./fixtures";

describe("PlaygroundPlayer", () => {
  it("loads a one-note piano project without creating audio", () => {
    const player = new PlaygroundPlayer();
    const project = pianoNoteProject();
    player.loadProject(project);
    const snapshot = player.getSnapshot();
    expect(snapshot.state).toBe("ready");
    expect(snapshot.error).toBeUndefined();
    expect(player.getEventCount()).toBe(1);
    expect(collectProjectNoteEvents(project)[0]?.pitch).toBe(60);
    expect(collectProjectNoteEvents(project)[0]?.isDrum).toBe(false);
    expect(player.getPosition()).toBe(0);
  });

  it("does not start audio until play() is called", () => {
    const player = new PlaygroundPlayer();
    player.loadProject(pianoNoteProject());
    expect(player.getSnapshot().state).toBe("ready");
    expect(player.getSnapshot().diagnostics.audioContext).toBe("missing");
    expect(player.getSnapshot().diagnostics.playback).toBe("stopped");
  });

  it("loads a generated-style drum project", () => {
    const player = new PlaygroundPlayer();
    player.loadProject(minimalMusicProject());
    expect(player.getSnapshot().state).toBe("ready");
    expect(player.getEventCount()).toBeGreaterThan(0);
    expect(player.getDuration()).toBeGreaterThan(0);
  });
});
