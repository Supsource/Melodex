import { create } from 'zustand';

import type { AppInfo, ChatMessage, MenuAction, MusicProject, Track, TrackType } from '@common/types';
import { getDesktopApi } from '@/lib/ipc';

interface SaveOptions {
  silent?: boolean;
}

interface AppState {
  appInfo: AppInfo | null;
  draft: string;
  currentProject: MusicProject | null;
  isDirty: boolean;
  isExporting: boolean;
  isInitializing: boolean;
  isLoading: boolean;
  isSaving: boolean;
  lastAction: MenuAction | null;
  messages: ChatMessage[];
  statusLine: string;
  initializeApp: () => Promise<void>;
  runProjectAction: (action: MenuAction) => Promise<void>;
  sendChatMessage: () => Promise<void>;
  setDraft: (value: string) => void;
  setCurrentProject: (project: MusicProject | null) => void;
  updateProject: (updater: (project: MusicProject) => MusicProject) => void;
  addTrack: (type?: TrackType) => void;
  removeTrack: (trackId: string) => void;
  updateTrack: (trackId: string, updater: (track: Track) => Track) => void;
  markProjectDirty: () => void;
  clearDirty: () => void;
  saveCurrentProject: (options?: SaveOptions) => Promise<boolean>;
  subscribeToMenu: () => () => void;
}

const DEFAULT_TRACK_COLORS: Record<TrackType, string> = {
  drums: '#ff7a59',
  bass: '#58d5ff',
  piano: '#ffd166',
  synth: '#b785ff',
  strings: '#7fe7c4',
  vocals: '#ff9ecf',
  fx: '#45d483',
  other: '#9aa3b2'
};

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'assistant-welcome',
    role: 'assistant',
    content:
      'Welcome to AI Music OS\nDescribe the music you want to create...\n\nYour real project structure now lives behind the shell, so the next layer can attach generation, arrangement edits, and export flows to actual project data.',
    createdAt: new Date().toISOString()
  }
];

function createMessage(role: ChatMessage['role'], content: string): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString()
  };
}

function createTrack(type: TrackType = 'other'): Track {
  const names: Record<TrackType, string> = {
    drums: 'Drums',
    bass: 'Bass',
    piano: 'Piano',
    synth: 'Synth',
    strings: 'Strings',
    vocals: 'Vocals',
    fx: 'FX',
    other: 'Track'
  };

  return {
    id: crypto.randomUUID(),
    name: names[type],
    type,
    color: DEFAULT_TRACK_COLORS[type],
    volume: type === 'fx' ? -10 : -6,
    pan: 0,
    muted: false,
    solo: false,
    midiData: []
  };
}

function applyProjectUpdate(
  project: MusicProject,
  updater: (project: MusicProject) => MusicProject
): MusicProject {
  return {
    ...updater(project),
    updatedAt: new Date().toISOString()
  };
}

export const useAppStore = create<AppState>((set, get) => ({
  appInfo: null,
  draft: '',
  currentProject: null,
  isDirty: false,
  isExporting: false,
  isInitializing: false,
  isLoading: false,
  isSaving: false,
  lastAction: null,
  messages: INITIAL_MESSAGES,
  statusLine: 'Ready for the first prompt.',
  async initializeApp() {
    set({ isInitializing: true });

    try {
      const info = await getDesktopApi().app.getInfo();
      set({
        appInfo: info,
        statusLine: `${info.name} is ready on ${info.platform}.`
      });
    } finally {
      set({ isInitializing: false });
    }
  },
  async runProjectAction(action) {
    const api = getDesktopApi();
    const currentProject = get().currentProject;

    set({
      lastAction: action,
      ...(action === 'project:open' ? { isLoading: true } : {}),
      ...(action === 'project:save' ? { isSaving: true } : {}),
      ...(action === 'project:export-stems' ? { isExporting: true } : {}),
      statusLine: `Running ${action.replace('project:', '').replace('-', ' ')}...`
    });

    try {
      const result =
        action === 'project:new'
          ? await api.project.newProject()
          : action === 'project:open'
            ? await api.project.openProject()
            : action === 'project:save'
              ? await api.project.saveProject(currentProject as MusicProject)
              : await api.project.exportStems(currentProject as MusicProject);

      if (result.success) {
        if (action !== 'project:export-stems' && result.data !== null) {
          set({
            currentProject: result.data,
            isDirty: false,
            statusLine: result.message
          });
        } else {
          set({
            statusLine: result.message
          });
        }
      } else {
        set({
          statusLine: result.message
        });
      }

      if (action === 'project:new' && result.success && result.data !== null) {
        set({
          messages: [
            ...INITIAL_MESSAGES,
            createMessage(
              'assistant',
              `Fresh canvas ready. ${result.data.tracks.length} default tracks are loaded at ${result.data.bpm} BPM in ${result.data.key}. Start with a prompt to sketch the arrangement.`
            )
          ],
          draft: ''
        });
      }
    } catch (error) {
      set({
        statusLine: error instanceof Error ? error.message : 'Unexpected desktop bridge error.'
      });
    } finally {
      set({
        isExporting: false,
        isLoading: false,
        isSaving: false
      });
    }
  },
  async sendChatMessage() {
    const draft = get().draft.trim();

    if (draft.length === 0) {
      return;
    }

    const currentProject = get().currentProject;
    const nextMessages = [...get().messages, createMessage('user', draft)];

    set({
      draft: '',
      messages: nextMessages,
      statusLine: currentProject
        ? `Prompt staged with ${currentProject.tracks.length} tracks of project context.`
        : 'Prompt staged in chat. Create a project to attach composition context.'
    });

    window.setTimeout(() => {
      set({
        messages: [
          ...nextMessages,
          createMessage(
            'assistant',
            currentProject
              ? `Prompt captured for "${currentProject.name}".\n\nThe project manager is live, so the next layer can interpret this against ${currentProject.tracks.length} real tracks and timeline metadata.`
              : `Prompt captured: "${draft}"\n\nThe project manager is now ready. Create or open a project and the next layer can apply structured actions to real track data.`
          )
        ]
      });
    }, 220);
  },
  setDraft(value) {
    set({ draft: value });
  },
  setCurrentProject(project) {
    set({
      currentProject: project,
      isDirty: false
    });
  },
  updateProject(updater) {
    const project = get().currentProject;

    if (!project) {
      return;
    }

    set({
      currentProject: applyProjectUpdate(project, updater),
      isDirty: true,
      statusLine: 'Project updated.'
    });
  },
  addTrack(type = 'other') {
    get().updateProject((project) => ({
      ...project,
      tracks: [...project.tracks, createTrack(type)]
    }));
  },
  removeTrack(trackId) {
    get().updateProject((project) => ({
      ...project,
      tracks: project.tracks.filter((track) => track.id !== trackId)
    }));
  },
  updateTrack(trackId, updater) {
    get().updateProject((project) => ({
      ...project,
      tracks: project.tracks.map((track) => (track.id === trackId ? updater(track) : track))
    }));
  },
  markProjectDirty() {
    set({ isDirty: true });
  },
  clearDirty() {
    set({ isDirty: false });
  },
  async saveCurrentProject(options) {
    const project = get().currentProject;

    if (!project) {
      return false;
    }

    set({
      isSaving: true,
      statusLine: options?.silent ? 'Autosaving project...' : 'Saving project...'
    });

    try {
      const result = await getDesktopApi().project.saveProject(project);

      if (result.success && result.data !== null) {
        set({
          currentProject: result.data,
          isDirty: false,
          statusLine: options?.silent ? 'Autosave complete.' : result.message
        });

        return true;
      }

      set({
        statusLine: result.message
      });

      return false;
    } catch (error) {
      set({
        statusLine: error instanceof Error ? error.message : 'Unable to save the current project.'
      });

      return false;
    } finally {
      set({ isSaving: false });
    }
  },
  subscribeToMenu() {
    return getDesktopApi().menu.onAction((action) => {
      void get().runProjectAction(action);
    });
  }
}));
