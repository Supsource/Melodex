import type { CorpusDocument } from '../../corpus/document/types';
import type { NoteEvent } from '../../corpus/clips/events';
import type { ClipId, TrackId } from '../../corpus/primitives/ids';
import type { CorpusEditOp } from '../types/ops';
import { cloneCorpusDocument } from './clone';

function clampVelocity(v: number): number {
  return Math.max(1, Math.min(127, Math.round(v)));
}

function clipMatches(
  clipId: string,
  trackId: string,
  trackIds: readonly TrackId[],
  clipIds?: readonly ClipId[],
): boolean {
  if (clipIds && clipIds.length > 0) {
    return clipIds.map(String).includes(clipId);
  }
  return trackIds.map(String).includes(trackId);
}

function applyScaleVelocities(
  document: CorpusDocument,
  op: Extract<CorpusEditOp, { kind: 'scale_velocities' }>,
): CorpusDocument {
  const next = cloneCorpusDocument(document);
  next.clips = next.clips.map((clip) => {
    if (!clipMatches(String(clip.id), String(clip.trackId), op.trackIds, op.clipIds)) {
      return clip;
    }
    if (clip.content.kind !== 'midi' && clip.content.kind !== 'hybrid') {
      return clip;
    }
    const notes = clip.content.notes.map((n) => {
      const prev = op.previousByNoteId[String(n.id)];
      const base = typeof prev === 'number' ? prev : n.velocity;
      return { ...n, velocity: clampVelocity(base * op.factor) };
    });
    return {
      ...clip,
      content: { ...clip.content, notes },
    };
  });
  return next;
}

function applySetInstrument(
  document: CorpusDocument,
  op: Extract<CorpusEditOp, { kind: 'set_instrument' }>,
): CorpusDocument {
  const next = cloneCorpusDocument(document);
  next.tracks = next.tracks.map((t) => {
    if (String(t.id) !== String(op.trackId)) return t;
    return {
      ...t,
      instrumentId: op.instrumentId,
      ...(op.nextName ? { name: op.nextName } : {}),
    };
  });
  return next;
}

function applyReplaceNotes(
  document: CorpusDocument,
  op: Extract<CorpusEditOp, { kind: 'replace_clip_notes' }>,
): CorpusDocument {
  const next = cloneCorpusDocument(document);
  next.clips = next.clips.map((clip) => {
    if (String(clip.id) !== String(op.clipId)) return clip;
    if (clip.content.kind === 'empty' || clip.content.kind === 'audio') {
      return {
        ...clip,
        kind: 'midi',
        content: { kind: 'midi', notes: [...op.notes] },
      };
    }
    return {
      ...clip,
      kind: clip.content.kind === 'hybrid' ? 'hybrid' : 'midi',
      content: { ...clip.content, notes: [...op.notes] },
    };
  });
  return next;
}

function applyAddTrack(
  document: CorpusDocument,
  op: Extract<CorpusEditOp, { kind: 'add_track_with_clips' }>,
): CorpusDocument {
  const next = cloneCorpusDocument(document);
  if (next.tracks.some((t) => String(t.id) === String(op.track.id))) {
    return next;
  }
  next.tracks = [...next.tracks, op.track];
  next.clips = [...next.clips, ...op.clips];
  return next;
}

function applyRemoveTrack(
  document: CorpusDocument,
  op: Extract<CorpusEditOp, { kind: 'remove_track_with_clips' }>,
): CorpusDocument {
  const next = cloneCorpusDocument(document);
  const tid = String(op.track.id);
  next.tracks = next.tracks.filter((t) => String(t.id) !== tid);
  next.clips = next.clips.filter((c) => String(c.trackId) !== tid);
  return next;
}

function applySetBpm(
  document: CorpusDocument,
  op: Extract<CorpusEditOp, { kind: 'set_default_bpm' }>,
): CorpusDocument {
  const next = cloneCorpusDocument(document);
  next.timeline = {
    ...next.timeline,
    defaultBpm: op.bpm,
    tempoSpans: next.timeline.tempoSpans.map((span, i) =>
      i === 0 ? { ...span, bpm: op.bpm } : span,
    ),
  };
  return next;
}

/** Apply a single op. Does not invent content outside the op payload. */
export function applyCorpusEditOp(
  document: CorpusDocument,
  op: CorpusEditOp,
): CorpusDocument {
  switch (op.kind) {
    case 'scale_velocities':
      return applyScaleVelocities(document, op);
    case 'set_instrument':
      return applySetInstrument(document, op);
    case 'replace_clip_notes':
      return applyReplaceNotes(document, op);
    case 'add_track_with_clips':
      return applyAddTrack(document, op);
    case 'remove_track_with_clips':
      return applyRemoveTrack(document, op);
    case 'set_default_bpm':
      return applySetBpm(document, op);
    default: {
      const _exhaustive: never = op;
      return _exhaustive;
    }
  }
}

export function applyCorpusEditOps(
  document: CorpusDocument,
  ops: readonly CorpusEditOp[],
): CorpusDocument {
  return ops.reduce((doc, op) => applyCorpusEditOp(doc, op), document);
}

/** Exact inverse for one op (swap previous/next payloads). */
export function invertCorpusEditOp(op: CorpusEditOp): CorpusEditOp {
  switch (op.kind) {
    case 'scale_velocities': {
      // Restore absolute previous velocities via replace_clip_notes is safer;
      // velocity scale inverse uses stored previousByNoteId with factor 1 applied as restore.
      return {
        kind: 'scale_velocities',
        trackIds: op.trackIds,
        ...(op.clipIds ? { clipIds: op.clipIds } : {}),
        factor: 1,
        previousByNoteId: op.previousByNoteId,
      };
    }
    case 'set_instrument':
      return {
        kind: 'set_instrument',
        trackId: op.trackId,
        instrumentId: op.previousInstrumentId,
        previousInstrumentId: op.instrumentId,
        ...(op.nextName !== undefined ? { previousName: op.nextName } : {}),
        ...(op.previousName !== undefined ? { nextName: op.previousName } : {}),
      };
    case 'replace_clip_notes':
      return {
        kind: 'replace_clip_notes',
        clipId: op.clipId,
        notes: op.previousNotes,
        previousNotes: op.notes,
      };
    case 'add_track_with_clips':
      return {
        kind: 'remove_track_with_clips',
        track: op.track,
        clips: op.clips,
      };
    case 'remove_track_with_clips':
      return {
        kind: 'add_track_with_clips',
        track: op.track,
        clips: op.clips,
      };
    case 'set_default_bpm':
      return {
        kind: 'set_default_bpm',
        bpm: op.previousBpm,
        previousBpm: op.bpm,
      };
    default: {
      const _exhaustive: never = op;
      return _exhaustive;
    }
  }
}

export function invertCorpusEditOps(ops: readonly CorpusEditOp[]): CorpusEditOp[] {
  return [...ops].reverse().map(invertCorpusEditOp);
}

/** Capture current velocities for notes in scope (for exact undo of scale). */
export function captureVelocities(
  document: CorpusDocument,
  trackIds: readonly TrackId[],
  clipIds?: readonly ClipId[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const clip of document.clips) {
    if (!clipMatches(String(clip.id), String(clip.trackId), trackIds, clipIds)) {
      continue;
    }
    if (clip.content.kind !== 'midi' && clip.content.kind !== 'hybrid') continue;
    for (const n of clip.content.notes) {
      out[String(n.id)] = n.velocity;
    }
  }
  return out;
}

export function midiNotesOf(document: CorpusDocument, clipId: ClipId): readonly NoteEvent[] {
  const clip = document.clips.find((c) => String(c.id) === String(clipId));
  if (!clip) return [];
  if (clip.content.kind !== 'midi' && clip.content.kind !== 'hybrid') return [];
  return clip.content.notes;
}
