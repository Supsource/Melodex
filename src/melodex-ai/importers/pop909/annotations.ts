import type {
  Pop909BeatAnnotation,
  Pop909ChordAnnotation,
  Pop909KeyAnnotation,
  Pop909PhraseAnnotation,
} from './types';

function splitFields(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed) return [];
  return trimmed.split(/\s+/);
}

/**
 * Parse beat_midi.txt / beat_audio.txt.
 * Columns: time_seconds, beat_flag [, bar_flag]
 */
export function parsePop909BeatFile(text: string): Pop909BeatAnnotation[] {
  const out: Pop909BeatAnnotation[] = [];
  for (const line of text.split(/\n/)) {
    const fields = splitFields(line);
    if (fields.length < 2) continue;
    const timeSeconds = Number(fields[0]);
    const beatFlag = Number(fields[1]);
    if (!Number.isFinite(timeSeconds) || !Number.isFinite(beatFlag)) continue;
    const row: Pop909BeatAnnotation = { timeSeconds, beatFlag };
    if (fields.length >= 3) {
      const barFlag = Number(fields[2]);
      if (Number.isFinite(barFlag)) row.barFlag = barFlag;
    }
    out.push(row);
  }
  return out;
}

/**
 * Parse chord_midi.txt / chord_audio.txt.
 * Columns: start_seconds, end_seconds, chord_symbol
 */
export function parsePop909ChordFile(text: string): Pop909ChordAnnotation[] {
  const out: Pop909ChordAnnotation[] = [];
  for (const line of text.split(/\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Symbol may contain spaces rarely; split first two numeric cols, rest is symbol
    const m = /^(\S+)\s+(\S+)\s+(.+)$/.exec(trimmed);
    if (!m) continue;
    const startSeconds = Number(m[1]);
    const endSeconds = Number(m[2]);
    const symbol = m[3]!.trim();
    if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || !symbol) {
      continue;
    }
    out.push({ startSeconds, endSeconds, symbol });
  }
  return out;
}

/**
 * Parse key_audio.txt.
 * Columns: start_seconds, end_seconds, key_symbol
 */
export function parsePop909KeyFile(text: string): Pop909KeyAnnotation[] {
  return parsePop909ChordFile(text).map((r) => ({
    startSeconds: r.startSeconds,
    endSeconds: r.endSeconds,
    symbol: r.symbol,
  }));
}

/**
 * Optional phrase/structure file (research extensions, not in base POP909).
 * Columns: start_seconds, end_seconds, label
 * Labels mapped when possible: intro, verse, chorus, bridge, outro, …
 */
export function parsePop909PhraseFile(text: string): Pop909PhraseAnnotation[] {
  return parsePop909ChordFile(text).map((r) => ({
    startSeconds: r.startSeconds,
    endSeconds: r.endSeconds,
    label: r.symbol,
  }));
}
