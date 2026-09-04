import { create } from 'zustand';

import type { MusicalDragPayload } from '@common/musicalContext';

interface MusicalDragState {
  payload: MusicalDragPayload | null;
  setPayload: (payload: MusicalDragPayload | null) => void;
}

export const useMusicalDragStore = create<MusicalDragState>((set) => ({
  payload: null,
  setPayload: (payload) => set({ payload })
}));
