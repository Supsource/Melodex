import { describe, expect, it, vi } from "vitest";

import { pianoNoteProject } from "../playback/minimal-project";
import { PlaygroundPlayer } from "../playback/player";
import { collectClipNoteEvents, collectProjectNoteEvents } from "../playback/schedule";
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

  it("loads a clip preview without touching the song event list until restored", () => {
    const player = new PlaygroundPlayer();
    const project = minimalMusicProject();
    player.loadProject(project);
    const songCount = player.getEventCount();
    expect(player.getSnapshot().scope).toBe("song");
    player.loadClip(project, "track-drums", "clip-1");
    const snapshot = player.getSnapshot();
    expect(snapshot.scope).toBe("clip");
    expect(snapshot.clipId).toBe("clip-1");
    expect(player.getEventCount()).toBe(collectClipNoteEvents(project, "track-drums", "clip-1").length);
    expect(player.getEventCount()).toBeLessThanOrEqual(songCount);
    player.stop();
    expect(player.getSnapshot().scope).toBe("song");
    expect(player.getEventCount()).toBe(songCount);
    player.dispose();
  });

  it("prefetchBank stores the bank and does not fetch again", async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const fetchMock = vi.fn(async () => new Response(bytes, { headers: { "Content-Length": "4" } }));
    vi.stubGlobal("fetch", fetchMock);
    const player = new PlaygroundPlayer();
    await player.prefetchBank();
    expect(player.hasPrefetchedBank()).toBe(true);
    await player.prefetchBank();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    player.dispose();
    vi.unstubAllGlobals();
  });
});
