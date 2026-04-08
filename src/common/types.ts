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
  | 'kick'
  | 'snare'
  | 'hihat'
  | 'clap'
  | 'percussion'
  | 'bass'
  | 'sub_bass'
  | 'synth_bass'
  | 'piano'
  | 'electric_piano'
  | 'organ'
  | 'guitar'
  | 'acoustic_guitar'
  | 'electric_guitar'
  | 'strings'
  | 'violin'
  | 'cello'
  | 'pads'
  | 'ambient_pad'
  | 'choir_pad'
  | 'lead'
  | 'synth_lead'
  | 'pluck'
  | 'fx'
  | 'riser'
  | 'impact'
  | 'noise'
  | 'drums'
  | 'synth'
  | 'ambient'
  | 'vocals'
  | 'other';

export type CoreStyle = 'lofi' | 'hiphop' | 'cinematic';
export type MusicStyle = CoreStyle | 'bollywood' | 'edm' | 'jazz' | 'rock' | 'ambient' | 'world';

export type ArrangementSection = 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro';

export type ActionType =
  | 'create_song'
  | 'add_instrument'
  | 'add_section'
  | 'duplicate_section'
  | 'extend_section'
  | 'delete_section'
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
  | 'fallback_generic'
  | 'vinylKit'
  | 'dustyDrums'
  | 'lofiBreakbeat'
  | 'lofiSubBass'
  | 'warmTapeBass'
  | 'rhodes'
  | 'detunedPiano'
  | 'feltPiano'
  | 'warmPad'
  | 'analogPad'
  | 'tapePad'
  | 'jazzGuitar'
  | 'lofiBell'
  | 'softLead'
  | 'vinylNoise'
  | 'tapeHiss'
  | 'rainAmbience'
  | 'tabla'
  | 'dholak'
  | 'mridangam'
  | 'ghatam'
  | 'kanjira'
  | 'bollywoodStrings'
  | 'indianViolin'
  | 'sarangi'
  | 'tanpura'
  | 'bansuriFlute'
  | 'shehnai'
  | 'sitar'
  | 'santoor'
  | 'acousticBollywoodGuitar'
  | 'harmonium'
  | 'cinematicDrums'
  | 'epicTaikos'
  | 'hybridDrums'
  | 'lowStrings'
  | 'highStrings'
  | 'stringEnsemble'
  | 'stringStaccato'
  | 'cinematicBrass'
  | 'hornEnsemble'
  | 'maleChoir'
  | 'femaleChoir'
  | 'darkPad'
  | 'atmosPad'
  | 'evolvingPad'
  | 'impactBoom'
  | 'riser'
  | 'reverseHit'
  | 'trapKit'
  | 'boomBapKit'
  | '808Drums'
  | '808Bass'
  | 'distortedSub'
  | 'slideBass'
  | 'trapLead'
  | 'bellLead'
  | 'squareLead'
  | 'hiphopKeys'
  | 'darkTrapPad'
  | 'vintagePad'
  | 'edmKick'
  | 'houseKit'
  | 'bigRoomKit'
  | 'futureBass'
  | 'sawBass'
  | 'reeseBass'
  | 'supersawLead'
  | 'pluckyLead'
  | 'festivalLead'
  | 'sidechainPad'
  | 'airyPad'
  | 'jazzBrushKit'
  | 'swingKit'
  | 'uprightBass'
  | 'grandPiano'
  | 'jazzPiano'
  | 'hollowBodyGuitar'
  | 'saxophone'
  | 'trumpet'
  | 'trombone'
  | 'organ'
  | 'rockKit'
  | 'arenaDrums'
  | 'rockBass'
  | 'distortedGuitar'
  | 'leadElectricGuitar'
  | 'rhythmElectricGuitar'
  | 'rockOrgan'
  | 'synthLead'
  | 'ambientPad'
  | 'spacePad'
  | 'shimmerPad'
  | 'granularPad'
  | 'windTexture'
  | 'oceanWaves'
  | 'spaceDrone'
  | 'atmosDrone'
  | 'djembe'
  | 'udu'
  | 'cajon'
  | 'koto'
  | 'erhu'
  | 'oud'
  | 'balalaika'
  | 'panFlute';

export type AudioEngineMode = 'soundfont' | 'synth' | 'mixed';

export interface MidiNoteEvent {
  id: string;
  pitch: string;
  midi: number;
  time: number;
  duration: number;
  velocity: number;
}

export interface Clip {
  id: string;
  trackId: string;
  sectionId?: string;
  startBar: number;
  length?: number;
  section: ArrangementSection;
  lengthBars: number;
  barStart: number;
  barLength: number;
  pattern: string;
  notes: MidiNoteEvent[];
  updatedAt: string;
}

export type MidiClip = Clip;

export interface TrackMidiData {
  clips: Clip[];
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
  clips: Clip[];
  instrumentId?: AudioInstrumentId;
  color: string;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  userCreated?: boolean;
  midiData?: TrackMidiData;
  stemPath?: string;
}

export interface Section {
  id: string;
  type: ArrangementSection;
  startBar: number;
  length: number;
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
  arrangement: Section[];
  tracks: Track[];
  metadata: Record<string, JsonValue>;
  durationBars?: number;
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
  arrangement: Section[];
  tracks: Track[];
  metadata: Record<string, JsonValue>;
  durationBars?: number;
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

export { };
