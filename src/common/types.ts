export const PROJECT_VERSION = '1.0' as const;

export const IPC_CHANNELS = {
  appGetInfo: 'app:get-info',
  projectNew: 'project:new',
  projectOpen: 'project:open',
  projectSave: 'project:save',
  projectExportStems: 'project:export-stems',
  aiInterpretPrompt: 'ai:interpret-prompt',
  menuAction: 'menu:action'
} as const;

export type MenuAction =
  | 'project:new'
  | 'project:open'
  | 'project:save'
  | 'project:export-stems';

export type ChatRole = 'assistant' | 'user' | 'system';

export type TrackType =
  | 'drums'
  | 'bass'
  | 'piano'
  | 'synth'
  | 'strings'
  | 'vocals'
  | 'fx'
  | 'other';

export type ArrangementSection = 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro';

export type ActionType =
  | 'create_song'
  | 'add_instrument'
  | 'modify_section'
  | 'adjust_track'
  | 'change_tempo'
  | 'change_key';

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type AudioInstrumentId =
  | 'acoustic_grand_piano'
  | 'electric_bass_finger'
  | 'pad_2_warm'
  | 'string_ensemble_1'
  | 'acoustic_guitar_nylon'
  | 'electric_guitar_clean'
  | 'choir_aahs'
  | 'fx_4_atmosphere'
  | 'synth_drum'
  | 'fallback_drums'
  | 'fallback_bass'
  | 'fallback_piano'
  | 'fallback_pad'
  | 'fallback_strings'
  | 'fallback_vocals'
  | 'fallback_fx'
  | 'fallback_generic';

export type AudioEngineMode = 'soundfont' | 'synth' | 'mixed';

export interface MidiNoteEvent {
  id: string;
  pitch: string;
  midi: number;
  time: number;
  duration: number;
  velocity: number;
}

export interface MidiClip {
  id: string;
  section: ArrangementSection;
  barStart: number;
  barLength: number;
  pattern: string;
  notes: MidiNoteEvent[];
  updatedAt: string;
}

export interface TrackMidiData {
  clips: MidiClip[];
  template?: 'lofi' | 'hiphop' | 'cinematic';
  noteDensity?: number;
  intensity?: number;
  registerHint?: 'low' | 'mid' | 'high';
  mood?: 'chill' | 'focused' | 'emotional' | 'energetic';
}

export interface Track {
  id: string;
  name: string;
  type: TrackType;
  instrumentId?: AudioInstrumentId;
  color: string;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  midiData?: TrackMidiData;
  stemPath?: string;
}

export interface MusicProject {
  version: typeof PROJECT_VERSION;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  bpm: number;
  key: string;
  timeSignature: string;
  durationBars: number;
  tracks: Track[];
  metadata: Record<string, JsonValue>;
  filePath?: string;
}

export interface ProjectManifest {
  version: typeof PROJECT_VERSION;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  bpm: number;
  key: string;
  timeSignature: string;
  durationBars: number;
  tracks: Track[];
  metadata: Record<string, JsonValue>;
}

export interface MusicAction {
  type: ActionType;
  parameters: Record<string, JsonValue>;
  reasoning?: string;
}

export interface AIResponse {
  actions: MusicAction[];
  explanation: string;
  provider: 'anthropic' | 'fallback';
}

export interface AudioPlaybackState {
  isReady: boolean;
  isPlaying: boolean;
  isInitializing: boolean;
  isLoadingVoices: boolean;
  engineMode: AudioEngineMode;
  currentPlayhead: number;
  currentTimeSeconds: number;
  lastLoadedProjectId?: string;
  error?: string;
}

export type GenerationStage =
  | 'idle'
  | 'interpreting'
  | 'applying'
  | 'generating'
  | 'loading_audio'
  | 'ready'
  | 'error';

export interface IpcResult<T> {
  success: boolean;
  data: T;
  message: string;
  error?: string;
  cancelled?: boolean;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
}

export interface AppInfo {
  name: string;
  version: string;
  platform: NodeJS.Platform;
}

export interface DesktopBridge {
  app: {
    getInfo: () => Promise<AppInfo>;
  };
  project: {
    newProject: () => Promise<IpcResult<MusicProject | null>>;
    openProject: () => Promise<IpcResult<MusicProject | null>>;
    saveProject: (project: MusicProject) => Promise<IpcResult<MusicProject | null>>;
    exportStems: (project: MusicProject) => Promise<IpcResult<null>>;
    exportProject: (project: MusicProject) => Promise<IpcResult<null>>;
  };
  ai: {
    interpretPrompt: (prompt: string, project?: MusicProject) => Promise<IpcResult<AIResponse | null>>;
  };
  menu: {
    onAction: (listener: (action: MenuAction) => void) => () => void;
  };
}

export type ElectronBridge = DesktopBridge;

declare global {
  interface Window {
    electron?: ElectronBridge;
  }
}

export {};
