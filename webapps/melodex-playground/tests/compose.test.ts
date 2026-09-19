import { describe, expect, it } from "vitest";

import { composePlaygroundProject } from "../lib/compose";
import { getTrackClips } from "../../../src/common/tracks";
import { isDrumTrack } from "../lib/track-roles";
import { parseMusicProject } from "../lib/music-project-schema";

function drumVelocities(project: ReturnType<typeof composePlaygroundProject>): number[] {
  return project.tracks.flatMap((track) => {
    if (!isDrumTrack(track)) return [];
    return getTrackClips(track).flatMap((clip) => clip.notes.map((note) => note.velocity));
  });
}

describe("composePlaygroundProject", () => {
  it("builds a valid MusicProject within playground limits", () => {
    const project = composePlaygroundProject({
      prompt: "Create a chill lo-fi beat at 85 BPM with warm piano",
      seed: 42,
      mode: "generate",
      actions: [
        {
          type: "create_song",
          parameters: {
            style: "lofi",
            mood: "chill",
            bpm: 85,
            key: "A Minor",
            lengthBars: 32,
          },
        },
      ],
    });

    const parsed = parseMusicProject(project);
    expect(parsed.tracks.length).toBeGreaterThan(0);
    expect(parsed.tracks.length).toBeLessThanOrEqual(6);
    expect(parsed.durationBars ?? 0).toBeLessThanOrEqual(16);
    expect(parsed.bpm).toBe(85);
    expect(parsed.metadata.playground).toBe(true);
    expect(
      parsed.tracks.some(
        (track) =>
          track.clips.some((clip) => clip.notes.length > 0) ||
          (track.midiData?.clips?.some((clip) => clip.notes.length > 0) ?? false)
      )
    ).toBe(true);
  });

  it("edits drums into a new valid MusicProject with punchier velocities", () => {
    const original = composePlaygroundProject({
      prompt: "Create a chill lo-fi beat at 85 BPM with warm piano and bass",
      seed: 42,
      mode: "generate",
      actions: [
        {
          type: "create_song",
          parameters: {
            style: "lofi",
            mood: "chill",
            bpm: 85,
            key: "A Minor",
            lengthBars: 16,
          },
        },
      ],
    });

    const edited = composePlaygroundProject({
      prompt: "Make the drums punchier",
      seed: 42,
      mode: "edit",
      currentProject: original,
      actions: [],
    });

    const parsed = parseMusicProject(edited);
    expect(parsed.tracks.length).toBeLessThanOrEqual(6);
    expect(parsed.durationBars ?? 0).toBeLessThanOrEqual(16);
    const originalMean =
      drumVelocities(original).reduce((sum, value) => sum + value, 0) / Math.max(1, drumVelocities(original).length);
    const editedMean =
      drumVelocities(edited).reduce((sum, value) => sum + value, 0) / Math.max(1, drumVelocities(edited).length);
    expect(editedMean).toBeGreaterThan(originalMean);
  });
});
