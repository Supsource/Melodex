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

function dedupeBoundaryNotes(notes: ChunkNote[], toleranceSec: number): ChunkNote[] {
  const sorted = [...notes].sort((left, right) => left.start - right.start || left.pitch - right.pitch);
  const kept: ChunkNote[] = [];
  for (const note of sorted) {
    if (!(note.end > note.start)) {
      continue;
    }
    const match = kept.findIndex((existing) => (
      existing.pitch === note.pitch && Math.abs(existing.start - note.start) <= toleranceSec
    ));
    if (match < 0) {
      kept.push(note);
      continue;
    }
    const existing = kept[match]!;
    if (note.end - note.start > existing.end - existing.start) {
      kept[match] = note;
    }
  }
  return kept.sort((left, right) => left.start - right.start || left.pitch - right.pitch);
}

export function stitchArrangementChunks(
  chunks: ReadonlyArray<{ startSec: number; parts: readonly ChunkInstrumentPart[] }>,
  toleranceSec = 0.12
): ChunkInstrumentPart[] {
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
  return [...grouped.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([instrument, notes]) => ({
      instrument,
      notes: dedupeBoundaryNotes(notes, toleranceSec)
    }));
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
