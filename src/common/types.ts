export const PROJECT_VERSION = '1.0' as const;

export const IPC_CHANNELS = {
  appGetInfo: 'app:get-info',
  projectNew: 'project:new',
  projectOpen: 'project:open',
  projectSave: 'project:save',
  projectExport: 'project:export',
  aiInterpretPrompt: 'ai:interpret-prompt',
  menuAction: 'menu:action',
  exportProgress: 'export:progress',
  exportRendererReady: 'export-renderer:ready',
  exportRendererStart: 'export-renderer:start',
  exportRendererProgress: 'export-renderer:progress',
  exportRendererComplete: 'export-renderer:complete',
  exportRendererError: 'export-renderer:error',
  exportWriteFile: 'export:write-file'
} as const;

export type MenuAction =
  | 'project:new'
  | 'project:open'
  | 'project:save'
  | 'project:export'
  | 'edit:undo'
  | 'edit:redo';

export type ChatRole = 'assistant' | 'user' | 'system';

export type TrackType =
  | 'drums'
  | 'percussion'
  | 'bass'
  | 'piano'
  | 'pads'
  | 'lead'
  | 'guitar'
  | 'synth'
  | 'strings'
  | 'ambient'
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
  | 'fallback_lead'
  | 'fallback_percussion'
  | 'fallback_strings'
  | 'fallback_guitar'
  | 'fallback_ambient'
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

/**
 * Lightweight step-grid shape embedded in the clip.
 * Mirrors PatternGrid from musicEngine/patternGrid.ts but is declared
 * inline here to avoid a circular dependency between common/types and musicEngine.
 */
export interface ClipStepEvent {
  id: string;
  step: number;
  pitch: number;
  velocity: number;
  durationSteps: number;
  label?: string;
}

export interface ClipPatternGrid {
  bars: number;
  stepsPerBar: number;
  events: ClipStepEvent[];
}

export interface MidiClip {
  id: string;
  section: ArrangementSection;
  barStart: number;
  barLength: number;
  pattern: string;
  notes: MidiNoteEvent[];
  updatedAt: string;
  /**
   * Editable step-grid representation.
   * When present, `notes` is derived from this grid.
   * When absent (legacy clip), `notes` is the source of truth.
   */
  stepGrid?: ClipPatternGrid;
}

export interface TrackMidiData {
  clips: MidiClip[];
  template?: 'lofi' | 'hiphop' | 'cinematic';
  noteDensity?: number;
  intensity?: number;
  drumComplexity?: number;
  registerHint?: 'low' | 'mid' | 'high';
  mood?: 'chill' | 'focused' | 'emotional' | 'energetic';
  harmonicStyle?: 'standard' | 'jazzy';
  chordProgression?: string[];
  drumPattern?: JsonValue;
  velocityProfile?: JsonValue;
  sections?: JsonValue;
  bassStyle?: string;
  padStyle?: string;
  chordStyle?: string;
  melodyIdea?: string;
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
  provider: 'anthropic' | 'gemini' | 'fallback';
  model?: string;
  warnings?: string[];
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

export type ExportMasterFormat = 'wav' | 'mp3';

export interface ExportProjectOptions {
  directory?: string;
  stems: boolean;
  master: boolean;
  masterFormat: ExportMasterFormat;
}

export interface ExportProjectResult {
  success: boolean;
  files: string[];
}

export interface ExportJobProgress {
  phase: 'preparing' | 'rendering_stems' | 'rendering_master' | 'encoding_mp3' | 'writing_files' | 'complete';
  message: string;
  progress?: number;
}

export interface ExportRendererRequest {
  jobId: string;
  project: MusicProject;
  options: ExportProjectOptions;
}

export interface ExportRendererProgressPayload {
  jobId: string;
  progress: ExportJobProgress;
}

export interface ExportRendererCompletePayload {
  jobId: string;
  result: ExportProjectResult;
}

export interface ExportWriteFileRequest {
  jobId: string;
  suggestedName: string;
  data: Uint8Array;
}

export interface DesktopBridge {
  app: {
    getInfo: () => Promise<AppInfo>;
  };
  project: {
    newProject: () => Promise<IpcResult<MusicProject | null>>;
    openProject: () => Promise<IpcResult<MusicProject | null>>;
    saveProject: (project: MusicProject) => Promise<IpcResult<MusicProject | null>>;
    exportProject: (
      project: MusicProject,
      options?: Partial<ExportProjectOptions>
    ) => Promise<IpcResult<ExportProjectResult | null>>;
    onExportProgress: (listener: (progress: ExportJobProgress) => void) => () => void;
  };
  ai: {
    interpretPrompt: (prompt: string, project?: MusicProject) => Promise<IpcResult<AIResponse | null>>;
  };
  menu: {
    onAction: (listener: (action: MenuAction) => void) => () => void;
  };
  exporter: {
    sendReady: () => void;
    onStart: (listener: (request: ExportRendererRequest) => void) => () => void;
    sendProgress: (payload: ExportRendererProgressPayload) => void;
    sendComplete: (payload: ExportRendererCompletePayload) => void;
    sendError: (jobId: string, message: string) => void;
    writeFile: (request: ExportWriteFileRequest) => Promise<string>;
  };
}

export type ElectronBridge = DesktopBridge;

declare global {
  interface Window {
    electron?: ElectronBridge;
  }
}

export {};
