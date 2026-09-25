import { beforeEach, describe, expect, it } from "vitest";

import { resolveEditableClipNotes } from "../../../src/common/clipEditorNotes";
import { getTrackClips } from "../../../src/common/tracks";
import { composePlaygroundProject } from "../lib/compose";
import {
  arrangementBarCount,
  barToX,
  clipWidthPx,
  playheadBarsFromSeconds,
  playheadXPx,
  pixelsPerBar,
} from "../daw/math/timeline-math";
import { pianoNoteProject } from "../playback/minimal-project";
import { useProjectStore } from "../store/project-store";
import { minimalMusicProject } from "./fixtures";

describe("browser DAW timeline math", () => {
  it("matches Studio bar geometry", () => {
    expect(pixelsPerBar(1, 4)).toBe(160);
    expect(barToX(1, 1, 4)).toBe(0);
    expect(barToX(2, 1, 4)).toBe(160);
    expect(clipWidthPx(1, 1, 4)).toBe(160);
  });

  it("places the playhead from playback seconds and BPM", () => {
    const bars = playheadBarsFromSeconds(6, 120, 4);
    expect(bars).toBe(3);
    expect(playheadXPx(bars, 1, 4)).toBe(480);
  });

  it("sizes the arrangement from the actual MusicProject", () => {
    const project = minimalMusicProject();
    expect(arrangementBarCount(project)).toBe(16);
    expect(getTrackClips(project.tracks[0]!).length).toBe(1);
    const notes = resolveEditableClipNotes(getTrackClips(project.tracks[0]!)[0]!, project, 4);
    expect(notes[0]?.pitch).toBe(36);
  });

  it("reads real notes from a one-note project and a generated project", () => {
    const piano = pianoNoteProject();
    const pianoNotes = resolveEditableClipNotes(getTrackClips(piano.tracks[0]!)[0]!, piano, 4);
    expect(pianoNotes).toHaveLength(1);
    expect(pianoNotes[0]?.pitch).toBe(60);

    const generated = composePlaygroundProject({
      prompt: "Create a chill lo-fi beat at 85 BPM with warm piano and bass",
      seed: 42,
      mode: "generate",
      actions: [{ type: "create_song", parameters: { style: "lofi", mood: "chill", bpm: 85, key: "A Minor", lengthBars: 16 } }],
    });
    expect(generated.tracks.length).toBeGreaterThan(0);
    const clip = generated.tracks.flatMap((track) => getTrackClips(track))[0];
    expect(clip).toBeTruthy();
    expect(resolveEditableClipNotes(clip!, generated, 4).length).toBeGreaterThan(0);
    expect(arrangementBarCount(generated)).toBeGreaterThanOrEqual(16);
  });
});

describe("playground project store", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
  });

  it("selects the first track and clip when a project is set", () => {
    const project = minimalMusicProject();
    useProjectStore.getState().setProject(project);
    const state = useProjectStore.getState();
    expect(state.project?.id).toBe(project.id);
    expect(state.selectedTrackId).toBe("track-drums");
    expect(state.selectedClipId).toBe("clip-1");
    expect(state.selectedClipIds).toEqual(["clip-1"]);
  });

  it("updates selectedTrackId independently of a second track list", () => {
    const project = minimalMusicProject({
      tracks: [
        ...minimalMusicProject().tracks,
        {
          ...minimalMusicProject().tracks[0]!,
          id: "track-bass",
          name: "Bass",
          type: "bass",
          clips: [],
          midiData: { clips: [] },
        },
      ],
    });
    useProjectStore.getState().setProject(project);
    useProjectStore.getState().selectTrack("track-bass");
    expect(useProjectStore.getState().selectedTrackId).toBe("track-bass");
    expect(useProjectStore.getState().project?.tracks.map((track) => track.id)).toEqual([
      "track-drums",
      "track-bass",
    ]);
  });

  it("keeps track and clip selection independent", () => {
    const project = minimalMusicProject();
    useProjectStore.getState().setProject(project);
    useProjectStore.getState().setSelectedTrackId("track-drums");
    useProjectStore.getState().clearClipSelection();
    expect(useProjectStore.getState().selectedTrackId).toBe("track-drums");
    expect(useProjectStore.getState().selectedClipId).toBeNull();
    expect(useProjectStore.getState().selectedClipIds).toEqual([]);
  });

  it("replaces a locally edited arrangement when setProject runs", () => {
    useProjectStore.getState().setProject(minimalMusicProject({ id: "local" }));
    const edited = {
      ...minimalMusicProject({ id: "local" }),
      tracks: minimalMusicProject().tracks.map((track) => ({
        ...track,
        clips: track.clips.map((clip) => ({ ...clip, startBar: 5 })),
        midiData: {
          clips: track.midiData?.clips.map((clip) => ({ ...clip, startBar: 5 })) ?? [],
        },
      })),
    };
    useProjectStore.getState().patchProject(edited);
    useProjectStore.getState().setProject(minimalMusicProject({ id: "from-ai" }));
    expect(useProjectStore.getState().project?.id).toBe("from-ai");
    expect(useProjectStore.getState().project?.tracks[0]?.midiData?.clips[0]?.startBar).toBe(1);
  });

  it("hides and shows the piano roll", () => {
    expect(useProjectStore.getState().pianoRollOpen).toBe(true);
    useProjectStore.getState().setPianoRollOpen(false);
    expect(useProjectStore.getState().pianoRollOpen).toBe(false);
    useProjectStore.getState().reset();
    expect(useProjectStore.getState().pianoRollOpen).toBe(true);
  });

  it("opens the piano roll onto a selected MIDI clip", () => {
    const project = minimalMusicProject();
    useProjectStore.getState().setProject(project);
    useProjectStore.getState().setPianoRollOpen(false);
    useProjectStore.getState().selectClip("clip-1", "track-drums");
    useProjectStore.getState().setPianoRollOpen(true);
    const state = useProjectStore.getState();
    expect(state.selectedClipId).toBe("clip-1");
    expect(state.selectedTrackId).toBe("track-drums");
    expect(state.pianoRollOpen).toBe(true);
  });

  it("starts in arrangement focus with empty history", () => {
    expect(useProjectStore.getState().editorFocus).toBe("arrangement");
    expect(useProjectStore.getState().past).toEqual([]);
    expect(useProjectStore.getState().future).toEqual([]);
  });
});
