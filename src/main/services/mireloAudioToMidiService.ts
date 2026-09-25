import { readFile, unlink } from 'node:fs/promises';

import {
  selectTranscriptionPart,
  type TimedTranscriptionNote
} from '../../common/generateInstrument';
import {
  barsCoveringDuration,
  planTranscriptionChunks,
  stitchArrangementChunks,
  transcriptionCoverageSec,
  collectArrangementChunks,
  type ChunkInstrumentPart
} from '../../common/transcriptionChunks';
import type { MidiSkipReason } from '../../common/types';
import type {
  ArrangementTranscriptionRequest,
  ArrangementTranscriptionResult,
  AudioToMidiProvider,
  StemTranscriptionRequest,
  StemTranscriptionResult
} from './audioToMidiProvider';
import { uniquePath, writeTranscriptionSlice } from './audioFiles';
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
  performanceTiming?: boolean;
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

function asMidiSkipReason(value: string | undefined): MidiSkipReason {
  return asSkipReason(value) ?? 'empty';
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

export class MireloAudioToMidiService implements AudioToMidiProvider {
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
      ...(input.allParts ? { allParts: true } : {}),
      ...(input.performanceTiming ? { performanceTiming: true } : {})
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

  async transcribeStem(request: StemTranscriptionRequest): Promise<StemTranscriptionResult> {
    let slicePath = request.filePath;
    if (request.needsSlice) {
      slicePath = uniquePath(request.outputDir, `${request.fileStem}_transcribe.wav`);
      await writeTranscriptionSlice(request.filePath, slicePath, request.windowSec);
    }
    try {
      const transcribed = await this.transcribe({
        filePath: slicePath,
        durationMs: Math.max(1, Math.round(Math.min(request.sourceDurationSec, request.windowSec) * 1000)),
        expectedDurationMs: Math.max(1, Math.round(request.expectedDurationSec * 1000)),
        bars: request.bars,
        bpm: request.bpm,
        beatsPerBar: request.beatsPerBar,
        instrumentHint: request.instrumentHint
      });
      return {
        notes: transcribed.notes,
        midiFailed: transcribed.midiFailed,
        ...(transcribed.skipReason ? { skipReason: transcribed.skipReason } : {}),
        ...(transcribed.transcriptionJobId ? { transcriptionJobId: transcribed.transcriptionJobId } : {}),
        ...(transcribed.timingApplied ? { timingApplied: transcribed.timingApplied } : {}),
        ...(typeof transcribed.tempoBpm === 'number' ? { tempoBpm: transcribed.tempoBpm } : {}),
        providerId: 'mirelo'
      };
    } finally {
      if (slicePath !== request.filePath) {
        await unlink(slicePath).catch(() => undefined);
      }
    }
  }

  async transcribeArrangement(
    request: ArrangementTranscriptionRequest,
    onProgress: (message: string) => void
  ): Promise<ArrangementTranscriptionResult> {
    const chunks = planTranscriptionChunks(request.spanSec);
    console.info('[audio-to-midi] transcription plan', {
      sourceSec: Number(request.sourceDurationSec.toFixed(2)),
      spanSec: Number(request.spanSec.toFixed(2)),
      chunks: chunks.length,
      coverageSec: transcriptionCoverageSec(chunks),
      boundaries: chunks.map((chunk) => `${chunk.startSec.toFixed(2)}-${chunk.endSec.toFixed(2)}`).join(',')
    });
    const collected = await collectArrangementChunks(chunks, async (chunk, attempt, kind) => {
      const lengthSec = Math.max(0.1, chunk.endSec - chunk.startSec);
      const needsSlice = chunk.startSec > 0.02 || request.sourceDurationSec - chunk.endSec > 0.05;
      const slicePath = needsSlice
        ? uniquePath(request.outputDir, `${request.fileStem}_transcribe_${chunk.index}_${kind}.wav`)
        : request.filePath;
      onProgress(chunks.length > 1
        ? `Extracting MIDI ${chunk.index + 1} of ${chunks.length}`
        : 'Extracting MIDI');
      console.info('[audio-to-midi] transcription started', {
        chunk: chunk.index + 1,
        chunks: chunks.length,
        attempt,
        kind,
        startSec: chunk.startSec,
        endSec: chunk.endSec
      });
      try {
        if (needsSlice) {
          await writeTranscriptionSlice(request.filePath, slicePath, lengthSec, chunk.startSec);
        }
        const transcribed = await this.transcribe({
          filePath: slicePath,
          durationMs: Math.max(1, Math.round(lengthSec * 1000)),
          expectedDurationMs: Math.max(1, Math.round(lengthSec * 1000)),
          bars: Math.max(1, barsCoveringDuration(lengthSec, request.bpm, request.beatsPerBar)),
          bpm: request.bpm,
          beatsPerBar: request.beatsPerBar,
          instrumentHint: '',
          allParts: true,
          performanceTiming: true
        });
        console.info('[audio-to-midi] transcription completed', {
          chunk: chunk.index + 1,
          attempt,
          kind,
          parts: transcribed.parts?.length ?? 0,
          midiFailed: transcribed.midiFailed,
          skipReason: transcribed.skipReason ?? '',
          transcriptionJobId: transcribed.transcriptionJobId ?? ''
        });
        if (transcribed.midiFailed || !(transcribed.parts?.length)) {
          const skipReason = transcribed.skipReason ?? 'empty';
          console.error('[audio-to-midi] chunk transcription failed', {
            chunk: chunk.index + 1,
            attempt,
            kind,
            startSec: chunk.startSec,
            endSec: chunk.endSec,
            skipReason,
            transcriptionJobId: transcribed.transcriptionJobId ?? ''
          });
          return { value: null, skipReason };
        }
        return {
          value: {
            startSec: chunk.startSec,
            endSec: chunk.endSec,
            jobId: transcribed.transcriptionJobId,
            timingApplied: transcribed.timingApplied,
            parts: transcribed.parts.map((part): ChunkInstrumentPart => ({
              instrument: part.instrument,
              notes: part.notes.map((note) => ({
                pitch: note.pitch,
                start: note.start,
                end: note.end,
                ...(typeof note.velocity === 'number' ? { velocity: note.velocity } : {})
              }))
            }))
          }
        };
      } catch (error) {
        console.error('[audio-to-midi] transcription failed', {
          chunk: chunk.index + 1,
          attempt,
          kind,
          startSec: chunk.startSec,
          endSec: chunk.endSec,
          reason: error instanceof Error ? error.message : 'transcription failed'
        });
        return { value: null, skipReason: 'upstream' as const };
      } finally {
        if (slicePath !== request.filePath) {
          await unlink(slicePath).catch(() => undefined);
        }
      }
    });
    const chunkResults = collected.results;
    if (collected.gaps.length > 0) {
      console.error('[audio-to-midi] transcription incomplete', {
        retainedChunks: chunkResults.length,
        gaps: collected.gaps
      });
    }
    const stitched = stitchArrangementChunks(chunkResults);
    const appliedTimings = [...new Set(chunkResults.flatMap((chunk) => (
      chunk.timingApplied ? [chunk.timingApplied] : []
    )))];
    const timingApplied = appliedTimings.join(',') || undefined;
    console.info('[audio-to-midi] transcription fidelity', {
      timingRequested: 'performance',
      timingApplied: timingApplied ?? '',
      removedDuringStitch: stitched.removedNotes,
      instruments: stitched.instruments
    });
    return {
      parts: stitched.parts,
      midiFailed: stitched.parts.length === 0,
      providerId: 'mirelo',
      chunks: chunkResults.map((chunk) => ({ startSec: chunk.startSec, endSec: chunk.endSec })),
      fidelity: {
        timingRequested: 'performance',
        removedDuringStitch: stitched.removedNotes,
        instruments: stitched.instruments
      },
      ...(timingApplied ? { timingApplied } : {}),
      ...(collected.gaps.length > 0
        ? {
          gaps: collected.gaps.map((gap) => ({
            startSec: gap.startSec,
            endSec: gap.endSec,
            ...(gap.skipReason ? { skipReason: asMidiSkipReason(gap.skipReason) } : {})
          }))
        }
        : {}),
      ...(stitched.parts.length === 0
        ? { skipReason: asMidiSkipReason(collected.gaps[0]?.skipReason) }
        : {}),
      ...(chunkResults.some((chunk) => chunk.jobId)
        ? { transcriptionJobId: chunkResults.map((chunk) => chunk.jobId).filter(Boolean).join(',') }
        : {})
    };
  }
}
