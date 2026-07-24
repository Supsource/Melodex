import type { CorpusDocument } from '../../corpus/document/types';
import type { CorpusMetadata } from '../../corpus/metadata/types';
import type {
  CorpusDiff,
  CorpusDiffEntry,
  CorpusDiffSummary,
} from '../diff/types';
import type { ClipLocation, NoteLocation } from '../locations/types';
import { buildCorpusIndex } from './indexDocument';

function metadataSnapshot(meta: CorpusMetadata): Record<string, unknown> {
  return {
    title: meta.title,
    description: meta.description ?? null,
    genreIds: [...(meta.genreIds ?? [])].map(String).sort(),
    moodIds: [...(meta.moodIds ?? [])].map(String).sort(),
    tags: [...(meta.tags ?? [])].sort(),
    locale: meta.locale ?? null,
  };
}

function metadataEqual(a: CorpusMetadata, b: CorpusMetadata): boolean {
  return JSON.stringify(metadataSnapshot(a)) === JSON.stringify(metadataSnapshot(b));
}

function clipShape(loc: ClipLocation): string {
  return JSON.stringify({
    trackId: String(loc.trackId),
    startTick: loc.startTick,
    lengthTicks: loc.lengthTicks,
    kind: loc.kind,
    noteCount: loc.noteCount,
  });
}

function noteShape(loc: NoteLocation): string {
  return JSON.stringify({
    clipId: String(loc.clipId),
    trackId: String(loc.trackId),
    startTick: loc.startTick,
    durationTicks: loc.durationTicks,
    pitch: loc.pitch,
    velocity: loc.velocity,
  });
}

function countSummary(entries: readonly CorpusDiffEntry[]): CorpusDiffSummary {
  let addedNotes = 0;
  let removedNotes = 0;
  let changedNotes = 0;
  let addedClips = 0;
  let removedClips = 0;
  let changedClips = 0;
  let metadataChanges = 0;
  let trackChanges = 0;

  for (const e of entries) {
    switch (e.kind) {
      case 'note_added':
        addedNotes += 1;
        break;
      case 'note_removed':
        removedNotes += 1;
        break;
      case 'note_changed':
        changedNotes += 1;
        break;
      case 'clip_added':
        addedClips += 1;
        break;
      case 'clip_removed':
        removedClips += 1;
        break;
      case 'clip_changed':
        changedClips += 1;
        break;
      case 'metadata':
        metadataChanges += 1;
        break;
      case 'track_added':
      case 'track_removed':
      case 'track_changed':
        trackChanges += 1;
        break;
    }
  }

  return {
    addedNotes,
    removedNotes,
    changedNotes,
    addedClips,
    removedClips,
    changedClips,
    metadataChanges,
    trackChanges,
    total: entries.length,
  };
}

/**
 * Compare two CorpusDocuments. Deterministic entry order by path then kind.
 */
export function diffCorpusDocuments(
  left: CorpusDocument,
  right: CorpusDocument
): CorpusDiff {
  const leftIndex = buildCorpusIndex(left);
  const rightIndex = buildCorpusIndex(right);
  const entries: CorpusDiffEntry[] = [];

  if (!metadataEqual(left.metadata, right.metadata)) {
    entries.push({
      kind: 'metadata',
      path: '/metadata',
      message: 'Metadata changed',
      before: metadataSnapshot(left.metadata),
      after: metadataSnapshot(right.metadata),
    });
  }

  // Tracks
  const leftTracks = new Set(leftIndex.tracksById.keys());
  const rightTracks = new Set(rightIndex.tracksById.keys());
  for (const id of [...leftTracks].sort()) {
    if (!rightTracks.has(id)) {
      const t = leftIndex.tracksById.get(id)!;
      entries.push({
        kind: 'track_removed',
        path: t.path,
        message: `Track removed: ${id}`,
        trackId: t.trackId,
        before: { name: t.name, role: t.role, instrumentId: t.instrumentId },
      });
    }
  }
  for (const id of [...rightTracks].sort()) {
    if (!leftTracks.has(id)) {
      const t = rightIndex.tracksById.get(id)!;
      entries.push({
        kind: 'track_added',
        path: t.path,
        message: `Track added: ${id}`,
        trackId: t.trackId,
        after: { name: t.name, role: t.role, instrumentId: t.instrumentId },
      });
    } else {
      const a = leftIndex.tracksById.get(id)!;
      const b = rightIndex.tracksById.get(id)!;
      if (
        a.name !== b.name ||
        a.role !== b.role ||
        String(a.instrumentId) !== String(b.instrumentId) ||
        a.order !== b.order
      ) {
        entries.push({
          kind: 'track_changed',
          path: b.path,
          message: `Track changed: ${id}`,
          trackId: b.trackId,
          before: {
            name: a.name,
            role: a.role,
            instrumentId: a.instrumentId,
            order: a.order,
          },
          after: {
            name: b.name,
            role: b.role,
            instrumentId: b.instrumentId,
            order: b.order,
          },
        });
      }
    }
  }

  // Clips
  const addedClips: ClipLocation[] = [];
  const removedClips: ClipLocation[] = [];
  const leftClips = new Set(leftIndex.clipsById.keys());
  const rightClips = new Set(rightIndex.clipsById.keys());

  for (const id of [...leftClips].sort()) {
    if (!rightClips.has(id)) {
      const c = leftIndex.clipsById.get(id)!;
      removedClips.push(c);
      entries.push({
        kind: 'clip_removed',
        path: c.path,
        message: `Clip removed: ${id}`,
        clipId: c.clipId,
        trackId: c.trackId,
        before: {
          startTick: c.startTick,
          lengthTicks: c.lengthTicks,
          kind: c.kind,
        },
      });
    }
  }
  for (const id of [...rightClips].sort()) {
    if (!leftClips.has(id)) {
      const c = rightIndex.clipsById.get(id)!;
      addedClips.push(c);
      entries.push({
        kind: 'clip_added',
        path: c.path,
        message: `Clip added: ${id}`,
        clipId: c.clipId,
        trackId: c.trackId,
        after: {
          startTick: c.startTick,
          lengthTicks: c.lengthTicks,
          kind: c.kind,
        },
      });
    } else {
      const a = leftIndex.clipsById.get(id)!;
      const b = rightIndex.clipsById.get(id)!;
      if (clipShape(a) !== clipShape(b)) {
        entries.push({
          kind: 'clip_changed',
          path: b.path,
          message: `Clip changed: ${id}`,
          clipId: b.clipId,
          trackId: b.trackId,
          before: {
            startTick: a.startTick,
            lengthTicks: a.lengthTicks,
            kind: a.kind,
            noteCount: a.noteCount,
          },
          after: {
            startTick: b.startTick,
            lengthTicks: b.lengthTicks,
            kind: b.kind,
            noteCount: b.noteCount,
          },
        });
      }
    }
  }

  // Notes (by note id)
  const addedNotes: NoteLocation[] = [];
  const removedNotes: NoteLocation[] = [];
  const leftNotes = new Map(
    [...leftIndex.notesById.entries()].map(([k, v]) => [k, v])
  );
  const rightNotes = new Map(
    [...rightIndex.notesById.entries()].map(([k, v]) => [k, v])
  );

  for (const id of [...leftNotes.keys()].sort()) {
    if (!rightNotes.has(id)) {
      const n = leftNotes.get(id)!;
      removedNotes.push(n);
      entries.push({
        kind: 'note_removed',
        path: n.path,
        message: `Note removed: ${id}`,
        noteId: n.noteId,
        clipId: n.clipId,
        trackId: n.trackId,
        before: {
          pitch: n.pitch,
          velocity: n.velocity,
          startTick: n.startTick,
          durationTicks: n.durationTicks,
        },
      });
    }
  }
  for (const id of [...rightNotes.keys()].sort()) {
    if (!leftNotes.has(id)) {
      const n = rightNotes.get(id)!;
      addedNotes.push(n);
      entries.push({
        kind: 'note_added',
        path: n.path,
        message: `Note added: ${id}`,
        noteId: n.noteId,
        clipId: n.clipId,
        trackId: n.trackId,
        after: {
          pitch: n.pitch,
          velocity: n.velocity,
          startTick: n.startTick,
          durationTicks: n.durationTicks,
        },
      });
    } else {
      const a = leftNotes.get(id)!;
      const b = rightNotes.get(id)!;
      if (noteShape(a) !== noteShape(b)) {
        entries.push({
          kind: 'note_changed',
          path: b.path,
          message: `Note changed: ${id}`,
          noteId: b.noteId,
          clipId: b.clipId,
          trackId: b.trackId,
          before: {
            pitch: a.pitch,
            velocity: a.velocity,
            startTick: a.startTick,
            durationTicks: a.durationTicks,
            clipId: String(a.clipId),
          },
          after: {
            pitch: b.pitch,
            velocity: b.velocity,
            startTick: b.startTick,
            durationTicks: b.durationTicks,
            clipId: String(b.clipId),
          },
        });
      }
    }
  }

  entries.sort((a, b) => {
    const p = a.path.localeCompare(b.path);
    if (p !== 0) return p;
    return a.kind.localeCompare(b.kind);
  });

  return {
    leftDocumentId: String(left.id),
    rightDocumentId: String(right.id),
    entries,
    summary: countSummary(entries),
    addedNotes,
    removedNotes,
    addedClips,
    removedClips,
    metadataBefore: left.metadata,
    metadataAfter: right.metadata,
  };
}
