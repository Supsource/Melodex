import type { MidiNoteEvent } from '@common/types';

/** Technical placement modes. They never change musical content by themselves. */
export type MidiGenerationMode = 'create' | 'continue' | 'variation' | 'replace';

export interface MidiGenerationContext {
  targetTrackId?: string | undefined;
  targetTrackName?: string | undefined;
  startBar?: number | undefined;
  endBar?: number | undefined;
  /** Notes already in the target range (PPQ 480, ticks from range start). Passed through for context-conditioned models. */
  existingMidi?: MidiNoteEvent[] | undefined;
  referenceTracks?: Array<{ name: string | undefined; notes: MidiNoteEvent[] }>;
}

/** What a provider can actually condition on. Honest capability flags, checked before generating. */
export interface MidiGenerationCapabilities {
  /** Modes the provider performs for real. Others must be refused with MidiGenerationCapabilityError. */
  modes: readonly MidiGenerationMode[];
  /** true only if existing project MIDI is fed to the model as conditioning. */
  conditionsOnMidi: boolean;
  /** true if the model reads project context (tracks, arrangement) beyond text. */
  conditionsOnProject: boolean;
}

/** Free-text musical intent written by the agent. Passed to the caption verbatim; never interpreted. */
export interface MidiCaptionDetails {
  /** The instrument parts to write, e.g. ["drums", "bass guitar", "electric piano"], as the agent names them. */
  parts?: Array<{ name: string; role?: string | undefined }> | undefined;
  style?: string | undefined;
  mood?: string | undefined;
  rhythm?: string | undefined;
  harmony?: string | undefined;
  /** What this phrase is within the piece, e.g. "an 8 bar verse". */
  section?: string | undefined;
  /** How the parts relate, in the agent's words. */
  relationships?: string | undefined;
}

export interface MidiGenerationRequest {
  /** Main caption written by the agent. */
  prompt: string;
  details?: MidiCaptionDetails | undefined;
  tempo: number;
  key?: string | undefined;
  timeSignature: string;
  bars: number;
  mode: MidiGenerationMode;
  context?: MidiGenerationContext | undefined;
  seed?: number | undefined;
  temperature?: number | undefined;
  /** Optional hard bound on generated tokens (technical). */
  maxTokens?: number | undefined;
}

/** One instrument line of the generated MIDI. Note ticks are PPQ 480 from the start of the generation. */
export interface GeneratedMidiPart {
  index: number;
  name: string;
  /** General MIDI instrument name (or "Drum kit"). */
  instrument: string;
  /** Bars this part covers, counted from the first bar. */
  bars: number;
  program: number;
  isDrum: boolean;
  notes: MidiNoteEvent[];
}

/** Explicit facts about what was asked for versus what the model produced. */
export interface MidiGenerationMeta {
  requestedBars: number;
  /** Bars covered by the notes kept (after trimming to the requested window). */
  actualBars: number;
  /** Bars the model wrote before trimming. */
  generatedBars: number;
  requestedTempo: number;
  /** Tempo found in the generated MIDI (undefined if none). */
  generatedTempo?: number | undefined;
  requestedTimeSignature: string;
  generatedTimeSignature?: string | undefined;
  tokenBudget: number;
  seed?: number | undefined;
  caption: string;
}

export interface MidiGenerationResult {
  /** All parts flattened, for consumers that only want notes. */
  notes: MidiNoteEvent[];
  parts: GeneratedMidiPart[];
  tempo: number;
  timeSignature: string;
  source: 'text2midi';
  device: string;
  elapsedMs: number;
  /** Original .mid bytes (base64) as produced by the model. */
  midiBase64?: string | undefined;
  warnings: string[];
  generation: MidiGenerationMeta;
}

export interface MidiGenerationProvider {
  readonly id: string;
  readonly capabilities: MidiGenerationCapabilities;
  generate(request: MidiGenerationRequest): Promise<MidiGenerationResult>;
}

/** Wire format of the Python sidecar's /generate response `midi` object. */
export interface SidecarMidi {
  ppq: number;
  tempos: Array<{ tick: number; bpm: number }>;
  timeSignatures: Array<{ tick: number; numerator: number; denominator: number }>;
  tracks: Array<{
    index: number;
    name: string;
    program: number;
    isDrum: boolean;
    notes: Array<{ pitch: number; startTick: number; durationTicks: number; velocity: number }>;
  }>;
  midiBase64?: string | undefined;
}

export type SidecarResponse =
  | { ok: true; device: string; elapsedMs: number; midi: SidecarMidi }
  | { ok: false; error: string };

export interface SidecarRequest {
  caption: string;
  maxLen: number;
  temperature: number;
  seed: number | null;
}

/** Sends one request to the sidecar (implemented in the Electron main process, reached over IPC). */
export type SidecarTransport = (req: SidecarRequest) => Promise<SidecarResponse>;

/** Live state of a running generation, pushed from the Electron main process. Values come from the sidecar. */
export type MidiGenProgressEvent =
  | { phase: 'starting' } // sidecar process is launching / loading the model: no token count exists yet
  | { phase: 'running'; done: number; total: number }
  | { phase: 'done' }
  | { phase: 'failed'; error: string };

export class MidiGenerationUnavailableError extends Error {
  constructor(detail?: string) {
    super(detail ? `Text2MIDI is unavailable. ${detail}` : 'Text2MIDI is unavailable.');
    this.name = 'MidiGenerationUnavailableError';
  }
}

/** The provider cannot do what was asked (e.g. MIDI-conditioned editing on a text-only model). */
export class MidiGenerationCapabilityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MidiGenerationCapabilityError';
  }
}

export class MidiValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MidiValidationError';
  }
}
