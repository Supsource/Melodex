import { create } from 'zustand';

import type {
  AIResponse,
  AppInfo,
  AudioPlaybackState,
  ChatMessage,
  MenuAction,
  MusicProject,
  Track,
  TrackType
} from '@common/types';
import { getDesktopApi } from '@/lib/ipc';
import { audioEngine } from '@/services/audioEngine';
import { applyActionsToProject } from '../../services/projectComposer';

interface SaveOptions {
  silent?: boolean;
}

interface AppState {
  appInfo: AppInfo | null;
  audioState: AudioPlaybackState;
  draft: string;
  currentProject: MusicProject | null;
  isDirty: boolean;
  isExporting: boolean;
  isGenerating: boolean;
  isInitializing: boolean;
  isLoading: boolean;
  isSaving: boolean;
  lastAction: MenuAction | null;
  lastAIResponse: AIResponse | null;
  messages: ChatMessage[];
  statusLine: string;
  initializeApp: () => Promise<void>;
  runProjectAction: (action: MenuAction) => Promise<void>;
  sendChatMessage: () => Promise<void>;
  setDraft: (value: string) => void;
  setCurrentProject: (project: MusicProject | null) => Promise<void>;
  updateProject: (updater: (project: MusicProject) => MusicProject) => Promise<void>;
  addTrack: (type?: TrackType) => Promise<void>;
  removeTrack: (trackId: string) => Promise<void>;
  updateTrack: (trackId: string, updater: (track: Track) => Track) => Promise<void>;
  markProjectDirty: () => void;
  clearDirty: () => void;
  saveCurrentProject: (options?: SaveOptions) => Promise<boolean>;
  togglePlayback: () => Promise<void>;
  stopPlayback: () => void;
  seekPlayback: (bar: number) => void;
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
      'Welcome to AI Music OS\nDescribe the music you want to create...\n\nThe prompt loop can now turn ideas into structured actions, generated clips, and playable audio.',
    createdAt: new Date().toISOString()
  }
];

let hasAudioSubscription = false;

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
    midiData: {
      clips: [],
      template: 'lofi',
      noteDensity: 0.58,
      intensity: 0.72,
      registerHint: 'mid'
    }
  };
}

function describeActions(response: AIResponse): string {
  const actionSummary = response.actions
    .map((action) => `- ${action.type}: ${JSON.stringify(action.parameters)}`)
    .join('\n');

  return `${response.explanation}\n\nApplied actions:\n${actionSummary}`;
}

async function reloadAudio(project: MusicProject | null): Promise<void> {
  if (!project) {
    audioEngine.dispose();
    return;
  }

  await audioEngine.loadProjectToAudio(project);
}

export const useAppStore = create<AppState>((set, get) => ({
  appInfo: null,
  audioState: {
    isReady: false,
    isPlaying: false,
    currentPlayhead: 0
  },
  draft: '',
  currentProject: null,
  isDirty: false,
  isExporting: false,
  isGenerating: false,
  isInitializing: false,
  isLoading: false,
  isSaving: false,
  lastAction: null,
  lastAIResponse: null,
  messages: INITIAL_MESSAGES,
  statusLine: 'Ready for the first prompt.',
  async initializeApp() {
    set({ isInitializing: true });

    if (!hasAudioSubscription) {
      hasAudioSubscription = true;
      audioEngine.subscribe((audioState) => {
        set({ audioState });
      });
    }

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
          await get().setCurrentProject(result.data);
          set({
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
              `Fresh canvas ready. ${result.data.tracks.length} default tracks are loaded at ${result.data.bpm} BPM in ${result.data.key}. Prompt the copilot to generate the first loop.`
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

    const api = getDesktopApi();
    let project = get().currentProject;
    const nextMessages = [...get().messages, createMessage('user', draft)];

    set({
      draft: '',
      messages: nextMessages,
      isGenerating: true,
      statusLine: 'Interpreting prompt...'
    });

    try {
      if (!project) {
        const newProjectResult = await api.project.newProject();

        if (!newProjectResult.success || newProjectResult.data === null) {
          throw new Error(newProjectResult.message);
        }

        project = newProjectResult.data;
        await get().setCurrentProject(project);
      }

      const interpretation = await api.ai.interpretPrompt(draft, project);

      if (!interpretation.success || interpretation.data === null) {
        throw new Error(interpretation.message);
      }

      set({
        lastAIResponse: interpretation.data,
        statusLine: 'Generating arrangement...'
      });

      const nextProject = applyActionsToProject(project, interpretation.data.actions);

      set({
        statusLine: 'Loading audio preview...'
      });

      await get().setCurrentProject(nextProject);

      set({
        isDirty: true,
        messages: [
          ...nextMessages,
          createMessage('assistant', describeActions(interpretation.data))
        ],
        statusLine: 'Playback ready.'
      });
    } catch (error) {
      set({
        messages: [
          ...nextMessages,
          createMessage(
            'assistant',
            `I hit a problem while generating that idea.\n\n${error instanceof Error ? error.message : 'Unknown error.'}`
          )
        ],
        statusLine: error instanceof Error ? error.message : 'Unable to generate music right now.'
      });
    } finally {
      set({ isGenerating: false });
    }
  },
  setDraft(value) {
    set({ draft: value });
  },
  async setCurrentProject(project) {
    set({
      currentProject: project
    });
    await reloadAudio(project);
  },
  async updateProject(updater) {
    const project = get().currentProject;

    if (!project) {
      return;
    }

    const nextProject = {
      ...updater(project),
      updatedAt: new Date().toISOString()
    };

    set({
      currentProject: nextProject,
      isDirty: true,
      statusLine: 'Project updated.'
    });

    await reloadAudio(nextProject);
  },
  async addTrack(type = 'other') {
    await get().updateProject((project) => ({
      ...project,
      tracks: [...project.tracks, createTrack(type)]
    }));
  },
  async removeTrack(trackId) {
    await get().updateProject((project) => ({
      ...project,
      tracks: project.tracks.filter((track) => track.id !== trackId)
    }));
  },
  async updateTrack(trackId, updater) {
    await get().updateProject((project) => ({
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
        await get().setCurrentProject(result.data);
        set({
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
  async togglePlayback() {
    if (!get().audioState.isReady && get().currentProject) {
      await reloadAudio(get().currentProject);
    }

    if (get().audioState.isPlaying) {
      audioEngine.pause();
      set({ statusLine: 'Playback paused.' });
      return;
    }

    await audioEngine.play();
    set({ statusLine: 'Playback started.' });
  },
  stopPlayback() {
    audioEngine.stop();
    set({ statusLine: 'Playback stopped.' });
  },
  seekPlayback(bar) {
    audioEngine.seek(bar);
  },
  subscribeToMenu() {
    return getDesktopApi().menu.onAction((action) => {
      void get().runProjectAction(action);
    });
  }
}));
