import { describe, expect, it } from "vitest";

import { InvalidMusicProjectError, parseMusicProject } from "../lib/music-project-schema";
import { minimalMusicProject } from "./fixtures";

describe("parseMusicProject", () => {
  it("accepts a canonical MusicProject", () => {
    const project = parseMusicProject(minimalMusicProject());
    expect(project.id).toBe("proj-test");
    expect(project.tracks).toHaveLength(1);
  });

  it("rejects an invalid generation result", () => {
    expect(() => parseMusicProject({ foo: 1 })).toThrow(InvalidMusicProjectError);
    expect(() => parseMusicProject(minimalMusicProject({ tracks: [] }))).toThrow(InvalidMusicProjectError);
    expect(() => parseMusicProject(minimalMusicProject({ durationBars: 64 }))).toThrow(InvalidMusicProjectError);
  });
});
