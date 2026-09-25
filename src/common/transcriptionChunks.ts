export const MIRELO_MAX_CHUNK_SECONDS = 59;
export const MIRELO_CHUNK_OVERLAP_SECONDS = 1;

export interface TranscriptionChunk {
  index: number;
  startSec: number;
  endSec: number;
}

export interface ChunkNote {
  pitch: number;
  start: number;
  end: number;
  velocity?: number;
}

export interface ChunkInstrumentPart {
  instrument: string;
  notes: ChunkNote[];
}

function roundMillis(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const remain = total % 60;
  return `${minutes}:${remain.toString().padStart(2, '0')}`;
}

export class ChunkTranscriptionError extends Error {
  readonly chunk: TranscriptionChunk;

  constructor(chunk: TranscriptionChunk) {
    super(
      `I generated the arrangement, but couldn't convert ${formatClock(chunk.startSec)}–${formatClock(chunk.endSec)} into editable MIDI.`
    );
    this.name = 'ChunkTranscriptionError';
    this.chunk = chunk;
  }
}

/** Cover `durationSec` with chunks that stay inside Mirelo's per-job limit. */
export function planTranscriptionChunks(
  durationSec: number,
  maxSeconds = MIRELO_MAX_CHUNK_SECONDS,
  overlapSec = MIRELO_CHUNK_OVERLAP_SECONDS
): TranscriptionChunk[] {
  const duration = Number.isFinite(durationSec) ? Math.max(0, durationSec) : 0;
  const limit = Math.max(1, maxSeconds);
  if (duration <= 0) {
    return [];
  }
  if (duration <= limit + 0.02) {
    return [{ index: 0, startSec: 0, endSec: roundMillis(duration) }];
  }
  const overlap = Math.min(Math.max(0, overlapSec), limit / 2);
  const chunks: TranscriptionChunk[] = [];
  let start = 0;
  while (chunks.length < 64 && start < duration - 0.02) {
    const end = Math.min(duration, start + limit);
    chunks.push({ index: chunks.length, startSec: roundMillis(start), endSec: roundMillis(end) });
    if (end >= duration - 0.02) {
      break;
    }
    const next = end - overlap;
    if (next <= start + 0.05) {
      break;
    }
    start = next;
  }
  return chunks;
}

export function transcriptionCoverageSec(chunks: readonly TranscriptionChunk[]): number {
  return roundMillis(chunks.reduce((sum, chunk) => sum + Math.max(0, chunk.endSec - chunk.startSec), 0));
}

export function barsCoveringDuration(durationSec: number, bpm: number, beatsPerBar = 4): number {
  const barSec = (Math.max(1, beatsPerBar) * 60) / Math.max(1, bpm);
  if (!(durationSec > 0) || !Number.isFinite(barSec) || barSec <= 0) {
    return 1;
  }
  return Math.max(1, Math.ceil((durationSec - 0.001) / barSec));
}

function normalizeInstrument(label: string): string {
  return label.trim().toLowerCase().replace(/-/g, '_');
}

export interface StitchInstrumentStats {
  instrument: string;
  rawNotes: number;
  stitchedNotes: number;
}

export interface StitchedArrangement {
  parts: ChunkInstrumentPart[];
  removedNotes: number;
  instruments: StitchInstrumentStats[];
}

function overlapRegions(
  chunks: ReadonlyArray<{ startSec: number; endSec: number }>
): Array<{ start: number; end: number }> {
  const sorted = [...chunks].sort((left, right) => left.startSec - right.startSec || left.endSec - right.endSec);
  const regions: Array<{ start: number; end: number }> = [];
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const current = sorted[index]!;
    const next = sorted[index + 1]!;
    if (next.startSec < current.endSec) {
      regions.push({ start: next.startSec, end: current.endSec });
    }
  }
  return regions;
}

function startsInOverlap(
  start: number,
  regions: ReadonlyArray<{ start: number; end: number }>,
  toleranceSec: number
): boolean {
  return regions.some((region) => start >= region.start - toleranceSec && start <= region.end + toleranceSec);
}

function dedupeOverlapNotes(
  notes: ChunkNote[],
  regions: ReadonlyArray<{ start: number; end: number }>,
  toleranceSec: number
): ChunkNote[] {
  const kept: ChunkNote[] = [];
  const boundary: ChunkNote[] = [];
  for (const note of notes) {
    if (!(note.end > note.start)) {
      continue;
    }
    if (startsInOverlap(note.start, regions, toleranceSec)) {
      boundary.push(note);
      continue;
    }
    kept.push(note);
  }
  const deduped: ChunkNote[] = [];
  for (const note of boundary.sort((left, right) => left.start - right.start || left.pitch - right.pitch)) {
    const match = deduped.findIndex((existing) => (
      existing.pitch === note.pitch && Math.abs(existing.start - note.start) <= toleranceSec
    ));
    if (match < 0) {
      deduped.push(note);
      continue;
    }
    const existing = deduped[match]!;
    if (note.end - note.start > existing.end - existing.start) {
      deduped[match] = note;
    }
  }
  return [...kept, ...deduped].sort((left, right) => left.start - right.start || left.pitch - right.pitch);
}

export function stitchArrangementChunks(
  chunks: ReadonlyArray<{ startSec: number; endSec: number; parts: readonly ChunkInstrumentPart[] }>,
  toleranceSec = 0.12
): StitchedArrangement {
  const regions = overlapRegions(chunks);
  const grouped = new Map<string, ChunkNote[]>();
  for (const chunk of chunks) {
    for (const part of chunk.parts) {
      const instrument = normalizeInstrument(part.instrument);
      if (!instrument) {
        continue;
      }
      const list = grouped.get(instrument) ?? [];
      for (const note of part.notes) {
        list.push({
          pitch: note.pitch,
          start: note.start + chunk.startSec,
          end: note.end + chunk.startSec,
          ...(typeof note.velocity === 'number' ? { velocity: note.velocity } : {})
        });
      }
      grouped.set(instrument, list);
    }
  }
  const instruments: StitchInstrumentStats[] = [];
  const parts = [...grouped.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([instrument, notes]) => {
      const stitched = dedupeOverlapNotes(notes, regions, toleranceSec);
      instruments.push({
        instrument,
        rawNotes: notes.length,
        stitchedNotes: stitched.length
      });
      return { instrument, notes: stitched };
    });
  const rawNotes = instruments.reduce((sum, instrument) => sum + instrument.rawNotes, 0);
  const stitchedNotes = instruments.reduce((sum, instrument) => sum + instrument.stitchedNotes, 0);
  return {
    parts,
    removedNotes: rawNotes - stitchedNotes,
    instruments
  };
}

export async function transcribeChunksWithRetry<T>(
  chunks: readonly TranscriptionChunk[],
  run: (chunk: TranscriptionChunk, attempt: number) => Promise<T | null>
): Promise<T[]> {
  const results: T[] = [];
  for (const chunk of chunks) {
    let value: T | null = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      value = await run(chunk, attempt);
      if (value != null) {
        break;
      }
    }
    if (value == null) {
      throw new ChunkTranscriptionError(chunk);
    }
    results.push(value);
  }
  return results;
}

/** A tail shorter than this is retried once more with a longer leading context. */
export const SHORT_TAIL_SECONDS = 12;
/** Expanded tail jobs stay well under the provider's per-job limit. */
export const EXPANDED_TAIL_SECONDS = 15;

export interface TranscriptionGap {
  startSec: number;
  endSec: number;
  skipReason?: string;
}

export interface ChunkRunOutcome<T> {
  value: T | null;
  skipReason?: string;
}

/**
 * A short final slice often returns no notes. Pull the start earlier so the
 * provider hears the preceding phrase, without exceeding the per-job limit.
 */
export function expandedTailChunk(chunk: TranscriptionChunk): TranscriptionChunk | null {
  const length = chunk.endSec - chunk.startSec;
  if (!(length > 0) || length > SHORT_TAIL_SECONDS) {
    return null;
  }
  const startSec = roundMillis(Math.max(0, chunk.endSec - EXPANDED_TAIL_SECONDS));
  if (startSec >= chunk.startSec - 0.05) {
    return null;
  }
  if (chunk.endSec - startSec > MIRELO_MAX_CHUNK_SECONDS) {
    return null;
  }
  return { index: chunk.index, startSec, endSec: chunk.endSec };
}

/**
 * Transcribe each chunk independently. A failed chunk is retried once.
 * A short final chunk then gets one expanded-boundary retry. Successful
 * chunks are never run again. A permanent failure becomes a gap instead of
 * discarding the chunks that already succeeded.
 */
export async function collectArrangementChunks<T>(
  chunks: readonly TranscriptionChunk[],
  run: (
    chunk: TranscriptionChunk,
    attempt: number,
    kind: 'original' | 'expanded'
  ) => Promise<ChunkRunOutcome<T>>
): Promise<{ results: T[]; gaps: TranscriptionGap[] }> {
  const results: T[] = [];
  const gaps: TranscriptionGap[] = [];
  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index]!;
    let outcome = await run(chunk, 1, 'original');
    if (outcome.value == null) {
      outcome = await run(chunk, 2, 'original');
    }
    if (outcome.value == null && index === chunks.length - 1) {
      const expanded = expandedTailChunk(chunk);
      if (expanded) {
        const expandedOutcome = await run(expanded, 1, 'expanded');
        if (expandedOutcome.value != null) {
          results.push(expandedOutcome.value);
          continue;
        }
        outcome = {
          value: null,
          ...(expandedOutcome.skipReason ?? outcome.skipReason
            ? { skipReason: expandedOutcome.skipReason ?? outcome.skipReason }
            : {})
        };
      }
    }
    if (outcome.value == null) {
      gaps.push({
        startSec: chunk.startSec,
        endSec: chunk.endSec,
        ...(outcome.skipReason ? { skipReason: outcome.skipReason } : {})
      });
      continue;
    }
    results.push(outcome.value);
  }
  return { results, gaps };
}

function transcriptionFailureDetail(skipReason?: string): string {
  switch (skipReason) {
    case 'empty':
      return ' The transcription completed with no notes.';
    case 'upstream':
      return ' The transcription service returned an error.';
    case 'timeout':
      return ' The transcription timed out.';
    case 'invalid':
      return ' The audio slice was rejected.';
    case 'preflight':
      return ' The transcription service ran out of credits for the rest of the song.';
    case 'cap':
      return ' The section exceeded the transcription limit.';
    default:
      return '';
  }
}

export function partialMidiMessage(
  gaps: readonly TranscriptionGap[],
  sourceDurationSec: number
): string {
  const detail = transcriptionFailureDetail(gaps[gaps.length - 1]?.skipReason);
  const onlyTail = gaps.length === 1
    && gaps[0]!.endSec >= sourceDurationSec - 0.05
    && gaps[0]!.startSec > 0;
  if (onlyTail) {
    const seconds = Math.max(1, Math.round(gaps[0]!.endSec - gaps[0]!.startSec));
    return `Generated editable MIDI for most of the song. The final ${seconds} seconds could not be transcribed.${detail}`;
  }
  const ranges = gaps.map((gap) => `${formatClock(gap.startSec)}–${formatClock(gap.endSec)}`).join(', ');
  return `Generated editable MIDI for most of the song. ${ranges} could not be transcribed.${detail}`;
}
