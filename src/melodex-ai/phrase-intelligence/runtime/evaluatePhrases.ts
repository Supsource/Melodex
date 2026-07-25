/**
 * Milestone 18 — phrase segmentation + evaluation for melodies.
 * Optimises for memorable motifs, not note count.
 */

export interface PhraseNote {
  readonly pitch: number;
  readonly velocity: number;
  readonly startTick: number;
  readonly durationTicks: number;
}

export interface MelodicPhrase {
  readonly notes: readonly PhraseNote[];
  readonly startTick: number;
  readonly endTick: number;
  readonly lengthBeats: number;
}

export interface PhraseMetrics {
  readonly motifCount: number;
  readonly repeatedMotifs: number;
  readonly phraseCount: number;
  readonly phraseLengthsBeats: readonly number[];
  readonly meanPhraseLengthBeats: number;
  readonly phraseSimilarity: number;
  readonly phraseDiversity: number;
  readonly cadenceLocations: readonly number[];
  readonly phraseBoundaryCount: number;
}

const PPQ = 480;
const SIXTEENTH = PPQ / 4;
const DEFAULT_GAP = PPQ / 2;
const MAX_MOTIF = 5;

function motifKey(notes: readonly PhraseNote[]): string | null {
  if (notes.length < 2) return null;
  const window = notes.slice(0, MAX_MOTIF);
  const contour = [];
  for (let i = 1; i < window.length; i++) {
    contour.push(window[i]!.pitch - window[i - 1]!.pitch);
  }
  const rhythm = window.map((n) => Math.max(1, Math.floor(n.durationTicks / SIXTEENTH)));
  return `c${contour.join(',')}|r${rhythm.join(',')}`;
}

/** Segment notes into phrases at rest gaps. */
export function extractPhrasesFromNotes(
  notes: readonly PhraseNote[],
  options: { gapTicks?: number; minNotes?: number } = {},
): MelodicPhrase[] {
  const gapTicks = options.gapTicks ?? DEFAULT_GAP;
  const minNotes = options.minNotes ?? 2;
  if (notes.length === 0) return [];
  const ordered = [...notes].sort(
    (a, b) => a.startTick - b.startTick || a.pitch - b.pitch,
  );
  const groups: PhraseNote[][] = [[ordered[0]!]];
  for (let i = 1; i < ordered.length; i++) {
    const note = ordered[i]!;
    const prev = groups[groups.length - 1]![groups[groups.length - 1]!.length - 1]!;
    const prevEnd = prev.startTick + prev.durationTicks;
    if (note.startTick - prevEnd >= gapTicks) {
      groups.push([note]);
    } else {
      groups[groups.length - 1]!.push(note);
    }
  }
  const phrases: MelodicPhrase[] = [];
  for (const group of groups) {
    if (group.length < minNotes) continue;
    const startTick = group[0]!.startTick;
    const endTick = Math.max(...group.map((n) => n.startTick + n.durationTicks));
    phrases.push({
      notes: group,
      startTick,
      endTick,
      lengthBeats: (endTick - startTick) / PPQ,
    });
  }
  return phrases;
}

export function evaluateMelodyPhrases(
  notes: readonly PhraseNote[],
  options: { bars?: number; phrases?: readonly MelodicPhrase[] } = {},
): PhraseMetrics {
  const phrases = options.phrases ?? extractPhrasesFromNotes(notes);
  const keys = phrases
    .map((p) => motifKey(p.notes))
    .filter((k): k is string => Boolean(k));
  const counts = new Map<string, number>();
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
  const motifCount = counts.size;
  let repeatedMotifs = 0;
  for (const c of counts.values()) if (c >= 2) repeatedMotifs += 1;

  const lengths = phrases.map((p) => Math.round(p.lengthBeats * 100) / 100);
  const mean =
    lengths.length > 0
      ? Math.round((lengths.reduce((a, b) => a + b, 0) / lengths.length) * 100) / 100
      : 0;

  let similarity = 0;
  if (keys.length >= 2) {
    let same = 0;
    let total = 0;
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        total += 1;
        if (keys[i] === keys[j]) same += 1;
      }
    }
    similarity = total > 0 ? Math.round((same / total) * 1000) / 1000 : 0;
  }
  const diversity =
    keys.length > 0
      ? Math.round((new Set(keys).size / keys.length) * 1000) / 1000
      : 0;

  const tpb = PPQ * 4;
  const cadenceLocations: number[] = [];
  for (const p of phrases) {
    const bar = Math.floor(p.endTick / tpb) + 1;
    if (!cadenceLocations.includes(bar)) cadenceLocations.push(bar);
  }

  return {
    motifCount,
    repeatedMotifs,
    phraseCount: phrases.length,
    phraseLengthsBeats: lengths,
    meanPhraseLengthBeats: mean,
    phraseSimilarity: similarity,
    phraseDiversity: diversity,
    cadenceLocations,
    phraseBoundaryCount: phrases.length,
  };
}

export function leadNotesFromCorpusLike(document: {
  tracks: readonly { id: unknown; role?: unknown; name?: string }[];
  clips: readonly {
    trackId: unknown;
    startTick: number;
    content: { kind: string; notes?: readonly {
      pitch: number;
      velocity?: number;
      startTick: number;
      durationTicks: number;
    }[] };
  }[];
}): PhraseNote[] {
  const leadIds = new Set(
    document.tracks
      .filter((t) => {
        const role = String(t.role ?? '');
        const name = String(t.name ?? '').toLowerCase();
        return (
          role === 'role.lead' ||
          role === 'role.melody' ||
          name === 'lead' ||
          name === 'melody'
        );
      })
      .map((t) => String(t.id)),
  );
  const notes: PhraseNote[] = [];
  for (const clip of document.clips) {
    if (!leadIds.has(String(clip.trackId))) continue;
    if (clip.content.kind !== 'midi' && clip.content.kind !== 'hybrid') continue;
    for (const n of clip.content.notes ?? []) {
      notes.push({
        pitch: n.pitch,
        velocity: n.velocity ?? 80,
        startTick: clip.startTick + n.startTick,
        durationTicks: Math.max(1, n.durationTicks),
      });
    }
  }
  return notes;
}
