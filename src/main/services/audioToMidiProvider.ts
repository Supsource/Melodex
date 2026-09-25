import type { MidiSkipReason } from '../../common/types';
import type { TimedTranscriptionNote } from '../../common/generateInstrument';

export interface AudioToMidiNote {
  pitch: number;
  start: number;
  end: number;
  velocity?: number;
}

export interface AudioToMidiPart {
  instrument: string;
  notes: AudioToMidiNote[];
}

export interface ArrangementTranscriptionRequest {
  filePath: string;
  sourceDurationSec: number;
  spanSec: number;
  bpm: number;
  beatsPerBar: number;
  outputDir: string;
  fileStem: string;
}

export interface ArrangementTranscriptionResult {
  parts: AudioToMidiPart[];
  midiFailed: boolean;
  skipReason?: MidiSkipReason;
  transcriptionJobId?: string;
  timingApplied?: string;
  providerId?: string;
  chunks: Array<{ startSec: number; endSec: number }>;
  /** Sections that stayed without notes after retry. Successful sections are still returned. */
  gaps?: Array<{ startSec: number; endSec: number; skipReason?: MidiSkipReason }>;
  fidelity?: {
    timingRequested: 'performance';
    removedDuringStitch: number;
    instruments: Array<{ instrument: string; rawNotes: number; stitchedNotes: number }>;
  };
}

export interface StemTranscriptionRequest {
  filePath: string;
  sourceDurationSec: number;
  windowSec: number;
  expectedDurationSec: number;
  bars: number;
  bpm: number;
  beatsPerBar: number;
  instrumentHint: string;
  outputDir: string;
  fileStem: string;
  needsSlice: boolean;
}

export interface StemTranscriptionResult {
  notes: TimedTranscriptionNote[];
  midiFailed: boolean;
  skipReason?: MidiSkipReason;
  transcriptionJobId?: string;
  timingApplied?: string;
  tempoBpm?: number;
  providerId?: string;
}

/**
 * Turns generated audio into timed notes.
 * Lyria does not call a specific transcription vendor. The app supplies an implementation.
 */
export interface AudioToMidiProvider {
  transcribeArrangement(
    request: ArrangementTranscriptionRequest,
    onProgress: (message: string) => void
  ): Promise<ArrangementTranscriptionResult>;
  transcribeStem(request: StemTranscriptionRequest): Promise<StemTranscriptionResult>;
}
