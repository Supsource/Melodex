import { create } from 'zustand';

import type { UpdateStatus } from '@common/types';
import { getDesktopApi } from '@/lib/ipc';

interface UpdateStoreState {
  status: UpdateStatus;
  dismissedVersion: string | null;
  bind: () => () => void;
  dismiss: () => void;
  download: () => void;
  install: () => void;
}

export const useUpdateStore = create<UpdateStoreState>((set, get) => ({
  status: { status: 'idle' },
  dismissedVersion: null,
  bind() {
    const api = getDesktopApi();
    void api.updater.getStatus().then((status) => {
      set({ status });
    });
    return api.updater.onStatus((status) => {
      set({ status });
    });
  },
  dismiss() {
    const { status } = get();
    if (status.status === 'available' || status.status === 'downloading' || status.status === 'downloaded') {
      set({ dismissedVersion: status.version });
    }
  },
  download() {
    void getDesktopApi().updater.download();
  },
  install() {
    void getDesktopApi().updater.install();
  }
}));
