import { beforeEach, describe, expect, it } from "vitest";

import {
  clearWorkspace,
  loadWorkspace,
  memoryStorage,
  persistWorkspaceNow,
  PLAYGROUND_PROJECT_STORAGE_KEY,
  parsePersistedWorkspace,
} from "../lib/project-persist";
import { moveNotesInClip } from "../daw/piano-roll/edit-notes";
import { useProjectStore } from "../store/project-store";
import { minimalMusicProject } from "./fixtures";

describe("playground project persistence", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
  });

  it("saves a generated project", () => {
    const storage = memoryStorage();
    const project = minimalMusicProject({ id: "generated-1" });
    useProjectStore.getState().setProject(project);
    persistWorkspaceNow(useProjectStore.getState(), storage);
    const loaded = loadWorkspace(storage);
    expect(loaded?.project.id).toBe("generated-1");
    expect(loaded?.selectedTrackId).toBe("track-drums");
    expect(loaded?.selectedClipId).toBe("clip-1");
  });

  it("restores into the store after initialization", () => {
    const storage = memoryStorage();
    persistWorkspaceNow(
      {
        project: minimalMusicProject({ id: "restored-1" }),
        selectedTrackId: "track-drums",
        selectedClipId: "clip-1",
        zoomLevel: 2,
      },
      storage
    );
    const snapshot = loadWorkspace(storage);
    expect(snapshot).toBeTruthy();
    useProjectStore.getState().hydrateWorkspace(snapshot!);
    const state = useProjectStore.getState();
    expect(state.project?.id).toBe("restored-1");
    expect(state.selectedTrackId).toBe("track-drums");
    expect(state.selectedClipId).toBe("clip-1");
    expect(state.zoomLevel).toBe(2);
  });

  it("ignores invalid localStorage safely", () => {
    const storage = memoryStorage({
      [PLAYGROUND_PROJECT_STORAGE_KEY]: "{not-json",
    });
    expect(loadWorkspace(storage)).toBeNull();
    expect(parsePersistedWorkspace(JSON.stringify({ v: 1, project: { foo: 1 } }))).toBeNull();
    expect(parsePersistedWorkspace(JSON.stringify({ v: 99, project: minimalMusicProject() }))).toBeNull();
  });

  it("NEW clears project persistence", () => {
    const storage = memoryStorage();
    useProjectStore.getState().setProject(minimalMusicProject());
    persistWorkspaceNow(useProjectStore.getState(), storage);
    expect(loadWorkspace(storage)?.project.id).toBe("proj-test");
    clearWorkspace(storage);
    useProjectStore.getState().reset();
    expect(loadWorkspace(storage)).toBeNull();
    expect(useProjectStore.getState().project).toBeNull();
  });

  it("persists a manual MIDI edit across reload", () => {
    const storage = memoryStorage();
    const edited = moveNotesInClip(minimalMusicProject(), "track-drums", "clip-1", ["n1"], 0, 12, "1/4", 4);
    useProjectStore.getState().setProject(edited);
    persistWorkspaceNow(useProjectStore.getState(), storage);
    useProjectStore.getState().reset();
    const snapshot = loadWorkspace(storage);
    useProjectStore.getState().hydrateWorkspace(snapshot!);
    const note = useProjectStore.getState().project?.tracks[0]?.midiData?.clips[0]?.notes.find((item) => item.id === "n1");
    expect(note?.pitch).toBe(48);
  });

  it("persists an AI-generated replacement", () => {
    const storage = memoryStorage();
    useProjectStore.getState().setProject(minimalMusicProject({ id: "first" }));
    persistWorkspaceNow(useProjectStore.getState(), storage);
    useProjectStore.getState().setProject(minimalMusicProject({ id: "second", name: "Replacement" }));
    persistWorkspaceNow(useProjectStore.getState(), storage);
    expect(loadWorkspace(storage)?.project.id).toBe("second");
    expect(loadWorkspace(storage)?.project.name).toBe("Replacement");
  });

  it("keeps an empty workspace when nothing is stored", () => {
    const storage = memoryStorage();
    expect(loadWorkspace(storage)).toBeNull();
    expect(useProjectStore.getState().project).toBeNull();
    expect(useProjectStore.getState().selectedTrackId).toBeNull();
  });
});
