"use client";

import { create } from "zustand";

import { getTrackClips } from "../../../src/common/tracks";
import type { MidiNoteEvent, MusicProject } from "../../../src/common/types";

import {
  clearSelection as runClearSelection,
  copySelection as runCopySelection,
  cutSelection as runCutSelection,
  deleteSelection as runDeleteSelection,
  duplicateSelection as runDuplicateSelection,
  type ClipClipboardItem,
  type EditPatch,
  type EditorFocus,
  pasteSelection as runPasteSelection,
  selectAll as runSelectAll,
  moveSelection as runMoveSelection,
} from "../daw/edit-commands";
import { clampZoom, type GridSize } from "../daw/math/timeline-math";

export type ChatRole = "user" | "assistant";

export type PlaygroundChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
};

export type AiStatus = "idle" | "generating" | "editing" | "error";

export const PROJECT_HISTORY_LIMIT = 50;

type HistorySnapshot = {
  project: MusicProject;
  selectedTrackId: string | null;
  selectedClipId: string | null;
  selectedClipIds: string[];
  selectedNoteIds: string[];
};

type ProjectState = {
  project: MusicProject | null;
  selectedTrackId: string | null;
  selectedClipId: string | null;
  selectedClipIds: string[];
  selectedNoteIds: string[];
  editorFocus: EditorFocus;
  clipClipboard: ClipClipboardItem[];
  noteClipboard: MidiNoteEvent[];
  past: HistorySnapshot[];
  future: HistorySnapshot[];
  zoomLevel: number;
  gridSize: GridSize;
  timelineScrollX: number;
  timelineScrollY: number;
  pianoRollScrollX: number;
  pianoRollScrollY: number;
  aiPanelOpen: boolean;
  pianoRollOpen: boolean;
  aiStatus: AiStatus;
  aiError: string | null;
  aiDraft: string;
  messages: PlaygroundChatMessage[];
};

type ProjectActions = {
  setProject: (project: MusicProject | null) => void;
  patchProject: (project: MusicProject) => void;
  hydrateWorkspace: (snapshot: {
    project: MusicProject;
    selectedTrackId: string | null;
    selectedClipId: string | null;
    zoom: number;
  }) => void;
  selectTrack: (trackId: string | null) => void;
  setSelectedTrackId: (trackId: string | null) => void;
  selectClip: (clipId: string | null, trackId?: string, options?: { additive?: boolean }) => void;
  clearClipSelection: () => void;
  setSelectedNoteIds: (noteIds: string[]) => void;
  setEditorFocus: (focus: EditorFocus) => void;
  undo: () => void;
  redo: () => void;
  copySelection: () => void;
  cutSelection: () => void;
  pasteSelection: (pasteBarStart?: number) => void;
  duplicateSelection: () => void;
  deleteSelection: () => void;
  selectAll: () => void;
  clearEditSelection: () => void;
  moveSelection: (axis: "left" | "right" | "up" | "down", fine?: boolean) => void;
  setZoomLevel: (zoomLevel: number) => void;
  setGridSize: (gridSize: GridSize) => void;
  setTimelineScroll: (scroll: { x?: number; y?: number }) => void;
  setPianoRollScroll: (scroll: { x?: number; y?: number }) => void;
  setAiPanelOpen: (open: boolean) => void;
  setPianoRollOpen: (open: boolean) => void;
  setAiStatus: (status: AiStatus) => void;
  setAiError: (error: string | null) => void;
  setAiDraft: (draft: string) => void;
  pushMessage: (message: Omit<PlaygroundChatMessage, "id"> & { id?: string }) => void;
  reset: () => void;
};

export type ProjectStore = ProjectState & ProjectActions;

function firstMidiClipId(project: MusicProject, trackId: string): string | null {
  const track = project.tracks.find((item) => item.id === trackId);
  if (!track) return null;
  const clips = getTrackClips(track);
  return clips.find((clip) => clip.kind !== "audio")?.id ?? clips[0]?.id ?? null;
}

const INITIAL_STATE: ProjectState = {
  project: null,
  selectedTrackId: null,
  selectedClipId: null,
  selectedClipIds: [],
  selectedNoteIds: [],
  editorFocus: "arrangement",
  clipClipboard: [],
  noteClipboard: [],
  past: [],
  future: [],
  zoomLevel: 1.5,
  gridSize: "1/4",
  timelineScrollX: 0,
  timelineScrollY: 0,
  pianoRollScrollX: 0,
  pianoRollScrollY: 0,
  aiPanelOpen: true,
  pianoRollOpen: true,
  aiStatus: "idle",
  aiError: null,
  aiDraft: "Create a dark trap beat at 140 BPM with deep 808s",
  messages: [],
};

function snapshotFrom(state: ProjectState): HistorySnapshot | null {
  if (!state.project) return null;
  return {
    project: state.project,
    selectedTrackId: state.selectedTrackId,
    selectedClipId: state.selectedClipId,
    selectedClipIds: [...state.selectedClipIds],
    selectedNoteIds: [...state.selectedNoteIds],
  };
}

function pushHistory(state: ProjectState, patch: EditPatch): Partial<ProjectState> {
  if (Object.keys(patch).length === 0) return {};
  if (!patch.project || patch.project === state.project) {
    return patch;
  }
  const snap = snapshotFrom(state);
  return {
    ...patch,
    past: snap ? [...state.past, snap].slice(-PROJECT_HISTORY_LIMIT) : state.past,
    future: [],
  };
}

export const useProjectStore = create<ProjectStore>((set) => ({
  ...INITIAL_STATE,
  setProject: (project) =>
    set((state) => {
      const trackId = project?.tracks[0]?.id ?? null;
      const clipId = project && trackId ? firstMidiClipId(project, trackId) : null;
      const next = {
        project,
        selectedTrackId: trackId,
        selectedClipId: clipId,
        selectedClipIds: clipId ? [clipId] : [],
        selectedNoteIds: [],
        aiError: null,
      };
      if (!state.project || !project || project === state.project) {
        return { ...next, past: [], future: [] };
      }
      const snap = snapshotFrom(state);
      return {
        ...next,
        past: snap ? [...state.past, snap].slice(-PROJECT_HISTORY_LIMIT) : state.past,
        future: [],
      };
    }),
  patchProject: (project) =>
    set((state) => {
      if (project === state.project) return state;
      return pushHistory(state, { project });
    }),
  hydrateWorkspace: (snapshot) => {
    const track =
      (snapshot.selectedTrackId
        ? snapshot.project.tracks.find((item) => item.id === snapshot.selectedTrackId)
        : undefined) ?? snapshot.project.tracks[0];
    const clipId =
      track && snapshot.selectedClipId && getTrackClips(track).some((clip) => clip.id === snapshot.selectedClipId)
        ? snapshot.selectedClipId
        : track
          ? firstMidiClipId(snapshot.project, track.id)
          : null;
    set({
      project: snapshot.project,
      selectedTrackId: track?.id ?? null,
      selectedClipId: clipId,
      selectedClipIds: clipId ? [clipId] : [],
      selectedNoteIds: [],
      editorFocus: "arrangement",
      clipClipboard: [],
      noteClipboard: [],
      past: [],
      future: [],
      zoomLevel: clampZoom(snapshot.zoom),
      aiStatus: "idle",
      aiError: null,
    });
  },
  selectTrack: (trackId) =>
    set((state) => {
      const clipId = state.project && trackId ? firstMidiClipId(state.project, trackId) : null;
      return {
        selectedTrackId: trackId,
        selectedClipId: clipId,
        selectedClipIds: clipId ? [clipId] : [],
        selectedNoteIds: [],
      };
    }),
  setSelectedTrackId: (selectedTrackId) => set({ selectedTrackId }),
  selectClip: (clipId, trackId, options) =>
    set((state) => {
      if (!clipId) {
        return {
          selectedClipId: null,
          selectedClipIds: [],
          selectedTrackId: trackId ?? state.selectedTrackId,
          selectedNoteIds: [],
        };
      }
      if (options?.additive) {
        const exists = state.selectedClipIds.includes(clipId);
        const selectedClipIds = exists
          ? state.selectedClipIds.filter((id) => id !== clipId)
          : [...state.selectedClipIds, clipId];
        const selectedClipId = selectedClipIds.includes(clipId)
          ? clipId
          : (selectedClipIds[selectedClipIds.length - 1] ?? null);
        return {
          selectedClipId,
          selectedClipIds,
          selectedTrackId: trackId ?? state.selectedTrackId,
          selectedNoteIds: [],
        };
      }
      return {
        selectedClipId: clipId,
        selectedClipIds: [clipId],
        selectedTrackId: trackId ?? state.selectedTrackId,
        selectedNoteIds: [],
      };
    }),
  clearClipSelection: () => set({ selectedClipId: null, selectedClipIds: [], selectedNoteIds: [] }),
  setSelectedNoteIds: (selectedNoteIds) => set({ selectedNoteIds }),
  setEditorFocus: (editorFocus) =>
    set((state) => (state.editorFocus === editorFocus ? state : { editorFocus })),
  undo: () =>
    set((state) => {
      const previous = state.past[state.past.length - 1];
      if (!previous) return state;
      const current = snapshotFrom(state);
      return {
        ...state,
        ...previous,
        selectedClipIds: [...previous.selectedClipIds],
        selectedNoteIds: [...previous.selectedNoteIds],
        past: state.past.slice(0, -1),
        future: current ? [...state.future, current] : state.future,
      };
    }),
  redo: () =>
    set((state) => {
      const next = state.future[state.future.length - 1];
      if (!next) return state;
      const current = snapshotFrom(state);
      return {
        ...state,
        ...next,
        selectedClipIds: [...next.selectedClipIds],
        selectedNoteIds: [...next.selectedNoteIds],
        future: state.future.slice(0, -1),
        past: current ? [...state.past, current] : state.past,
      };
    }),
  copySelection: () => set((state) => pushHistory(state, runCopySelection(state))),
  cutSelection: () => set((state) => pushHistory(state, runCutSelection(state))),
  pasteSelection: (pasteBarStart = 1) => set((state) => pushHistory(state, runPasteSelection(state, pasteBarStart))),
  duplicateSelection: () => set((state) => pushHistory(state, runDuplicateSelection(state))),
  deleteSelection: () => set((state) => pushHistory(state, runDeleteSelection(state))),
  selectAll: () => set((state) => pushHistory(state, runSelectAll(state))),
  clearEditSelection: () => set((state) => pushHistory(state, runClearSelection(state))),
  moveSelection: (axis, fine = false) => set((state) => pushHistory(state, runMoveSelection(state, axis, fine))),
  setZoomLevel: (zoomLevel) => set({ zoomLevel: clampZoom(zoomLevel) }),
  setGridSize: (gridSize) => set({ gridSize }),
  setTimelineScroll: (scroll) =>
    set((state) => ({
      timelineScrollX: scroll.x ?? state.timelineScrollX,
      timelineScrollY: scroll.y ?? state.timelineScrollY,
    })),
  setPianoRollScroll: (scroll) =>
    set((state) => ({
      pianoRollScrollX: scroll.x ?? state.pianoRollScrollX,
      pianoRollScrollY: scroll.y ?? state.pianoRollScrollY,
    })),
  setAiPanelOpen: (aiPanelOpen) => set({ aiPanelOpen }),
  setPianoRollOpen: (pianoRollOpen) =>
    set((state) => ({
      pianoRollOpen,
      editorFocus: pianoRollOpen ? state.editorFocus : "arrangement",
    })),
  setAiStatus: (aiStatus) => set({ aiStatus }),
  setAiError: (aiError) => set({ aiError }),
  setAiDraft: (aiDraft) => set({ aiDraft }),
  pushMessage: (message) =>
    set((state) => ({
      messages: [
        ...state.messages,
        {
          id: message.id ?? `${Date.now()}-${state.messages.length}`,
          role: message.role,
          content: message.content,
        },
      ],
    })),
  reset: () =>
    set({
      ...INITIAL_STATE,
      selectedClipIds: [],
      selectedNoteIds: [],
      messages: [],
    }),
}));
