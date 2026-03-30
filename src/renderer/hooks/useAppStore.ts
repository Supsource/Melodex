import { create } from 'zustand';

import { defaultInstrumentForTrackType } from '@common/audio';
import { hasPlayableContent } from '@common/playback';
import type {
  AIResponse,
  AppInfo,
  AudioPlaybackState,
  ChatMessage,
  ExportProjectResult,
  GenerationStage,
  MenuAction,
  MusicProject,
  Track,
  TrackType
} from '@common/types';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { audioEngine } from '@/services/audioEngine';
import { applyActionsToProject } from '../../services/projectComposer';

interface SaveOptions {
  silent?: boolean;
}

interface AppState {
  appInfo: AppInfo | null;
  audioState: AudioPlaybackState;
  currentProject: MusicProject | null;
  draft: string;
  generationStage: GenerationStage;
  isDirty: boolean;
  isExporting: boolean;
  isGenerating: boolean;
  isInitializing: boolean;
  isLoading: boolean;
  isSaving: boolean;
  lastAction: MenuAction | null;
  lastAIResponse: AIResponse | null;
  lastPrompt: string | null;
  messages: ChatMessage[];
  statusLine: string;
  initializeApp: () => Promise<void>;
  runProjectAction: (action: MenuAction) => Promise<void>;
  sendChatMessage: () => Promise<void>;
  regenerateLastPrompt: () => Promise<void>;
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
let hasExportProgressSubscription = false;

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
    instrumentId: defaultInstrumentForTrackType(type),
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
      registerHint: 'mid',
      mood: 'chill'
    }
  };
}

function describeActions(response: AIResponse): string {
  const actionSummary = response.actions
    .map((action) => `- ${action.type}: ${JSON.stringify(action.parameters)}`)
    .join('\n');

  return `${response.explanation}\n\nProvider: ${response.provider}\n\nApplied actions:\n${actionSummary}`;
}

async function reloadAudio(project: MusicProject | null): Promise<void> {
  if (!project) {
    audioEngine.dispose();
    return;
  }

  await audioEngine.loadProject(project);
}

async function ensureProject(): Promise<MusicProject> {
  const currentProject = useAppStore.getState().currentProject;

  if (currentProject) {
    return currentProject;
  }

  const newProjectResult = await getDesktopApi().project.newProject();

  if (!newProjectResult.success || newProjectResult.data === null) {
    throw new Error(newProjectResult.message);
  }

  return newProjectResult.data;
}

async function executePrompt(prompt: string): Promise<void> {
  const api = getDesktopApi();
  const nextMessages = [...useAppStore.getState().messages, createMessage('user', prompt)];

  useAppStore.setState({
    draft: '',
    messages: nextMessages,
    isGenerating: true,
    generationStage: 'interpreting',
    statusLine: 'Interpreting prompt...'
  });

  try {
    let project = await ensureProject();

    if (!useAppStore.getState().currentProject) {
      await useAppStore.getState().setCurrentProject(project);
    }

    const interpretation = await api.ai.interpretPrompt(prompt, project);

    if (!interpretation.success || interpretation.data === null) {
      throw new Error(interpretation.message);
    }

    useAppStore.setState({
      generationStage: 'applying',
      lastAIResponse: interpretation.data,
      lastPrompt: prompt,
      statusLine: 'Applying actions...'
    });

    const nextProject = applyActionsToProject(project, interpretation.data.actions);

    useAppStore.setState({
      generationStage: 'generating',
      statusLine: 'Generating MIDI clips...'
    });

    project = nextProject;

    useAppStore.setState({
      generationStage: 'loading_audio',
      statusLine: 'Loading audio preview...'
    });

    await useAppStore.getState().setCurrentProject(project);

    useAppStore.setState({
      isDirty: true,
      generationStage: 'ready',
      messages: [
        ...nextMessages,
        createMessage('assistant', describeActions(interpretation.data))
      ],
      statusLine: 'Playback ready.'
    });
  } catch (error) {
    useAppStore.setState({
      generationStage: 'error',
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
    useAppStore.setState({ isGenerating: false });
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  appInfo: null,
  audioState: {
    isReady: false,
    isPlaying: false,
    isInitializing: false,
    isLoadingVoices: false,
    engineMode: 'synth',
    currentPlayhead: 0,
    currentTimeSeconds: 0
  },
  currentProject: null,
  draft: '',
  generationStage: 'idle',
  isDirty: false,
  isExporting: false,
  isGenerating: false,
  isInitializing: false,
  isLoading: false,
  isSaving: false,
  lastAction: null,
  lastAIResponse: null,
  lastPrompt: null,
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

    if (!hasExportProgressSubscription) {
      hasExportProgressSubscription = true;
      getDesktopApi().project.onExportProgress((progress) => {
        set({
          statusLine: progress.message
        });
      });
    }

    try {
      const info = await getDesktopApi().app.getInfo();
      set({
        appInfo: info,
        statusLine: hasElectronBridge()
          ? 'Electron bridge connected.'
          : 'Browser fallback mode.'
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
      ...(action === 'project:export' ? { isExporting: true } : {}),
      statusLine: `Running ${action.replace('project:', '').replace('-', ' ')}...`
    });

    try {
      if (action === 'project:export') {
        const result = await api.project.exportProject(currentProject as MusicProject);

        if (result.success) {
          set({
            statusLine: result.message
          });

          if (result.data !== null) {
            const exportResult: ExportProjectResult = result.data;

            set((state) => ({
              messages: [
                ...state.messages,
                createMessage(
                  'assistant',
                  `Export complete.\n\n${exportResult.files.map((filePath) => `- ${filePath}`).join('\n')}`
                )
              ]
            }));
          }
        } else {
          set({
            statusLine: result.message
          });
        }

        return;
      }

      const result = action === 'project:new'
        ? await api.project.newProject()
        : action === 'project:open'
          ? await api.project.openProject()
          : await api.project.saveProject(currentProject as MusicProject);

      if (result.success && result.data !== null) {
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

    await executePrompt(draft);
  },
  async regenerateLastPrompt() {
    const lastPrompt = get().lastPrompt;

    if (!lastPrompt || get().isGenerating) {
      return;
    }

    await executePrompt(lastPrompt);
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

    if (
      project.id === nextProject.id &&
      project.bpm !== nextProject.bpm &&
      project.durationBars === nextProject.durationBars &&
      project.tracks === nextProject.tracks
    ) {
      audioEngine.setBPM(nextProject.bpm);
    }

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
    await audioEngine.init();
    const currentProject = get().currentProject;

    if (!get().audioState.isReady && currentProject) {
      await reloadAudio(currentProject);
    }

    if (get().audioState.isPlaying) {
      audioEngine.pause();
      set({ statusLine: 'Playback paused.' });
      return;
    }

    if (!hasPlayableContent(currentProject)) {
      set({
        statusLine: 'No clips to play yet. Generate music from the prompt or add MIDI content first.'
      });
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
