import { create } from 'zustand';
import type { AudioImportResult, MusicProject, RemixProgressEvent, RemixAnalysisStage } from '@common/types';
import { importAudioFile } from './audioImportService';
import { useAppStore } from '../../hooks/useAppStore';
import { getDesktopApi } from '../../lib/ipc';

interface AudioImportState {
  isImporting: boolean;
  remixStage: RemixAnalysisStage | null;
  remixMessage: string;
  remixProgress: number | null;
  lastImportedFile: AudioImportResult | null;
  importError: string | null;
  unsubscribeRemixProgress: (() => void) | null;
}

interface AudioImportActions {
  importAudio: () => Promise<AudioImportResult | null>;
  setRemixProgress: (event: RemixProgressEvent) => void;
  subscribeToRemixProgress: () => void;
  clearError: () => void;
  reset: () => void;
}

type AudioImportStore = AudioImportState & AudioImportActions;

const initialState: AudioImportState = {
  isImporting: false,
  remixStage: null,
  remixMessage: '',
  remixProgress: null,
  lastImportedFile: null,
  importError: null,
  unsubscribeRemixProgress: null
};

export const useAudioImportStore = create<AudioImportStore>((set, get) => ({
  ...initialState,

  importAudio: async () => {
    set({ isImporting: true, importError: null });
    const adoption = useAppStore.getState().captureProjectOperation('project-adoption');
    const importId = crypto.randomUUID().slice(0, 8);
    console.log(`[${Date.now()}] [AudioImport] Starting importAudio`, { importId });

    try {
      const result = await importAudioFile();

      if (result.success && result.data) {
        const filePath = result.data.filePath;
        console.log(`[${Date.now()}] [AudioImport] File imported successfully:`, { importId, filePath });

        set({ lastImportedFile: result.data });
        get().subscribeToRemixProgress();

        const api = getDesktopApi();

        if (!api.audio) {
          set({ importError: 'Audio API not available', isImporting: false });
          return null;
        }

        console.log(`[${Date.now()}] [AudioImport] About to call remix pipeline...`, { importId });
        const project = await api.audio.startRemixAnalysis(result.data);
        console.log(`[${Date.now()}] [AudioImport] Remix pipeline returned:`, { importId, projectId: project?.id, tracks: project?.tracks?.length ?? 0 });
        
        if (!project || !project.tracks) {
          console.error(`[${Date.now()}] [AudioImport] Remix pipeline returned invalid project:`, { importId, project });
          set({ importError: 'Remix pipeline failed to generate a valid project', isImporting: false });
          return null;
        }

        console.log(`[${Date.now()}] [AudioImport] Committing imported project`, { importId, projectId: project.id });
        try {
          const committed = adoption
            ? useAppStore.getState().commitPreparedAdoption(project, adoption.token)
            : useAppStore.getState().currentProject === null
              ? useAppStore.getState().commitImmediateProject(project)
              : null;
          if (!committed) {
            throw new Error('The active project changed while audio was being imported.');
          }
          console.log(`[${Date.now()}] [AudioImport] Imported project committed`, { importId });
        } catch (error) {
          console.error(`[${Date.now()}] [AudioImport] project commit error:`, error);
          set({ importError: `Failed to load project: ${error instanceof Error ? error.message : 'Unknown error'}`, isImporting: false });
          return null;
        }

        set({ isImporting: false });
        return result.data;
      }

      if (result.cancelled) {
        console.log(`[${Date.now()}] [AudioImport] Import cancelled`, { importId });
        set({ isImporting: false });
        return null;
      }

      console.log(`[${Date.now()}] [AudioImport] Import failed:`, { importId, error: result.error ?? result.message });
      set({ importError: result.error ?? result.message, isImporting: false });
      return null;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to import audio file.';
      console.error(`[${Date.now()}] [AudioImport] Error:`, { importId, message });
      set({ importError: message, isImporting: false });
      return null;
    }
  },

  setRemixProgress: (event: RemixProgressEvent) => {
    set({
      remixStage: event.stage,
      remixMessage: event.message,
      remixProgress: event.progress ?? null
    });
  },

  subscribeToRemixProgress: () => {
    const current = get();
    if (current.unsubscribeRemixProgress) {
      current.unsubscribeRemixProgress();
    }

    const api = getDesktopApi();

    if (!api.audio) {
      return;
    }

    const unsubscribe = api.audio.onRemixProgress((event: RemixProgressEvent) => {
      get().setRemixProgress(event);
    });

    set({ unsubscribeRemixProgress: unsubscribe });
  },

  clearError: () => {
    set({ importError: null });
  },

  reset: () => {
    const current = get();
    if (current.unsubscribeRemixProgress) {
      current.unsubscribeRemixProgress();
    }
    set(initialState);
  }
}));
