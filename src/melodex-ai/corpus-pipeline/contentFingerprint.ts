import { createHash } from 'node:crypto';

import type { CorpusDocument } from '../corpus/document/types';
import type { NoteEvent } from '../corpus/clips/events';

function collectNotes(doc: CorpusDocument): Array<{
  trackId: string;
  absStart: number;
  note: NoteEvent;
}> {
  const out: Array<{ trackId: string; absStart: number; note: NoteEvent }> = [];
  for (const clip of doc.clips) {
    if (clip.content.kind !== 'midi' && clip.content.kind !== 'hybrid') continue;
    for (const note of clip.content.notes) {
      out.push({
        trackId: String(clip.trackId),
        absStart: clip.startTick + note.startTick,
        note,
      });
    }
  }
  return out;
}

/**
 * Stable content fingerprint for duplicate / ID-reuse detection.
 * One song should always hash the same; different music must not collide by design
 * of document IDs — this fingerprint catches content-level duplicates.
 */
export function contentFingerprint(doc: CorpusDocument): string {
  const notes = collectNotes(doc)
    .map((n) =>
      [
        n.trackId,
        n.absStart,
        n.note.durationTicks,
        n.note.pitch,
        n.note.velocity,
      ].join(':')
    )
    .sort();

  const tempos = doc.timeline.tempoSpans
    .map((s) => `${s.startTick}:${s.bpm}`)
    .sort();
  const meters = doc.timeline.meterSpans
    .map(
      (s) =>
        `${s.startTick}:${s.numerator ?? '?'}/${s.denominator ?? '?'}:${String(s.timeSignatureId)}`
    )
    .sort();
  const roles = doc.tracks
    .map((t) => `${String(t.id)}:${String(t.role)}:${String(t.instrumentId)}`)
    .sort();
  const regions = doc.timeline.regions
    .map((r) => `${r.kind}:${r.span.startTick}:${r.span.lengthTicks}`)
    .sort();

  const payload = [
    String(doc.timeline.ppq),
    tempos.join('|'),
    meters.join('|'),
    roles.join('|'),
    regions.join('|'),
    notes.join('|'),
  ].join('\n');

  return createHash('sha256').update(payload).digest('hex').slice(0, 32);
}

export function iterDocumentNotes(doc: CorpusDocument): Array<{
  trackId: string;
  absStart: number;
  note: NoteEvent;
}> {
  return collectNotes(doc);
}
