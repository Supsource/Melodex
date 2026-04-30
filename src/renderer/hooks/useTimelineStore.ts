import { create } from 'zustand';

import type { MidiClip, MidiNoteEvent } from '@common/types';

/**
 * Active edit tool inside the clip editor (piano roll & drum roll).
 * Mirrors a Logic Pro–style tool palette:
 *  - pointer: select / drag-move / drag-resize existing notes (default)
 *  - pencil:  click-drag to draw a new note of any length
 *  - eraser:  click / drag-over notes to delete them
 *  - marquee: drag a rectangle to multi-select
 */
export type EditorTool = 'pointer' | 'pencil' | 'eraser' | 'marquee';

export type GridSize = 1 | 0.5 | 0.25 | 0.125 | 0.0625;

export const GRID_SIZE_OPTIONS: { value: GridSize; label: string }[] = [
  { value: 1, label: '1 Bar' },
  { value: 0.5, label: '1/2 Bar' },
  { value: 0.25, label: '1/4 Bar' },
  { value: 0.125, label: '1/8 Bar' },
  { value: 0.0625, label: '1/16 Bar' },
];

/** Half-open bar range [startBar, endBar) for playback loop, 1-based bars. */
export type PlaybackLoopRegion = { startBar: number; endBar: number };

interface TimelineClipboard {
  clip: MidiClip;
  trackId: string;
}

interface TimelineState {
  selectedClipId: string | null;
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
  /** Active tool in the clip editor (piano / drum roll). */
  editorTool: EditorTool;
  /** In-editor copy/paste buffer of MidiNoteEvent (independent from timeline clip clipboard). */
  editorNoteClipboard: MidiNoteEvent[];
  setSelectedClip: (clipId: string | null, trackId?: string | null) => void;
  setClipboard: (clipboard: TimelineClipboard | null) => void;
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
  setFocusedSection: (sectionId: string | null) => void;
  setEditorTool: (tool: EditorTool) => void;
  setEditorNoteClipboard: (notes: MidiNoteEvent[]) => void;
}

export const useTimelineStore = create<TimelineState>((set) => ({
  selectedClipId: null,
  selectedTrackId: null,
  activeClipId: null,
  activeClipTrackId: null,
  clipboard: null,
  zoomLevel: 1.5,
  gridSize: 1,
  scrollX: 0,
  scrollY: 0,
  viewportWidth: 0,
  viewportHeight: 0,
  editorHeight: 280,
  playbackLoop: null,
  aiHighlightCutoffIso: null,
  lastAiEditAt: null,
  focusedSectionId: null,
  editorTool: 'pointer',
  editorNoteClipboard: [],
  setSelectedClip: (selectedClipId, selectedTrackId = null) => set({ selectedClipId, selectedTrackId }),
  setClipboard: (clipboard) => set({ clipboard }),
  setZoomLevel: (zoomLevel) => set({ zoomLevel }),
  setGridSize: (gridSize) => set({ gridSize }),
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
  setFocusedSection: (focusedSectionId) => set({ focusedSectionId }),
  setEditorTool: (editorTool) => set({ editorTool }),
  setEditorNoteClipboard: (editorNoteClipboard) => set({ editorNoteClipboard }),
}));
