"use client";

import { create } from "zustand";

import { getTrackClips } from "../../../src/common/tracks";
import type { MusicProject } from "../../../src/common/types";

import { clampZoom, type GridSize } from "../daw/math/timeline-math";

export type ChatRole = "user" | "assistant";

export type PlaygroundChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
};

export type AiStatus = "idle" | "generating" | "editing" | "error";

type ProjectState = {
  project: MusicProject | null;
  selectedTrackId: string | null;
  selectedClipId: string | null;
  selectedClipIds: string[];
  selectedNoteIds: string[];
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

export const useProjectStore = create<ProjectStore>((set) => ({
  ...INITIAL_STATE,
  setProject: (project) => {
    const trackId = project?.tracks[0]?.id ?? null;
    const clipId = project && trackId ? firstMidiClipId(project, trackId) : null;
    set({
      project,
      selectedTrackId: trackId,
      selectedClipId: clipId,
      selectedClipIds: clipId ? [clipId] : [],
      selectedNoteIds: [],
      aiError: null,
    });
  },
  patchProject: (project) => set({ project }),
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
  setPianoRollOpen: (pianoRollOpen) => set({ pianoRollOpen }),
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
