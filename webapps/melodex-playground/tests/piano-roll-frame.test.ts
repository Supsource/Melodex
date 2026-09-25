import { describe, expect, it } from "vitest";

import { resolveEditableClipNotes } from "../../../src/common/clipEditorNotes";
import { midiToY, PIANO_MIDI_MAX } from "../../../src/common/midiViewLayout";
import { getTrackClips } from "../../../src/common/tracks";
import { PIANO_ROW_HEIGHT } from "../daw/math/timeline-math";
import { locateClip } from "../daw/piano-roll/edit-notes";
import { frameNotesScrollTop, pianoRollGridWidth } from "../daw/piano-roll/frame";
import { composePlaygroundProject } from "../lib/compose";
import { minimalMusicProject } from "./fixtures";

describe("piano roll framing", () => {
  it("scrolls C4 into view instead of leaving the viewport at C9", () => {
    const viewport = 200;
    const atC9 = frameNotesScrollTop({ pitches: [120], rowHeight: PIANO_ROW_HEIGHT, viewportHeight: viewport });
    const atC4 = frameNotesScrollTop({ pitches: [60], rowHeight: PIANO_ROW_HEIGHT, viewportHeight: viewport });
    expect(atC9).toBeLessThan(80);
    expect(atC4).toBeGreaterThan(700);
    expect(atC4).toBeGreaterThan(atC9);
  });

  it("frames generated chord notes below the top of the 128-key roll", () => {
    const project = composePlaygroundProject({
      prompt: "Create a dark trap beat at 140 BPM with deep 808s",
      seed: 7,
      mode: "generate",
      actions: [
        {
          type: "create_song",
          parameters: { style: "trap", mood: "dark", bpm: 140, key: "A Minor", lengthBars: 16 },
        },
      ],
    });
    const clips = project.tracks.flatMap((track) =>
      getTrackClips(track).map((clip) => ({
        track,
        clip,
        notes: resolveEditableClipNotes(clip, project, 4),
      }))
    );
    const chords =
      clips.find((item) => /chord/i.test(item.track.name) && item.notes.length > 0) ??
      clips.find((item) => !/drum/i.test(item.track.name) && item.notes.length > 0);
    expect(chords?.notes.length).toBeGreaterThan(0);
    const pitches = chords!.notes.map((note) => note.pitch);
    const framed = frameNotesScrollTop({
      pitches,
      rowHeight: PIANO_ROW_HEIGHT,
      viewportHeight: 220,
    });
    const topOfRange = midiToY(Math.max(...pitches), PIANO_ROW_HEIGHT, PIANO_MIDI_MAX);
    expect(framed).toBeGreaterThan(200);
    expect(framed).toBeLessThanOrEqual(topOfRange + 80);
    expect(locateClip(project, chords!.clip.id, project.tracks[0]?.id)?.clip.id).toBe(chords!.clip.id);
    expect(locateClip(project, chords!.clip.id, project.tracks[0]?.id)?.track.id).toBe(chords!.track.id);
  });

  it("finds a clip on another track instead of falling back to the first clip", () => {
    const project = minimalMusicProject();
    const drumsClip = getTrackClips(project.tracks[0]!)[0]!;
    expect(locateClip(project, drumsClip.id, "missing-track")?.clip.id).toBe(drumsClip.id);
  });

  it("stretches a short clip grid to the editor viewport", () => {
    expect(pianoRollGridWidth(480, 1200, 56)).toBe(1144);
    expect(pianoRollGridWidth(2400, 1200, 56)).toBe(2400);
    expect(pianoRollGridWidth(100, 0, 56)).toBe(100);
  });
});
