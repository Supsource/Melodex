import { getTrackClips } from "../../../src/common/tracks";
import type { MusicProject } from "../../../src/common/types";

import { clampZoom } from "../daw/math/timeline-math";

import { parseMusicProjectDocument } from "./music-project-schema";

export const PLAYGROUND_PROJECT_STORAGE_KEY = "melodex-playground-project-v1";
export const PLAYGROUND_PERSIST_VERSION = 1 as const;

export type PersistStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type PersistedWorkspace = {
  v: typeof PLAYGROUND_PERSIST_VERSION;
  project: MusicProject;
  selectedTrackId: string | null;
  selectedClipId: string | null;
  zoom: number;
};

export type PersistableState = {
  project: MusicProject | null;
  selectedTrackId: string | null;
  selectedClipId: string | null;
  zoomLevel: number;
};

export function memoryStorage(initial: Record<string, string> = {}): PersistStorage {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.get(key) ?? null;
    },
    setItem(key, value) {
      map.set(key, value);
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

export function browserStorage(): PersistStorage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function workspaceSnapshotFromState(state: PersistableState): PersistedWorkspace | null {
  if (!state.project) return null;
  return {
    v: PLAYGROUND_PERSIST_VERSION,
    project: state.project,
    selectedTrackId: state.selectedTrackId,
    selectedClipId: state.selectedClipId,
    zoom: clampZoom(state.zoomLevel),
  };
}

export function parsePersistedWorkspace(raw: string): PersistedWorkspace | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (record.v !== PLAYGROUND_PERSIST_VERSION) return null;
    const project = parseMusicProjectDocument(record.project);
    const selectedTrackId = typeof record.selectedTrackId === "string" ? record.selectedTrackId : null;
    const selectedClipId = typeof record.selectedClipId === "string" ? record.selectedClipId : null;
    const zoom = typeof record.zoom === "number" && Number.isFinite(record.zoom) ? record.zoom : 1.5;
    const track =
      (selectedTrackId ? project.tracks.find((item) => item.id === selectedTrackId) : undefined) ??
      project.tracks[0] ??
      null;
    const clip =
      track && selectedClipId
        ? getTrackClips(track).find((item) => item.id === selectedClipId)
        : track
          ? getTrackClips(track)[0]
          : undefined;
    return {
      v: PLAYGROUND_PERSIST_VERSION,
      project,
      selectedTrackId: track?.id ?? null,
      selectedClipId: clip?.id ?? null,
      zoom: clampZoom(zoom),
    };
  } catch {
    return null;
  }
}

export function saveWorkspace(workspace: PersistedWorkspace, storage: PersistStorage): void {
  try {
    storage.setItem(PLAYGROUND_PROJECT_STORAGE_KEY, JSON.stringify(workspace));
  } catch {
    // Quota or private-mode storage failures must not crash the DAW.
  }
}

export function persistWorkspaceNow(state: PersistableState, storage: PersistStorage): void {
  const snapshot = workspaceSnapshotFromState(state);
  if (!snapshot) return;
  saveWorkspace(snapshot, storage);
}

export function loadWorkspace(storage: PersistStorage): PersistedWorkspace | null {
  try {
    const raw = storage.getItem(PLAYGROUND_PROJECT_STORAGE_KEY);
    if (!raw) return null;
    return parsePersistedWorkspace(raw);
  } catch {
    return null;
  }
}

export function clearWorkspace(storage: PersistStorage): void {
  try {
    storage.removeItem(PLAYGROUND_PROJECT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function bindProjectPersistence(
  getState: () => PersistableState,
  subscribe: (listener: (state: PersistableState, prev: PersistableState) => void) => () => void,
  storage: PersistStorage,
  debounceMs = 120
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsub = subscribe((state, prev) => {
    if (
      state.project === prev.project &&
      state.selectedTrackId === prev.selectedTrackId &&
      state.selectedClipId === prev.selectedClipId &&
      state.zoomLevel === prev.zoomLevel
    ) {
      return;
    }
    if (!state.project) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      persistWorkspaceNow(state, storage);
    }, debounceMs);
  });
  return () => {
    if (timer) clearTimeout(timer);
    unsub();
  };
}
