import type { InstrumentId as RegistryInstrumentId } from '../audio/instruments/instrumentRegistry';
import type { Mood } from '../music/moodEngine';

export const PROJECT_VERSION = '1.0' as const;

export const IPC_CHANNELS = {
  appGetInfo: 'app:get-info',
  projectNew: 'project:new',
  projectOpen: 'project:open',
  projectSave: 'project:save',
  projectExport: 'project:export',
  projectListRecent: 'project:list-recent',
  projectOpenPath: 'project:open-path',
  projectOpenById: 'project:open-by-id',
  aiInterpretPrompt: 'ai:interpret-prompt',
  menuAction: 'menu:action',
  exportProgress: 'export:progress',
  exportRendererReady: 'export-renderer:ready',
  exportRendererStart: 'export-renderer:start',
  exportRendererProgress: 'export-renderer:progress',
  exportRendererComplete: 'export-renderer:complete',
  exportRendererError: 'export-renderer:error',
  exportWriteFile: 'export:write-file',
  audioImportFile: 'audio:import-file',
  audioStartRemixAnalysis: 'audio:start-remix-analysis',
  audioRemixProgress: 'audio:remix-progress',
  audioRemixComplete: 'audio:remix-complete',
  audioResolvePath: 'audio:resolve-path',
  audioReadFile: 'audio:read-file'
} as const;

export type MenuAction =
  | 'project:new'
  | 'project:open'
  | 'project:save'
  | 'project:export'
  | 'audio:import'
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
  | 'other'
  | 'audio'
  | 'bansuri'
  | 'flute'
  | 'sitar';

export type CoreStyle = 'lofi' | 'hiphop' | 'cinematic';
export type MusicStyle = CoreStyle | 'bollywood' | 'edm' | 'jazz' | 'rock' | 'ambient' | 'world';

export type ArrangementSection = 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro' | 'build' | 'break';

/** Optional expressive targets from `musicPlan.expressive` + harmony voicing (AI-led generation). */
export interface MusicalIntent {
  melodicContour?: 'ascending' | 'descending' | 'arch' | 'wave';
  melodicRole?: 'hook' | 'answer' | 'counter' | 'ambient';
  chordToneBias?: number;
  phraseLengthBars?: 2 | 4;
  repetitionVsVariation?: number;
  dynamicArc?: 'lift_to_chorus' | 'flat' | 'crescendo';
  voicingMotion?: 'smooth' | 'open' | 'cluster';
}

export type TrackRole =
  | 'melody'
  | 'harmony'
  | 'bass'
  | 'rhythm'
  | 'texture'
  | 'drums'
  | 'lead'
  | 'fx';

/** Arrangement backbone: foundation + rhythm persist; lead / FX breathe. */
export type TrackContinuityTier = 'foundation' | 'rhythm' | 'lead' | 'fx';

/** Optional per-section activation 0–1 (layer depth); defaults come from tier + instrument. */
export type TrackSectionActivationWeights = Partial<Record<ArrangementSection, number>>;

export type InstrumentMode = 'exclusive' | 'additive';

export type AudioInstrumentId = RegistryInstrumentId;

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

export type AudioEngineMode = 'soundfont' | 'synth' | 'mixed';

export interface MidiNoteEvent {
  id: string;
  pitch: string;
  midi: number;
  time: number;
  duration: number;
  velocity: number;
  /** Optional stereo pan hint for the note (-1 left … 1 right); playback may ignore if unsupported. */
  pan?: number;
  /** Optional portamento / slide hint in semitones toward the next melodic note. */
  bendSemitones?: number;
}

/** Per-pass memory for section-to-section variation (MidiGenerator post-pass). */
export interface TrackMemory {
  lastNotes: MidiNoteEvent[];
  motif: MidiNoteEvent[];
  rhythmPattern: number[];
  sectionSnapshot: MidiNoteEvent[];
}

/** Describes a seeded transition injected at the last bar of `fromSection` before `toSection`. */
export interface MidiTransition {
  id: string;
  fromSection: string;
  toSection: string;
  /** 1-based global bar index (last bar of the outgoing section). */
  bar: number;
  type: 'drum_fill' | 'silence' | 'riser';
  notes: MidiNoteEvent[];
}

/** Compact record for metadata (no duplicate note payloads). */
export interface MidiTransitionSummary {
  id: string;
  fromSection: string;
  toSection: string;
  bar: number;
  type: 'drum_fill' | 'silence' | 'riser';
}

export interface Clip {
  id: string;
  trackId: string;
  sectionId?: string;
  section: ArrangementSection;
  startBar: number;
  lengthBars: number;
  /** @deprecated Use startBar */
  barStart?: number;
  /** @deprecated Use lengthBars */
  barLength?: number;
  /** @deprecated Use lengthBars */
  length?: number;
  pattern: string;
  notes: MidiNoteEvent[];
  updatedAt: string;
  /** 0–1 visual energy; when omitted, UI derives from section */
  energy?: number;
  waveformData?: number[];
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
  emotionMood?: Mood;
  harmonicStyle?: 'standard' | 'jazzy';
  /** Canonical loop prior to arrangement transforms — matches recipe / SongBrain progression. */
  chordProgressionBase?: string[];
  /** Display / edit loop (typically same as base when transforms are authoritative in `sectionHarmonyPlayback`). */
  chordProgression?: string[];
  drumPattern?: JsonValue;
  velocityProfile?: JsonValue;
  sections?: JsonValue;
  bassStyle?: string;
  padStyle?: string;
  chordStyle?: string;
  melodyIdea?: string;
  /** Harmonic rhythm from AI musicPlan (syncopated, on-the-beat, etc.). */
  harmonyRhythmPattern?: string;
  /** Post-transform harmonic timelines keyed by timeline `Section.id` (playback + UI parity). */
  sectionHarmonyPlayback?: Record<string, JsonValue>;
  /** When set, generated MIDI note pitches are clamped to [noteRangeMin, noteRangeMax] (inclusive). */
  noteRangeMin?: number;
  noteRangeMax?: number;
  /** GM program from catalog; mirrored on `Track.gmProgram` for playback. */
  gmProgram?: number;
}

export interface TrackEffectsConfig {
  reverb?: number;
  compression?: number;
  eq?: boolean;
}

export interface Track {
  id: string;
  name: string;
  type: TrackType;
  role?: TrackRole;
  continuityTier?: TrackContinuityTier;
  /** Per-section activation 0–1; overrides activationProfile slot-for-slot where set. */
  activation?: TrackSectionActivationWeights;
  /** Arrangement blueprint: intro minimal → chorus full. Merged behind `activation`. */
  activationProfile?: TrackSectionActivationWeights;
  clips: Clip[];
  instrumentId?: AudioInstrumentId;
  /** Optional GM program override from composition catalog; passed to the audio engine for program change. */
  gmProgram?: number;
  color: string;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  userCreated?: boolean;
  midiData?: TrackMidiData;
  stemPath?: string;
  source?: string;
  isPrimaryMelody?: boolean;
  isSecondaryMelody?: boolean;
  effects?: TrackEffectsConfig;
}

export interface AddTrackRequest {
  type?: TrackType;
  instrumentId?: AudioInstrumentId;
  name?: string;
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
  /** May include `midiTransitions` summaries (`MidiTransitionSummary[]`) JSON from the MIDI generator. */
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

export interface ProjectMeta {
  id: string;
  name: string;
  bpm: number;
  key: string;
  durationBars: number;
  lastOpenedAt: string;
  filePath?: string | undefined;
  projectData?: string | undefined;
}

export interface LibraryInstrument {
  id: string;
  name: string;
  type: TrackType;
  description: string;
  icon: string;
  defaultBpm?: number;
  color: string;
}

export interface LibrarySample {
  id: string;
  name: string;
  category: string;
  duration: number;
  filePath?: string;
  waveformData?: number[];
}

export interface LibraryMidiClip {
  id: string;
  name: string;
  category: string;
  tags: string[];
  clipData?: MidiClip;
}

export interface LibraryTemplate {
  id: string;
  name: string;
  genre: MusicStyle;
  description: string;
  bpm: number;
  key: string;
  tracks: TrackType[];
}

export interface MusicAction {
  type: ActionType;
  parameters: Record<string, JsonValue>;
  reasoning?: string;
  allowedInstruments?: TrackType[];
  instrumentMode?: InstrumentMode;
}

export interface AIResponse {
  actions: MusicAction[];
  affectedBars: number[];
  affectedTracks: string[];
  changes: string[];
  explanation: string;
  provider: 'anthropic' | 'gemini';
  model?: string;
  warnings?: string[];
  /** Human-readable recap of the validated musicPlan (shown in chat). */
  thinkingSummary?: string;
}

export interface AudioPlaybackState {
  isReady: boolean;
  isPlaying: boolean;
  isInitializing: boolean;
  isLoadingVoices: boolean;
  engineMode: AudioEngineMode;
  currentPlayhead: number;
  currentTimeSeconds: number;
  /** Set when the transport is playing a single MIDI clip in isolation (e.g. clip editor). */
  clipPreviewClipId?: string;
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
  actions?: MusicAction[];
  affectedBars?: number[];
  affectedTracks?: string[];
  changes?: string[];
  explanation?: string;
  /** Validates musicPlan summary line for transparency. */
  thinkingSummary?: string;
  /** One-line bullets: what changed in the project (Copilot diff). */
  projectDiffSummary?: string[];
  /** Recoverable generation failure with optional retry. */
  copilotError?: {
    message: string;
    retryable?: boolean;
    failedTrackName?: string;
    retryPrompt?: string;
  };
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
  phase: 'preparing' | 'rendering_stems' | 'rendering_master' | 'encoding_mp3' | 'encoding_wav' | 'normalizing' | 'writing_files' | 'complete';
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

export interface AudioImportResult {
  filePath: string;
  duration: number;
  sampleRate: number;
}

export type RemixAnalysisStage = 'analysis' | 'separation' | 'transcription' | 'project_build';

export interface RemixProgressEvent {
  stage: RemixAnalysisStage;
  message: string;
  progress?: number;
}

export interface DesktopBridge {
  app: {
    getInfo: () => Promise<AppInfo>;
    readAssetFile?: (relativePath: string) => Promise<Uint8Array>;
  };
  project: {
    newProject: () => Promise<IpcResult<MusicProject | null>>;
    openProject: () => Promise<IpcResult<MusicProject | null>>;
    saveProject: (project: MusicProject) => Promise<IpcResult<MusicProject | null>>;
    exportProject: (
      project: MusicProject,
      options?: Partial<ExportProjectOptions>
    ) => Promise<IpcResult<ExportProjectResult | null>>;
    listRecent: () => Promise<IpcResult<ProjectMeta[]>>;
    openProjectPath: (filePath: string) => Promise<IpcResult<MusicProject | null>>;
    openProjectById: (projectId: string) => Promise<IpcResult<MusicProject | null>>;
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
  audio: {
    importFile: () => Promise<IpcResult<AudioImportResult | null>>;
    startRemixAnalysis: (result: AudioImportResult) => Promise<MusicProject | null>;
    onRemixProgress: (listener: (event: RemixProgressEvent) => void) => () => void;
    onRemixComplete: (listener: (project: MusicProject) => void) => () => void;
    resolveAudioPath: (relativePath: string) => Promise<string | null>;
    readAudioFile: (relativePath: string) => Promise<Uint8Array | null>;
  };
};

export type ElectronBridge = DesktopBridge;

declare global {
  interface Window {
    electron?: ElectronBridge;
  }
}

export { };
