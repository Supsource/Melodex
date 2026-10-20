import { create } from 'zustand';

import type { MidiClip } from '@common/types';
import type { PatchChunk } from '../../core/contracts';

export interface TimelineGhostLayer {
  branchId: string;
  operationId: string;
  confidence: number;
  patchChunks: PatchChunk[];
}

/** Musical grid/snap resolution. `'off'` disables snapping. */
export type GridSize = 'off' | '1bar' | '1/2' | '1/4' | '1/8' | '1/16' | '1/32' | '1/16T' | '1/32T';

export type EditorTool = 'select' | 'draw' | 'erase' | 'split';

export const GRID_SIZE_OPTIONS: { value: GridSize; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: '1bar', label: '1 Bar' },
  { value: '1/2', label: '1/2' },
  { value: '1/4', label: '1/4' },
  { value: '1/8', label: '1/8' },
  { value: '1/16', label: '1/16' },
  { value: '1/32', label: '1/32' },
  { value: '1/16T', label: '1/16T' },
  { value: '1/32T', label: '1/32T' }
];
const GRID_SIZE_STORAGE_KEY = 'melodex-studio.timeline.grid-size.v2';
const GRID_SIZE_STORAGE_KEY_V1 = 'melodex-studio.timeline.grid-size.v1';
export const DEFAULT_GRID_SIZE: GridSize = '1/4';

function migrateLegacyGridSize(raw: string | null): GridSize | null {
  if (raw == null || raw === '') {
    return null;
  }
  const numeric: Record<string, GridSize> = {
    '1': '1bar',
    '0.5': '1/2',
    '0.25': '1/4',
    '0.125': '1/8',
    '0.0625': '1/16'
  };
  return numeric[raw] ?? null;
}

function readGridSize(): GridSize {
  if (typeof window === 'undefined') {
    return DEFAULT_GRID_SIZE;
  }

  try {
    const stored = window.localStorage.getItem(GRID_SIZE_STORAGE_KEY);
    const option = GRID_SIZE_OPTIONS.find((item) => item.value === stored);
    if (option) {
      return option.value;
    }
    const migrated = migrateLegacyGridSize(window.localStorage.getItem(GRID_SIZE_STORAGE_KEY_V1));
    return migrated ?? DEFAULT_GRID_SIZE;
  } catch {
    return DEFAULT_GRID_SIZE;
  }
}

/** Half-open bar range [startBar, endBar) for playback loop, 1-based bars. */
export type PlaybackLoopRegion = { startBar: number; endBar: number };

interface TimelineClipboardItem {
  clip: MidiClip;
  trackId: string;
}

interface TimelineClipboard {
  items: TimelineClipboardItem[];
}

interface TimelineState {
  selectedTrackId: string | null;
  activeClipId: string | null;
  activeClipTrackId: string | null;
  clipboard: TimelineClipboard | null;
  zoomLevel: number;
  gridSize: GridSize;
  scrollX: number;
  scrollY: number;
  viewportWidth: number;
  viewportHeight: number;
  editorHeight: number;
  playbackLoop: PlaybackLoopRegion | null;
  /** ISO time — clips with updatedAt strictly after AI apply started are “touched” */
  aiHighlightCutoffIso: string | null;
  /** Wall clock when AI edit finished; dims stale clips until TTL */
  lastAiEditAt: number | null;
  focusedSectionId: string | null;
  aiAffectedClipIds: string[];
  aiPitchFreezeByClipId: Record<string, { min: number; max: number }>;
  aiGhostLayers: TimelineGhostLayer[];
  activeGenerationBranchId: string;
  editorTool: EditorTool;
  editorDockOpen: boolean;
  setClipboard: (clipboard: TimelineClipboard | null) => void;
  setEditorTool: (editorTool: EditorTool) => void;
  setEditorDockOpen: (open: boolean) => void;
  setZoomLevel: (zoomLevel: number) => void;
  /** Latest request to bring a bar range into view. Playback position is untouched. */
  focusRequest: { startBar: number; endBar: number; nonce: number } | null;
  requestTimelineFocus: (startBar: number, endBar: number) => void;
  setGridSize: (gridSize: GridSize) => void;
  setViewport: (payload: { scrollX?: number; scrollY?: number; viewportWidth?: number; viewportHeight?: number }) => void;
  openClipEditor: (clipId: string, trackId: string) => void;
  closeClipEditor: () => void;
  /** Clear track/clip editor focus so arrangement playback is not clip-scoped. */
  clearArrangementFocus: () => void;
  setEditorHeight: (height: number) => void;
  setPlaybackLoop: (loop: PlaybackLoopRegion | null) => void;
  beginAiHighlight: () => void;
  endAiHighlight: () => void;
  clearAiHighlight: () => void;
  setAiGhostLayers: (layers: TimelineGhostLayer[]) => void;
  addAiGhostLayer: (layer: TimelineGhostLayer) => void;
  clearAiGhostLayers: () => void;
  setActiveGenerationBranch: (branchId: string) => void;
  setFocusedSection: (sectionId: string | null) => void;
  setAiAffectedClipIds: (clipIds: string[]) => void;
  setAiPitchFreezeByClipId: (ranges: Record<string, { min: number; max: number }>) => void;
  /** Selecting a track in the arrangement clears clip selection (DAW-style focus). */
  setSelectedTrack: (trackId: string | null) => void;
}

export const useTimelineStore = create<TimelineState>((set) => ({
  selectedTrackId: null,
  activeClipId: null,
  activeClipTrackId: null,
  clipboard: null,
  zoomLevel: 1.5,
  focusRequest: null,
  requestTimelineFocus: (startBar, endBar) =>
    set((s) => ({ focusRequest: { startBar, endBar, nonce: (s.focusRequest?.nonce ?? 0) + 1 } })),
  gridSize: readGridSize(),
  scrollX: 0,
  scrollY: 0,
  viewportWidth: 0,
  viewportHeight: 0,
  editorHeight: 280,
  playbackLoop: null,
  aiHighlightCutoffIso: null,
  lastAiEditAt: null,
  focusedSectionId: null,
  aiAffectedClipIds: [],
  aiPitchFreezeByClipId: {},
  aiGhostLayers: [],
  activeGenerationBranchId: 'main',
  editorTool: 'select',
  editorDockOpen: false,
  setClipboard: (clipboard) => set({ clipboard }),
  setEditorTool: (editorTool) => set({ editorTool }),
  setEditorDockOpen: (editorDockOpen) => set({ editorDockOpen }),
  setZoomLevel: (zoomLevel) => set({ zoomLevel }),
  setGridSize: (gridSize) => {
    try {
      window.localStorage.setItem(GRID_SIZE_STORAGE_KEY, String(gridSize));
    } catch {
      // Grid snap persistence is best-effort only.
    }
    set({ gridSize });
  },
  setViewport: (payload) =>
    set((state) => {
      const next = { ...state, ...payload };
      if (
        next.scrollX === state.scrollX &&
        next.scrollY === state.scrollY &&
        next.viewportWidth === state.viewportWidth &&
        next.viewportHeight === state.viewportHeight
      ) {
        return state;
      }
      return next;
    }),
  openClipEditor: (activeClipId, activeClipTrackId) =>
    set({
      activeClipId,
      activeClipTrackId,
      selectedTrackId: activeClipTrackId,
      editorDockOpen: true
    }),
  closeClipEditor: () => set({ activeClipId: null, activeClipTrackId: null, editorDockOpen: false }),
  clearArrangementFocus: () =>
    set({
      selectedTrackId: null,
      activeClipId: null,
      activeClipTrackId: null,
      editorDockOpen: false,
      focusedSectionId: null,
      aiHighlightCutoffIso: null,
      lastAiEditAt: null,
      aiAffectedClipIds: [],
      aiPitchFreezeByClipId: {},
      aiGhostLayers: []
    }),
  setEditorHeight: (editorHeight) => set({ editorHeight: Math.max(180, Math.min(520, editorHeight)) }),
  setPlaybackLoop: (playbackLoop) => set({ playbackLoop }),
  beginAiHighlight: () =>
    set({
      aiHighlightCutoffIso: new Date().toISOString(),
      lastAiEditAt: null
    }),
  endAiHighlight: () => set({ lastAiEditAt: Date.now() }),
  clearAiHighlight: () => set({
    aiHighlightCutoffIso: null,
    lastAiEditAt: null,
    aiAffectedClipIds: [],
    aiPitchFreezeByClipId: {}
  }),
  setAiGhostLayers: (aiGhostLayers) => set({ aiGhostLayers }),
  addAiGhostLayer: (layer) => set((state) => ({ aiGhostLayers: [...state.aiGhostLayers, layer] })),
  clearAiGhostLayers: () => set({ aiGhostLayers: [] }),
  setActiveGenerationBranch: (activeGenerationBranchId) => set({ activeGenerationBranchId }),
  setFocusedSection: (focusedSectionId) => set({ focusedSectionId }),
  setAiAffectedClipIds: (aiAffectedClipIds) => set({ aiAffectedClipIds }),
  setAiPitchFreezeByClipId: (aiPitchFreezeByClipId) => set({ aiPitchFreezeByClipId }),
  setSelectedTrack: (selectedTrackId) => set({ selectedTrackId }),
}));
