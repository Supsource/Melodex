import type { InstrumentId as RegistryInstrumentId } from '../audio/instruments/instrumentRegistry';
import type { Mood } from '../music/moodEngine';

import { APP_VERSION } from '../lib/version';
import type { UserPreferences } from './userPreferences';
import type {
  MidiContentDownloadProgress,
  MidiContentInstallStatus,
  MidiContentPackLatest,
  MidiContentClipMeta,
  MidiLibraryClipDetail
} from './midiContentPack';
import type { UpdateStatus } from './updateNotice';
export type {
  MidiContentDownloadProgress,
  MidiContentInstallStatus,
  MidiContentPackLatest,
  MidiContentClipMeta,
  MidiLibraryClipDetail
};
export type { UserPreferences };
export type { UpdateStatus };

export { APP_VERSION };
export const PROJECT_VERSION = APP_VERSION;

export const IPC_CHANNELS = {
  appGetInfo: 'app:get-info',
  projectNew: 'project:new',
  projectOpen: 'project:open',
  projectSave: 'project:save',
  projectAutoSave: 'project:auto-save',
  projectExport: 'project:export',
  projectListRecent: 'project:list-recent',
  projectRemoveRecent: 'project:remove-recent',
  projectOpenPath: 'project:open-path',
  projectOpenById: 'project:open-by-id',
  appCloseRequest: 'app:close-request',
  appConfirmClose: 'app:confirm-close',
  projectAssetsMissing: 'project:assets-missing',
  projectRelinkAsset: 'project:relink-asset',
  projectListHistory: 'project:list-history',
  projectReadHistorySnapshot: 'project:read-history-snapshot',
  projectSaveThumbnail: 'project:save-thumbnail',
  projectThumbnailDataUrl: 'project:thumbnail-data-url',
  projectCheckAutosaveRecovery: 'project:check-autosave-recovery',
  projectRestoreAutosave: 'project:restore-autosave',
  aiCopilotRound: 'ai:copilot-round',
  aiCopilotStream: 'ai:copilot-stream',
  menuAction: 'menu:action',
  exportProgress: 'export:progress',
  exportRendererReady: 'export-renderer:ready',
  exportRendererStart: 'export-renderer:start',
  exportRendererProgress: 'export-renderer:progress',
  exportRendererComplete: 'export-renderer:complete',
  exportRendererError: 'export-renderer:error',
  exportWriteFile: 'export:write-file',
  exportRunFffmpeg: 'export:run-ffmpeg',
  dialogOpenDirectory: 'dialog:open-directory',
  /** Per-stem progress (also forwarded from export renderer via main). */
  exportStemTrackProgress: 'export:stem-track-progress',
  audioImportFile: 'audio:import-file',
  audioStartRemixAnalysis: 'audio:start-remix-analysis',
  audioRemixProgress: 'audio:remix-progress',
  audioRemixComplete: 'audio:remix-complete',
  audioResolvePath: 'audio:resolve-path',
  audioReadFile: 'audio:read-file',
  midiCopilotPredict: 'midi:copilot-predict',
  projectFoundationGenerate: 'ai:project-foundation-generate',
  featuresGetMidiCopilot: 'features:get-midi-copilot',
  featuresSetMidiCopilot: 'features:set-midi-copilot',
  preferencesGet: 'preferences:get',
  preferencesPatch: 'preferences:patch',
  aiProviderStatus: 'ai:provider-status',
  exportGetRememberedDirectory: 'export:get-remembered-directory',
  webSearch: 'search:web',
  midiGenGenerate: 'midi-gen:generate',
  midiGenStatus: 'midi-gen:status',
  midiGenProgress: 'midi-gen:progress',
  authLogin: 'auth:login',
  authLogout: 'auth:logout',
  authGetSession: 'auth:get-session',
  authStateChanged: 'auth:state-changed',
  authHandoff: 'auth:handoff',
  entitlementsGet: 'entitlements:get',
  entitlementsChanged: 'entitlements:changed',
  billingManage: 'billing:manage',
  creditsGet: 'credits:get',
  generationBegin: 'generation:begin',
  generationComplete: 'generation:complete',
  generationFail: 'generation:fail',
  pluginScan: 'plugin:scan',
  pluginLoad: 'plugin:load',
  pluginUnload: 'plugin:unload',
  pluginSetParam: 'plugin:set-param',
  pluginGetState: 'plugin:get-state',
  pluginOpenEditor: 'plugin:open-editor',
  pluginHeartbeat: 'plugin:heartbeat',
  libraryScanSamples: 'library:scan-samples',
  libraryAddSampleFolder: 'library:add-sample-folder',
  projectExportMidi: 'project:export-midi',
  contentMidiStatus: 'content:midi:status',
  contentMidiLatest: 'content:midi:latest',
  contentMidiDownload: 'content:midi:download',
  contentMidiCancel: 'content:midi:cancel',
  contentMidiProgress: 'content:midi:progress',
  contentMidiSearch: 'content:midi:search',
  contentMidiGetClip: 'content:midi:get-clip',
  aiGenerateInstrument: 'ai:generate-instrument',
  aiGenerateInstrumentProgress: 'ai:generate-instrument-progress',
  updaterGetStatus: 'updater:get-status',
  updaterDownload: 'updater:download',
  updaterInstall: 'updater:install',
  updaterStatus: 'updater:status'
} as const;

export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthPublicSession {
  isAuthenticated: boolean;
  user: AuthUser | null;
}

export type AuthHandoffEvent =
  | { status: 'waiting'; message: string }
  | { status: 'error'; message: string }
  | { status: 'idle' };

export type PlanId = 'free' | 'hobby' | 'creator' | 'producer';

export type BillingStatus =
  | 'none'
  | 'active'
  | 'canceling'
  | 'past_due'
  | 'expired'
  | 'cancelled';

export type EntitlementSnapshot = {
  planId: PlanId;
  entitled: boolean;
  status: BillingStatus;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  monthlyCredits?: number;
  creditsAvailable?: number;
  creditsReserved?: number;
  generationLimit?: number;
  midiGenerationLimit?: number;
  editLimit?: number;
  maxTracks?: number | null;
  generationsUsed?: number;
  generationsRemaining?: number;
  generationsReserved?: number;
  midiGenerationsUsed?: number;
  midiGenerationsRemaining?: number;
  midiGenerationsReserved?: number;
  editsUsed?: number;
  editsRemaining?: number;
  editsReserved?: number;
};

export type CreditBalance = {
  available: number;
  reserved: number;
  generationAvailable?: number;
  generationReserved?: number;
  editAvailable?: number;
  editReserved?: number;
};

export type ControlPlaneResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

export type GenerationJobStart = {
  id: string;
  status: string;
};

export type MenuAction =
  | 'project:new'
  | 'project:open'
  | 'project:save'
  | 'project:export'
  | 'project:version-history'
  | 'audio:import'
  | 'edit:undo'
  | 'edit:redo'
  | 'app:settings';

export interface MissingAssetRef {
  clipId: string;
  originalName: string;
}

export interface ZipHistoryEntry {
  fileName: string;
  timestamp: string;
  label: string;
}

export interface AutosaveRecoveryCandidate {
  projectPath: string;
  autosavePath: string;
  projectName: string;
}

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
  | 'generate_instrument'
  | 'generate_instrument_group'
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

export const PPQ = 480;

/** Editor-only preference; persisted via electron-store (`features.midiCopilot`). */
export type MidiCopilotAggressiveness = 'conservative' | 'balanced' | 'creative';

export interface MidiCopilotSettings {
  enabled: boolean;
  aggressiveness: MidiCopilotAggressiveness;
}

export interface MidiCopilotPredictNote {
  pitch: number;
  startTick: number;
  durationTicks: number;
  velocity: number;
}

export interface MidiCopilotPredictPayload {
  notes: MidiCopilotPredictNote[];
  key: string;
  scale: string;
  bpm: number;
  ppq: number;
  /** How many ghost notes to suggest (maps from aggressiveness in the renderer). */
  noteCount?: number;
  clipLengthTicks?: number;
}

export interface MidiCopilotPredictResult {
  suggestions: MidiCopilotPredictNote[];
}

/** Sidecar request: ProductionPlan only (planner-agnostic). */
export interface ProjectFoundationGenerateRequest {
  productionPlan: Record<string, JsonValue>;
  checkpoint?: string | null;
  vocabSize?: number;
  seed?: number;
  temperature?: number;
  tansenVersion?: string;
  engine?: 'tansen' | 'pfm_v0';
}


export interface ProjectFoundationGenerateMetrics {
  inferenceMs: number;
  trackCount: number;
  noteCount: number;
  clipCount: number;
  usedCheckpoint: boolean;
  documentId?: string;
  pythonExecutable?: string;
  torchVersion?: string;
  device?: string;
  checkpointType?: string;
  checkpointPath?: string;
  /** Milestone 17 Phase 1 — melody event source. */
  melodySource?: 'model_generated' | 'fallback_template' | 'absent' | string;
  melodyFallbackReason?: string | null;
  bassFromModel?: boolean;
  chordsFromModel?: boolean;
  drumsSource?: string;
  generationSource?: string;
  tansenVersion?: string;
  representationVersion?: string;
  tokenizerVersion?: string;
  checkpointHash?: string;
  warnings?: string[];
  generationId?: string;
  requestId?: string;
  generationStatus?: string;
}

export interface ProjectFoundationGenerateResult {
  ok: boolean;
  document?: Record<string, JsonValue>;
  metrics: ProjectFoundationGenerateMetrics;
  error?: string;
}

export interface MidiNoteEvent {
  id: string; // short stable id (≤16 chars in projects)
  pitch: number; // 0–127 MIDI pitch
  startTick: number; // PPQ ticks from clip start
  durationTicks: number;
  velocity: number; // 1–127
  channel: number; // 0-indexed; 9 = drums
  /** Performance articulation (Phase 2). Absent on legacy notes → treated as normal. */
  articulation?: 'legato' | 'staccato' | 'tenuto' | 'accent' | 'ghost' | 'normal';
  /** Temporary migration compatibility for legacy fields (`midi`, `time`, `duration`). */
  [legacyField: string]: any;
}

/**
 * Absolute 0-based bar timeline (+ duration in bars, velocity 0–1) used during generation
 * before {@link genNotesToClipTickNotes} attaches notes to a clip.
 */
export interface MidiGenNote {
  id: string;
  midi: number;
  time: number;
  duration: number;
  velocity: number;
  articulation?: MidiNoteEvent['articulation'];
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
  notes: MidiGenNote[];
}

/** Compact record for metadata (no duplicate note payloads). */
export interface MidiTransitionSummary {
  id: string;
  fromSection: string;
  toSection: string;
  bar: number;
  type: 'drum_fill' | 'silence' | 'riser';
}

/** Stored for future CC/pitch-bend playback. Current SoundFont + MIDI export ignore these. */
export interface ClipExpressiveEvent {
  type: 'pitch_bend';
  startTick: number;
  durationTicks: number;
  fromPitch: number;
  toPitch: number;
}

export type ClipKind = 'midi' | 'audio';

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
  /** Optional display name for the inspector (falls back to pattern / section). */
  name?: string;
  muted?: boolean;
  loop?: boolean;
  /** Clip gain in dB (−24…+12). */
  gainDb?: number;
  /** Semitone transpose applied in the editor / playback path when set. */
  transpose?: number;
  notes: MidiNoteEvent[];
  /**
   * Optional expressive MIDI (pitch bend, etc.). Playback and export ignore this today;
   * generators may persist events for a future SoundFont articulation pass.
   */
  expressiveEvents?: ClipExpressiveEvent[];
  updatedAt: string;
  /** 0–1 visual energy; when omitted, UI derives from section */
  energy?: number;
  waveformData?: number[];
  /**
   * Discriminator for timeline clips. Absent / `'midi'` = MIDI notes (existing projects).
   * `'audio'` = one-shot or loop sample referenced by `audioSource`.
   */
  kind?: ClipKind;
  /** Absolute path or project-relative `audio/...` path for `kind === 'audio'` clips. */
  audioSource?: string;
  /** Offset into the source file in seconds (one-shot / slice start). */
  audioOffsetSec?: number;
  /** Duration to play from the source in seconds; when omitted, use clip length in bars. */
  audioDurationSec?: number;
  /** When set, this clip's notes are resolved from `MusicProject.patterns`. */
  patternRef?: string;
  /** Links Lyria audio + transcribed MIDI sibling clips from one generation. */
  generationGroupId?: string;
  generationRole?: 'lyria_audio' | 'lyria_midi' | 'lyria_stem';
  /** True on the MIDI sibling transcribed from the audible generated audio clip. */
  generatedFromAudio?: boolean;
  sourceAudioClipId?: string;
  transcriptionProvider?: 'mirelo';
}

/** Reusable drum (or MIDI) pattern bank entry — linked clips read notes via `patternRef`. */
export interface Pattern {
  id: string;
  name: string;
  trackType: TrackType;
  lengthBars: number;
  notes: MidiNoteEvent[];
  /** Swing percent 0–100 applied when writing notes into the bank. */
  swing?: number;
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
  /** Section kinds this generated track should play in (orchestration decision). */
  orchestrationActiveIn?: string[];
}

export interface TrackEffectsConfig {
  reverb?: number;
  compression?: number;
  eq?: boolean;
}

export type PluginFormat = 'vst3' | 'au';

export interface PluginSlot {
  id: string;
  pluginId: string;
  format: PluginFormat;
  path: string;
  params: Record<string, number>;
  bypass: boolean;
  name?: string;
  vendor?: string;
  isInstrument?: boolean;
  missing?: boolean;
  instanceId?: string;
  /** Base64 plugin chunk from the host (`getStateInformation`). */
  stateBlob?: string;
}

export interface ScannedPlugin {
  id: string;
  name: string;
  vendor: string;
  category: string;
  format: PluginFormat;
  path: string;
  isInstrument: boolean;
}

export interface PluginHostStatus {
  available: boolean;
  hostKind: 'juce' | 'node' | 'none';
  nativeAudio: boolean;
  scanning: boolean;
  loadedCount: number;
  message?: string;
}

export interface PluginLoadResult {
  success: boolean;
  error?: string;
  instanceId?: string;
  nativeAudio?: boolean;
  slot: PluginSlot;
}

import type { AutomationLane } from './automation';
import type { AuxBus, TrackSend } from './mixerSends';
import type { SidechainRoute } from './sidechain';

/**
 * Serializable per-track insert-FX slot state (mirror of the renderer's `FxSlotState`
 * kept in `common` so the shape is safe to persist inside `MusicProject` without
 * pulling renderer-only imports into shared code).
 */
export type FxKind = 'reverb' | 'delay' | 'compressor' | 'eq' | 'distortion' | 'chorus' | 'transient';

export interface FxSlotState {
  id: string;
  kind: FxKind;
  bypass: boolean;
  params: Record<string, number>;
}

export type { AutomationLane, AutomationPoint, StudioAutomationTarget } from './automation';
export type { AuxBus, TrackSend } from './mixerSends';
export type { SidechainRoute } from './sidechain';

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
  /**
   * Renderer selector. Examples: `sf3:melodex-general-midi`,
   * `sf3:melodex-orchestra:48`, `sampled:string_ensemble`, `neural:drums:v1`.
   * Neural renderers keep MIDI as the source of truth and swap playback/export.
   */
  rendererId?: string;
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
  pluginChain?: PluginSlot[];
  sends?: TrackSend[];
  /**
   * Persisted per-track insert FX chain (Phase 1: mixer persistence).
   * Absent on legacy projects → treated as empty (no insert FX).
   */
  insertFx?: FxSlotState[];
  recordArmed?: boolean;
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
  /** Optional reusable pattern bank (drums-first). Clips link via `patternRef`. */
  patterns?: Pattern[];
  /** May include `midiTransitions` summaries (`MidiTransitionSummary[]`) JSON from the MIDI generator. */
  metadata: Record<string, JsonValue>;
  durationBars?: number;
  filePath?: string;
  auxBuses?: AuxBus[];
  automationLanes?: AutomationLane[];
  sidechain?: SidechainRoute | null;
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
  auxBuses?: AuxBus[];
  automationLanes?: AutomationLane[];
  sidechain?: SidechainRoute | null;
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
  thumbnailPath?: string | undefined;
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

export type AiPlannerProvider = 'anthropic' | 'gemini' | 'openai';

export interface AiProviderStatus {
  gemini: boolean;
  openai: boolean;
  anthropic: boolean;
}

/**
 * How the LLM chose to reply. The AI is the reasoning layer — it decides
 * whether the user's message warrants a real project mutation, a conversational
 * answer, a clarifying question, or a polite decline. The deterministic layer
 * NEVER upgrades a non-plan response into a mutation.
 *
 * - `'plan'`      → the model wants to change the project; `actions` describe how.
 * - `'response'`  → conversational reply; no mutation, no history entry.
 * - `'clarification'` → the model needs more info from the user; no mutation.
 * - `'unsupported'` → out-of-scope request (booking, admin, etc.); no mutation.
 *
 * When absent, callers treat non-empty `actions` as `'plan'` and empty
 * `actions` as `'clarification'` for backwards compatibility.
 */
export type AIResponseType = 'plan' | 'response' | 'clarification' | 'unsupported';

export interface AIResponse {
  actions: MusicAction[];
  affectedBars: number[];
  affectedTracks: string[];
  changes: string[];
  explanation: string;
  provider: AiPlannerProvider;
  model?: string;
  warnings?: string[];
  /** Human-readable recap of the validated musicPlan (shown in chat). */
  thinkingSummary?: string;
  /** See `AIResponseType`. Optional for backwards compatibility. */
  responseType?: AIResponseType;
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
  /** Isolated AI proposal audition. Arrangement play must not share this schedule. */
  playbackMode?: 'arrangement' | 'previewing_proposal';
  error?: string;
}

export type GenerationStage =
  | 'idle'
  | 'interpreting'
  | 'applying'
  | 'generating'
  | 'loading_audio'
  | 'preparing_prompt'
  | 'generating_audio'
  | 'downloading_audio'
  | 'extracting_midi'
  | 'separating_stems'
  | 'creating_track'
  | 'ready'
  | 'error';

export type GenerateInstrumentId = 'electric_bass' | 'synth_lead' | 'piano' | 'pluck' | 'sitar' | 'analog_synth_pad';

export type InstrumentGenerationStage =
  | 'preparing_prompt'
  | 'generating_audio'
  | 'downloading_audio'
  | 'extracting_midi'
  | 'separating_stems'
  | 'creating_track'
  | 'complete'
  | 'error';

export interface InstrumentGenerationProgress {
  stage: InstrumentGenerationStage;
  message: string;
}

export type MidiSkipReason = 'cap' | 'preflight' | 'timeout' | 'upstream' | 'invalid' | 'empty';

export interface GenerateInstrumentRequest {
  prompt: string;
  isolatedPrompt: string;
  instrument: GenerateInstrumentId;
  key: string;
  bpm: number;
  bars: number;
  monophonic: boolean;
  generationGroupId: string;
  projectFilePath?: string;
  beatsPerBar?: number;
  /** Full arrangement uses one Lyria call and keeps every transcribed part. */
  mode?: 'arrangement';
  /** Transcribe the full Lyria source instead of a requested bar count. */
  useSourceDuration?: boolean;
  /** User asked for a wall-clock length, such as 2 minutes. */
  requestedDurationSec?: number;
  /** Explicit prompt-bar mode. Absent for older single-instrument requests. */
  generationMode?: 'midi' | 'wav' | 'instrument_only' | 'instrument_vocals' | 'stems';
}

export interface GeneratedStemFile {
  filePath: string;
  /** Seconds from the decoded stem WAV, not from the Lyria sample rate. */
  durationSec: number;
}

export interface GeneratedStemSet {
  drums: GeneratedStemFile;
  bass: GeneratedStemFile;
  piano: GeneratedStemFile;
  guitar: GeneratedStemFile;
  other: GeneratedStemFile;
  vocals: GeneratedStemFile;
}

export interface GenerateInstrumentAudioMeta {
  filePath: string;
  durationSec: number;
  sampleRate: number;
  originalDurationSec?: number;
}

export interface GenerateInstrumentResult {
  audio: GenerateInstrumentAudioMeta;
  notes: MidiNoteEvent[];
  midiFailed: boolean;
  generationGroupId: string;
  alignedDurationSec: number;
  midiSkipReason?: MidiSkipReason;
  transcriptionProvider?: 'mirelo';
  transcriptionJobId?: string;
  timingApplied?: string;
  tempoBpm?: number;
  /** Present for mode "arrangement". Notes stay in seconds so the renderer maps instruments. */
  arrangementParts?: Array<{
    instrument: string;
    notes: Array<{ pitch: number; start: number; end: number; velocity?: number }>;
  }>;
  arrangementBars?: number;
  transcriptionChunks?: Array<{ startSec: number; endSec: number }>;
  /** Time ranges that stayed without MIDI after the failed section was retried. */
  transcriptionGaps?: Array<{ startSec: number; endSec: number; skipReason?: MidiSkipReason }>;
  transcriptionFidelity?: {
    timingRequested: 'performance';
    removedDuringStitch: number;
    instruments: Array<{ instrument: string; rawNotes: number; stitchedNotes: number }>;
  };
  generationMode?: 'midi' | 'wav' | 'instrument_only' | 'instrument_vocals' | 'stems';
  /** Present for Stems mode. The mix WAV stays on `audio.filePath`. */
  stems?: GeneratedStemSet;
}

export interface IpcResult<T> {
  success: boolean;
  data: T;
  message: string;
  error?: string;
  cancelled?: boolean;
}

export interface CopilotToolCard {
  id: string;
  toolName: string;
  /** User-visible line e.g. Running: transform_midi on "Bass" (bars 1–8) */
  label: string;
  status: 'running' | 'done' | 'error';
}

export type CopilotStreamEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'message_stop'; stopReason: string | null };

/** Serialized OpenAI-compatible chat payloads (tool loops round-trip through IPC). */
export interface CopilotToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export type CopilotApiMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: CopilotToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

/** Single hit from Brave web search IPC (Brave field `description` mapped to snippet). */
export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

export interface WebSearchResponse {
  results: WebSearchResultItem[];
  error?: string;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
  /** Inline tool run UI for Anthropic tool-calling Copilot turns */
  copilotToolCards?: CopilotToolCard[];
  actions?: MusicAction[];
  affectedBars?: number[];
  affectedTracks?: string[];
  changes?: string[];
  explanation?: string;
  /** Validates musicPlan summary line for transparency. */
  thinkingSummary?: string;
  /** One-line bullets: what changed in the project (Copilot diff). */
  projectDiffSummary?: string[];
  /** Staged MusicAction plan waiting for Apply (existing-project edits). */
  pendingApply?: boolean;
  /** Constraint verification rows for an AI edit proposal. */
  editVerification?: Array<{ status: 'PASSED' | 'FAILED' | 'WARNING'; summary: string }>;
  /** Compact last-edit scope for follow-up context (names, not internal ids). */
  editScope?: {
    trackNames: string[];
    startBar?: number;
    endBar?: number;
    protectTrackNames: string[];
    protectRoles: string[];
  };
  /** Recoverable generation failure with optional retry. */
  copilotError?: {
    message: string;
    retryable?: boolean;
    failedTrackName?: string;
    retryPrompt?: string;
  };
  /** Inline @web directive: Brave results shown as collapsible cards on the user message. */
  webSearchResults?: WebSearchResultItem[];
  webSearchQuery?: string;
  /** When search failed (missing key or network), shown next to cards. */
  webSearchError?: string;
  /** Identity-only Copilot attachments. Notes are resolved at send time. */
  musicalAttachments?: import('./musicalContext').MusicalPromptAttachment[];
}

export interface AppInfo {
  name: string;
  version: string;
  platform: NodeJS.Platform;
  packaged: boolean;
  copilotLlm: boolean;
  plugins: boolean;
  audioRemix: boolean;
  ffmpegExport: boolean;
  midiCopilot: boolean;
  exportCodecs: Array<'wav24' | 'mp3' | 'flac'>;
}

export type ExportMasterFormat = 'wav' | 'mp3' | 'flac';

export type ExportStemFormat = 'wav24' | 'mp3' | 'flac';

/** Per-track stem export lifecycle for UI rows. */
export interface ExportStemTrackProgress {
  trackId: string;
  trackName: string;
  index: number;
  total: number;
  status: 'rendering' | 'encoding' | 'done' | 'error';
}

export interface ExportProjectOptions {
  directory?: string;
  stems: boolean;
  master: boolean;
  masterFormat: ExportMasterFormat;
  stemFormat: ExportStemFormat;
  selectedTrackIds?: string[];
  /** Integrated loudness target for the stereo mix; `null` skips loudnorm. Default −14. */
  masterTargetLufs?: number | null;
  /** When false, the export renderer writes JS WAV and must not call FFmpeg. */
  ffmpegAvailable?: boolean;
}

export interface ExportProjectResult {
  success: boolean;
  files: string[];
  /** Measured integrated loudness of the stereo mix input (before normalization), when available. */
  masterMeasuredLufs?: number;
  /** Target loudness applied to the stereo mix (-14). */
  masterTargetLufs?: number;
}

export interface ExportJobProgress {
  phase:
    | 'preparing'
    | 'rendering_stems'
    | 'rendering_master'
    | 'encoding_mp3'
    | 'encoding_wav'
    | 'encoding_stem'
    | 'encoding_flac'
    | 'normalizing'
    | 'writing_files'
    | 'complete';
  message: string;
  progress?: number;
  stemTrack?: ExportStemTrackProgress;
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

export interface ExportRunFffmpegRequest {
  jobId: string;
  argv: string[];
  /** Files to delete after FFmpeg exits successfully (must stay under export directory). */
  unlinkAfterSuccess?: string[];
}

export interface ExportRunFffmpegResult {
  exitCode: number;
  stderr: string;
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
    onCloseRequest?: (listener: (quit: boolean) => void) => () => void;
    confirmClose?: (quit: boolean) => Promise<void>;
  };
  dialog?: {
    openDirectory: (defaultPath?: string | null) => Promise<string | null>;
  };
  project: {
    newProject: () => Promise<IpcResult<MusicProject | null>>;
    openProject: () => Promise<IpcResult<MusicProject | null>>;
    saveProject: (project: MusicProject) => Promise<IpcResult<MusicProject | null>>;
    autoSave: (project: MusicProject) => Promise<IpcResult<boolean>>;
    exportProject: (
      project: MusicProject,
      options?: Partial<ExportProjectOptions>
    ) => Promise<IpcResult<ExportProjectResult | null>>;
    exportMidi: (
      project: MusicProject,
      options?: { directory?: string; selectedTrackIds?: string[] }
    ) => Promise<IpcResult<{ files: string[] } | null>>;
    listRecent: () => Promise<IpcResult<ProjectMeta[]>>;
    removeRecent: (projectId: string) => Promise<IpcResult<ProjectMeta[]>>;
    openProjectPath: (filePath: string) => Promise<IpcResult<MusicProject | null>>;
    openProjectById: (projectId: string) => Promise<IpcResult<MusicProject | null>>;
    onExportProgress: (listener: (progress: ExportJobProgress) => void) => () => void;
    onExportStemTrackProgress: (listener: (progress: ExportStemTrackProgress) => void) => () => void;
    onAssetsMissing: (listener: (items: MissingAssetRef[]) => void) => () => void;
    relinkAsset: (
      projectPath: string,
      clipId: string,
      newFilePath: string
    ) => Promise<IpcResult<MusicProject | null>>;
    listZipHistory: (projectPath: string) => Promise<IpcResult<ZipHistoryEntry[]>>;
    readHistorySnapshot: (projectPath: string, historyFileName: string) => Promise<IpcResult<MusicProject | null>>;
    saveThumbnail: (projectId: string, pngBytes: Uint8Array) => Promise<IpcResult<string | null>>;
    getThumbnailDataUrl: (absolutePath: string) => Promise<IpcResult<string | null>>;
    checkAutosaveRecovery: () => Promise<IpcResult<AutosaveRecoveryCandidate | null>>;
    restoreAutosave: (projectPath: string) => Promise<IpcResult<MusicProject | null>>;
  };
  ai: {
    copilotRound: (
      project: MusicProject,
      messages: CopilotApiMessage[]
    ) => Promise<
      IpcResult<{
        stopReason: string | null;
        content: CopilotApiMessage;
        assistantText: string;
        toolUses: Array<{ id: string; name: string; input: Record<string, unknown> }>;
        model: string;
        usage?: { promptTokens: number; completionTokens: number; cachedTokens?: number; costUsd?: number };
      } | null>
    >;
    onCopilotStream: (listener: (event: CopilotStreamEvent) => void) => () => void;
    generateProjectFoundation: (
      request: ProjectFoundationGenerateRequest
    ) => Promise<IpcResult<ProjectFoundationGenerateResult | null>>;
    generateInstrument: (
      request: GenerateInstrumentRequest
    ) => Promise<IpcResult<GenerateInstrumentResult | null>>;
    onGenerateInstrumentProgress: (listener: (event: InstrumentGenerationProgress) => void) => () => void;
    getProviderStatus: () => Promise<AiProviderStatus>;
    // planMusicalEdit bridge removed in the agent-first migration.
  };
  preferences: {
    get: () => Promise<UserPreferences>;
    patch: (partial: Partial<UserPreferences>) => Promise<UserPreferences>;
  };
  exportLocation: {
    getRememberedDirectory: () => Promise<string | null>;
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
    runFfmpegJob: (request: ExportRunFffmpegRequest) => Promise<ExportRunFffmpegResult>;
  };
  audio: {
    importFile: () => Promise<IpcResult<AudioImportResult | null>>;
    startRemixAnalysis: (result: AudioImportResult) => Promise<MusicProject | null>;
    onRemixProgress: (listener: (event: RemixProgressEvent) => void) => () => void;
    onRemixComplete: (listener: (project: MusicProject) => void) => () => void;
    resolveAudioPath: (relativePath: string) => Promise<string | null>;
    readAudioFile: (relativePath: string) => Promise<Uint8Array | null>;
  };
  library: {
    scanSamples: () => Promise<IpcResult<LibrarySample[]>>;
    addSampleFolder: () => Promise<IpcResult<{ folderPath: string | null; samples: LibrarySample[] }>>;
  };
  content: {
    midi: {
      status: () => Promise<MidiContentInstallStatus>;
      latest: () => Promise<IpcResult<MidiContentPackLatest | null>>;
      download: () => Promise<IpcResult<MidiContentInstallStatus | null>>;
      cancel: () => Promise<void>;
      onProgress: (listener: (progress: MidiContentDownloadProgress) => void) => () => void;
      search: (query: string, category?: string | null) => Promise<MidiContentClipMeta[]>;
      getClip: (id: string) => Promise<MidiLibraryClipDetail | null>;
    };
  };
  midiCopilot: {
    predict: (payload: MidiCopilotPredictPayload) => Promise<MidiCopilotPredictResult>;
  };
  features: {
    getMidiCopilot: () => Promise<MidiCopilotSettings>;
    setMidiCopilot: (partial: Partial<MidiCopilotSettings>) => Promise<void>;
  };
  plugins: {
    scan: () => Promise<IpcResult<ScannedPlugin[]>>;
    load: (trackId: string, slot: PluginSlot) => Promise<IpcResult<PluginLoadResult>>;
    unload: (slotId: string) => Promise<IpcResult<{ success: boolean }>>;
    setParam: (slotId: string, paramId: string, value: number) => Promise<IpcResult<{ success: boolean }>>;
    getState: () => Promise<IpcResult<PluginHostStatus>>;
    openEditor: (slotId: string) => Promise<IpcResult<{ success: boolean; error?: string }>>;
  };
  webSearch: (query: string) => Promise<WebSearchResponse>;
  midiGen: {
    generate: (req: import('../services/midiGeneration/types').SidecarRequest) => Promise<import('../services/midiGeneration/types').SidecarResponse>;
    status: () => Promise<{ state: 'stopped' | 'starting' | 'ready' | 'failed'; device?: string; error?: string }>;
    onProgress?: (listener: (event: import('../services/midiGeneration/types').MidiGenProgressEvent) => void) => () => void;
  };
  auth: {
    login: () => Promise<void>;
    logout: () => Promise<void>;
    getSession: () => Promise<AuthPublicSession>;
    onAuthState: (listener: (session: AuthPublicSession) => void) => () => void;
    onHandoff: (listener: (event: AuthHandoffEvent) => void) => () => void;
  };
  entitlements: {
    get: () => Promise<EntitlementSnapshot>;
    onChanged: (listener: (snapshot: EntitlementSnapshot) => void) => () => void;
    manageBilling: () => Promise<void>;
    getCredits: () => Promise<CreditBalance>;
  };
  controlPlane: {
    beginGeneration: (input: {
      prompt: string;
      provider?: string;
      generationMode?: string;
      /** Operation that actually ran, derived from executed tools. The server never parses prompts when this is set. */
      operation?: 'midi_generation' | 'song_generation' | 'content_generation' | 'project_edit';
      idempotencyKey: string;
    }) => Promise<ControlPlaneResult<GenerationJobStart>>;
    completeGeneration: (id: string) => Promise<ControlPlaneResult<GenerationJobStart>>;
    failGeneration: (id: string, error?: string) => Promise<ControlPlaneResult<GenerationJobStart>>;
  };
  updater: {
    getStatus: () => Promise<UpdateStatus>;
    download: () => Promise<void>;
    install: () => Promise<void>;
    onStatus: (listener: (status: UpdateStatus) => void) => () => void;
  };
};

export type ElectronBridge = DesktopBridge;

declare global {
  interface Window {
    electron?: ElectronBridge;
  }
}

export { };
