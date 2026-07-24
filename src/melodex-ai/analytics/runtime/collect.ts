import type { CorpusDocument } from '../../corpus/document/types';
import type { NoteEvent } from '../../corpus/clips/events';
import type { Tick } from '../../corpus/primitives/time';

export interface LocatedNote {
  readonly note: NoteEvent;
  readonly clipIndex: number;
  readonly noteIndex: number;
  readonly path: string;
}

/** Collect all MIDI/hybrid notes with stable paths. */
export function collectNotes(document: CorpusDocument): LocatedNote[] {
  const out: LocatedNote[] = [];
  document.clips.forEach((clip, clipIndex) => {
    if (clip.content.kind !== 'midi' && clip.content.kind !== 'hybrid') {
      return;
    }
    clip.content.notes.forEach((note, noteIndex) => {
      out.push({
        note,
        clipIndex,
        noteIndex,
        path: `/clips/${clipIndex}/content/notes/${noteIndex}`,
      });
    });
  });
  return out;
}

/**
 * Duration policy (deterministic):
 * 1. timeline.lengthTicks when set
 * 2. else max of clip ends, region ends, harmony ends, tempo span ends
 * 3. else 0
 */
export function estimateDurationTicks(document: CorpusDocument): Tick {
  if (document.timeline.lengthTicks !== undefined) {
    return document.timeline.lengthTicks;
  }

  let max = 0;
  for (const clip of document.clips) {
    max = Math.max(max, clip.startTick + clip.lengthTicks);
  }
  for (const region of document.timeline.regions) {
    max = Math.max(max, region.span.startTick + region.span.lengthTicks);
  }
  for (const span of document.harmony.spans) {
    max = Math.max(max, span.span.startTick + span.span.lengthTicks);
  }
  for (const tempo of document.timeline.tempoSpans) {
    if (tempo.endTick !== undefined) {
      max = Math.max(max, tempo.endTick);
    } else {
      max = Math.max(max, tempo.startTick);
    }
  }
  for (const meter of document.timeline.meterSpans) {
    if (meter.endTick !== undefined) {
      max = Math.max(max, meter.endTick);
    } else {
      max = Math.max(max, meter.startTick);
    }
  }
  return max;
}

/** Tick coverage of clips against declared length (0–1). */
export function clipCoverageRatio(document: CorpusDocument, durationTicks: number): number {
  if (durationTicks <= 0) return 1;
  // Approximate union coverage with a simple tick occupancy set is expensive;
  // use sum of clip lengths capped at duration (overcount overlaps — OK for sparse signal).
  let covered = 0;
  for (const clip of document.clips) {
    const start = Math.max(0, clip.startTick);
    const end = Math.min(durationTicks, clip.startTick + clip.lengthTicks);
    if (end > start) covered += end - start;
  }
  return Math.min(1, covered / durationTicks);
}
