import { create } from 'zustand';

import type { MidiClip } from '@common/types';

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
  scrollX: number;
  scrollY: number;
  viewportWidth: number;
  viewportHeight: number;
  editorHeight: number;
  setSelectedClip: (clipId: string | null, trackId?: string | null) => void;
  setClipboard: (clipboard: TimelineClipboard | null) => void;
  setZoomLevel: (zoomLevel: number) => void;
  setViewport: (payload: { scrollX?: number; scrollY?: number; viewportWidth?: number; viewportHeight?: number }) => void;
  openClipEditor: (clipId: string, trackId: string) => void;
  closeClipEditor: () => void;
  setEditorHeight: (height: number) => void;
}

export const useTimelineStore = create<TimelineState>((set) => ({
  selectedClipId: null,
  selectedTrackId: null,
  activeClipId: null,
  activeClipTrackId: null,
  clipboard: null,
  zoomLevel: 1,
  scrollX: 0,
  scrollY: 0,
  viewportWidth: 0,
  viewportHeight: 0,
  editorHeight: 280,
  setSelectedClip: (selectedClipId, selectedTrackId = null) => set({ selectedClipId, selectedTrackId }),
  setClipboard: (clipboard) => set({ clipboard }),
  setZoomLevel: (zoomLevel) => set({ zoomLevel }),
  setViewport: (payload) => set((state) => ({ ...state, ...payload })),
  openClipEditor: (activeClipId, activeClipTrackId) => set({ activeClipId, activeClipTrackId }),
  closeClipEditor: () => set({ activeClipId: null, activeClipTrackId: null }),
  setEditorHeight: (editorHeight) => set({ editorHeight: Math.max(180, Math.min(520, editorHeight)) }),
}));
