import { readFile } from 'node:fs/promises';

import {
  selectTranscriptionPart,
  type TimedTranscriptionNote
} from '../../common/generateInstrument';
import type { MidiSkipReason } from '../../common/types';
import { transcribeInstrumentAudio } from './controlPlaneClient';

export interface InstrumentAudioTranscriptionInput {
  filePath: string;
  durationMs: number;
  expectedDurationMs: number;
  bars: number;
  bpm: number;
  beatsPerBar?: number;
  instrumentHint: string;
  allParts?: boolean;
}

export interface TranscribedArrangementPart {
  instrument: string;
  notes: TimedTranscriptionNote[];
}

export interface InstrumentAudioTranscriptionResult {
  notes: TimedTranscriptionNote[];
  parts?: TranscribedArrangementPart[];
  midiFailed: boolean;
  skipReason?: MidiSkipReason;
  transcriptionJobId?: string;
  timingApplied?: string;
  tempoBpm?: number;
}

const SKIP_REASONS: readonly MidiSkipReason[] = [
  'cap',
  'preflight',
  'timeout',
  'upstream',
  'invalid',
  'empty'
];

function asSkipReason(value: unknown): MidiSkipReason | undefined {
  return typeof value === 'string' && (SKIP_REASONS as readonly string[]).includes(value)
    ? (value as MidiSkipReason)
    : undefined;
}

function readTimedNotes(value: unknown): TimedTranscriptionNote[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const notes: TimedTranscriptionNote[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const rec = item as Record<string, unknown>;
    const pitch = typeof rec.pitch === 'number' ? rec.pitch : undefined;
    const start = typeof rec.start === 'number' ? rec.start : undefined;
    const end = typeof rec.end === 'number' ? rec.end : undefined;
    const velocity = typeof rec.velocity === 'number' ? rec.velocity : undefined;
    if (pitch == null || start == null || end == null) {
      continue;
    }
    notes.push({
      pitch,
      start,
      end,
      ...(velocity != null ? { velocity } : {})
    });
  }
  return notes;
}

export class MireloAudioToMidiService {
  async transcribe(input: InstrumentAudioTranscriptionInput): Promise<InstrumentAudioTranscriptionResult> {
    const bytes = await readFile(input.filePath);
    const result = await transcribeInstrumentAudio({
      audioBase64: bytes.toString('base64'),
      mimeType: 'audio/wav',
      durationMs: input.durationMs,
      expectedDurationMs: input.expectedDurationMs,
      bars: input.bars,
      bpm: input.bpm,
      ...(typeof input.beatsPerBar === 'number' ? { beatsPerBar: input.beatsPerBar } : {}),
      instrumentHint: input.instrumentHint,
      ...(input.allParts ? { allParts: true } : {})
    });
    if (!result.ok) {
      return { notes: [], midiFailed: true, skipReason: 'upstream' };
    }
    if (input.allParts) {
      const parts = Array.isArray(result.data?.parts)
        ? result.data.parts.flatMap((part) => {
          const instrument = typeof part?.instrument === 'string' ? part.instrument.trim() : '';
          const notes = readTimedNotes(part?.notes);
          if (!instrument || notes.length === 0) {
            return [];
          }
          return [{ instrument, notes }];
        })
        : [];
      const midiFailed = result.data?.midiFailed === true || parts.length === 0;
      const skipReason = asSkipReason(result.data?.skipReason) ?? (midiFailed ? 'empty' : undefined);
      return {
        notes: [],
        parts,
        midiFailed,
        ...(skipReason ? { skipReason } : {}),
        ...(typeof result.data?.transcriptionJobId === 'string' && result.data.transcriptionJobId
          ? { transcriptionJobId: result.data.transcriptionJobId }
          : {}),
        ...(typeof result.data?.timingApplied === 'string' && result.data.timingApplied
          ? { timingApplied: result.data.timingApplied }
          : {}),
        ...(typeof result.data?.tempoBpm === 'number' ? { tempoBpm: result.data.tempoBpm } : {})
      };
    }
    const selected = selectTranscriptionPart(
      readTimedNotes(result.data?.notes),
      input.instrumentHint
    );
    const midiFailed = result.data?.midiFailed === true || selected.length === 0;
    const skipReason = asSkipReason(result.data?.skipReason) ?? (midiFailed ? 'empty' : undefined);
    return {
      notes: selected,
      midiFailed,
      ...(skipReason ? { skipReason } : {}),
      ...(typeof result.data?.transcriptionJobId === 'string' && result.data.transcriptionJobId
        ? { transcriptionJobId: result.data.transcriptionJobId }
        : {}),
      ...(typeof result.data?.timingApplied === 'string' && result.data.timingApplied
        ? { timingApplied: result.data.timingApplied }
        : {}),
      ...(typeof result.data?.tempoBpm === 'number' ? { tempoBpm: result.data.tempoBpm } : {})
    };
  }
}
