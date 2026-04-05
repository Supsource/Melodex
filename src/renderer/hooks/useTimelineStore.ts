import { create } from 'zustand';

import type { MidiClip } from '@common/types';

interface TimelineClipboard {
  clip: MidiClip;
  trackId: string;
}

interface TimelineState {
  selectedClipId: string | null;
  selectedTrackId: string | null;
  clipboard: TimelineClipboard | null;
  zoomLevel: number;
  setSelectedClip: (clipId: string | null, trackId?: string | null) => void;
  setClipboard: (clipboard: TimelineClipboard | null) => void;
  setZoomLevel: (zoomLevel: number) => void;
}

export const useTimelineStore = create<TimelineState>((set) => ({
  selectedClipId: null,
  selectedTrackId: null,
  clipboard: null,
  zoomLevel: 1,
  setSelectedClip: (selectedClipId, selectedTrackId = null) => set({ selectedClipId, selectedTrackId }),
  setClipboard: (clipboard) => set({ clipboard }),
  setZoomLevel: (zoomLevel) => set({ zoomLevel }),
}));
