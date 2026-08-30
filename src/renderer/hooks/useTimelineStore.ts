import { create } from 'zustand';

import type { MidiClip } from '@common/types';
import type { PatchChunk } from '../../core/contracts';

export interface TimelineGhostLayer {
  branchId: string;
  operationId: string;
  confidence: number;
  patchChunks: PatchChunk[];
}

export type GridSize = 1 | 0.5 | 0.25 | 0.125 | 0.0625;

export type EditorTool = 'select' | 'draw' | 'erase' | 'split';

export const GRID_SIZE_OPTIONS: { value: GridSize; label: string }[] = [
  { value: 1, label: '1 Bar' },
  { value: 0.5, label: '1/2 Bar' },
  { value: 0.25, label: '1/4 Bar' },
  { value: 0.125, label: '1/8 Bar' },
  { value: 0.0625, label: '1/16 Bar' },
];
const GRID_SIZE_STORAGE_KEY = 'melodex-studio.timeline.grid-size.v1';

function readGridSize(): GridSize {
  if (typeof window === 'undefined') {
    return 0.25;
  }

  try {
    const value = Number(window.localStorage.getItem(GRID_SIZE_STORAGE_KEY));
    const option = GRID_SIZE_OPTIONS.find((item) => item.value === value);
    return option?.value ?? 0.25;
  } catch {
    return 0.25;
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
  aiGhostLayers: TimelineGhostLayer[];
  activeGenerationBranchId: string;
  editorTool: EditorTool;
  setClipboard: (clipboard: TimelineClipboard | null) => void;
  setEditorTool: (editorTool: EditorTool) => void;
  setZoomLevel: (zoomLevel: number) => void;
  setGridSize: (gridSize: GridSize) => void;
  setViewport: (payload: { scrollX?: number; scrollY?: number; viewportWidth?: number; viewportHeight?: number }) => void;
  openClipEditor: (clipId: string, trackId: string) => void;
  closeClipEditor: () => void;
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
  /** Selecting a track in the arrangement clears clip selection (DAW-style focus). */
  setSelectedTrack: (trackId: string | null) => void;
}

export const useTimelineStore = create<TimelineState>((set) => ({
  selectedTrackId: null,
  activeClipId: null,
  activeClipTrackId: null,
  clipboard: null,
  zoomLevel: 1.5,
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
  aiGhostLayers: [],
  activeGenerationBranchId: 'main',
  editorTool: 'select',
  setClipboard: (clipboard) => set({ clipboard }),
  setEditorTool: (editorTool) => set({ editorTool }),
  setZoomLevel: (zoomLevel) => set({ zoomLevel }),
  setGridSize: (gridSize) => {
    try {
      window.localStorage.setItem(GRID_SIZE_STORAGE_KEY, String(gridSize));
    } catch {
      // Grid snap persistence is best-effort only.
    }
    set({ gridSize });
  },
  setViewport: (payload) => set((state) => ({ ...state, ...payload })),
  openClipEditor: (activeClipId, activeClipTrackId) => set({ activeClipId, activeClipTrackId }),
  closeClipEditor: () => set({ activeClipId: null, activeClipTrackId: null }),
  setEditorHeight: (editorHeight) => set({ editorHeight: Math.max(180, Math.min(520, editorHeight)) }),
  setPlaybackLoop: (playbackLoop) => set({ playbackLoop }),
  beginAiHighlight: () =>
    set({
      aiHighlightCutoffIso: new Date().toISOString(),
      lastAiEditAt: null
    }),
  endAiHighlight: () => set({ lastAiEditAt: Date.now() }),
  clearAiHighlight: () => set({ aiHighlightCutoffIso: null, lastAiEditAt: null }),
  setAiGhostLayers: (aiGhostLayers) => set({ aiGhostLayers }),
  addAiGhostLayer: (layer) => set((state) => ({ aiGhostLayers: [...state.aiGhostLayers, layer] })),
  clearAiGhostLayers: () => set({ aiGhostLayers: [] }),
  setActiveGenerationBranch: (activeGenerationBranchId) => set({ activeGenerationBranchId }),
  setFocusedSection: (focusedSectionId) => set({ focusedSectionId }),
  setSelectedTrack: (selectedTrackId) => set({ selectedTrackId }),
}));
