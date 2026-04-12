import { create } from 'zustand';

import type { MidiClip } from '@common/types';

export type GridSize = 1 | 0.5 | 0.25 | 0.125 | 0.0625;

export const GRID_SIZE_OPTIONS: { value: GridSize; label: string }[] = [
  { value: 1, label: '1 Bar' },
  { value: 0.5, label: '1/2 Bar' },
  { value: 0.25, label: '1/4 Bar' },
  { value: 0.125, label: '1/8 Bar' },
  { value: 0.0625, label: '1/16 Bar' },
];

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
  loopEnabled: boolean;
  loopStart: number;
  loopEnd: number;
  setSelectedClip: (clipId: string | null, trackId?: string | null) => void;
  setClipboard: (clipboard: TimelineClipboard | null) => void;
  setZoomLevel: (zoomLevel: number) => void;
  setGridSize: (gridSize: GridSize) => void;
  setViewport: (payload: { scrollX?: number; scrollY?: number; viewportWidth?: number; viewportHeight?: number }) => void;
  openClipEditor: (clipId: string, trackId: string) => void;
  closeClipEditor: () => void;
  setEditorHeight: (height: number) => void;
  setLoop: (enabled: boolean) => void;
  setLoopRegion: (start: number, end: number) => void;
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
  loopEnabled: false,
  loopStart: 1,
  loopEnd: 9,
  setSelectedClip: (selectedClipId, selectedTrackId = null) => set({ selectedClipId, selectedTrackId }),
  setClipboard: (clipboard) => set({ clipboard }),
  setZoomLevel: (zoomLevel) => set({ zoomLevel }),
  setGridSize: (gridSize) => set({ gridSize }),
  setViewport: (payload) => set((state) => ({ ...state, ...payload })),
  openClipEditor: (activeClipId, activeClipTrackId) => set({ activeClipId, activeClipTrackId }),
  closeClipEditor: () => set({ activeClipId: null, activeClipTrackId: null }),
  setEditorHeight: (editorHeight) => set({ editorHeight: Math.max(180, Math.min(520, editorHeight)) }),
  setLoop: (loopEnabled) => set({ loopEnabled }),
  setLoopRegion: (loopStart, loopEnd) => set({ loopStart: Math.max(1, loopStart), loopEnd: Math.max(loopStart + 1, loopEnd) }),
}));
