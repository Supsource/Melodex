import type { CorpusDocument } from '../../corpus/document/types';
import type { CorpusClip } from '../../corpus/clips/types';
import type { CorpusTrack } from '../../corpus/tracks/types';
import type { NoteEvent, ControlEvent } from '../../corpus/clips/events';
import type { TempoSpan, MeterSpan, ArrangementRegion } from '../../corpus/timeline/types';
import type { HarmonySpan } from '../../corpus/harmony/types';

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Deterministic track order: order asc, then id. */
export function sortTracks(tracks: readonly CorpusTrack[]): CorpusTrack[] {
  return [...tracks].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return cmpStr(String(a.id), String(b.id));
  });
}

/** Deterministic clip order: trackId, startTick, id. */
export function sortClips(clips: readonly CorpusClip[]): CorpusClip[] {
  return [...clips].sort((a, b) => {
    const t = cmpStr(String(a.trackId), String(b.trackId));
    if (t !== 0) return t;
    if (a.startTick !== b.startTick) return a.startTick - b.startTick;
    return cmpStr(String(a.id), String(b.id));
  });
}

/** Deterministic note order: startTick, pitch, id. */
export function sortNotes(notes: readonly NoteEvent[]): NoteEvent[] {
  return [...notes].sort((a, b) => {
    if (a.startTick !== b.startTick) return a.startTick - b.startTick;
    if (a.pitch !== b.pitch) return a.pitch - b.pitch;
    return cmpStr(String(a.id), String(b.id));
  });
}

export function sortControls(controls: readonly ControlEvent[]): ControlEvent[] {
  return [...controls].sort((a, b) => {
    if (a.startTick !== b.startTick) return a.startTick - b.startTick;
    const ca = String(a.controller);
    const cb = String(b.controller);
    const c = cmpStr(ca, cb);
    if (c !== 0) return c;
    return cmpStr(String(a.id), String(b.id));
  });
}

export function sortTempoSpans(spans: readonly TempoSpan[]): TempoSpan[] {
  return [...spans].sort((a, b) => {
    if (a.startTick !== b.startTick) return a.startTick - b.startTick;
    return a.bpm - b.bpm;
  });
}

export function sortMeterSpans(spans: readonly MeterSpan[]): MeterSpan[] {
  return [...spans].sort((a, b) => {
    if (a.startTick !== b.startTick) return a.startTick - b.startTick;
    return cmpStr(String(a.timeSignatureId), String(b.timeSignatureId));
  });
}

export function sortRegions(regions: readonly ArrangementRegion[]): ArrangementRegion[] {
  return [...regions].sort((a, b) => {
    if (a.span.startTick !== b.span.startTick) return a.span.startTick - b.span.startTick;
    return cmpStr(String(a.id), String(b.id));
  });
}

export function sortHarmonySpans(spans: readonly HarmonySpan[]): HarmonySpan[] {
  return [...spans].sort((a, b) => {
    if (a.span.startTick !== b.span.startTick) return a.span.startTick - b.span.startTick;
    return cmpStr(String(a.id), String(b.id));
  });
}

export function sortStrings(values: readonly string[]): string[] {
  return [...values].sort(cmpStr);
}

/** Snapshot used only to document sort policy (no mutation of input). */
export function orderedDocumentView(document: CorpusDocument): {
  tracks: CorpusTrack[];
  clips: CorpusClip[];
} {
  return {
    tracks: sortTracks(document.tracks),
    clips: sortClips(document.clips),
  };
}
