import type { CorpusDocument } from '../../corpus/document/types';
import type {
  ClipNavNode,
  NoteNavNode,
  ProjectNavNode,
  TimelineNavNode,
  TrackNavNode,
} from '../navigation/types';
import type { CorpusIndex } from './indexDocument';
import { asClipKey, asTrackKey } from './indexDocument';

/** Build Project → Timeline + Tracks → Clips → Notes navigation tree. */
export function buildNavigationTree(
  document: CorpusDocument,
  index: CorpusIndex
): ProjectNavNode {
  const timeline: TimelineNavNode = {
    kind: 'timeline',
    id: 'timeline',
    label: `Timeline (ppq=${document.timeline.ppq})`,
    path: '/timeline',
    ppq: document.timeline.ppq,
    ...(document.timeline.lengthTicks !== undefined
      ? { lengthTicks: document.timeline.lengthTicks }
      : {}),
  };

  const tracks: TrackNavNode[] = document.tracks.map((track) => {
    const trackKey = asTrackKey(track.id);
    const clipLocs = index.clipsByTrackId.get(trackKey) ?? [];
    const children: ClipNavNode[] = clipLocs.map((clipLoc) => {
      const noteLocs = index.notesByClipId.get(asClipKey(clipLoc.clipId)) ?? [];
      const notes: NoteNavNode[] = noteLocs.map((n) => ({
        kind: 'note',
        id: String(n.noteId),
        label: `Note ${String(n.noteId)} pitch=${n.pitch} @${n.startTick}`,
        path: n.path,
        noteId: n.noteId,
        clipId: n.clipId,
        trackId: n.trackId,
        pitch: n.pitch,
        startTick: n.startTick,
      }));
      return {
        kind: 'clip',
        id: String(clipLoc.clipId),
        label: `Clip ${String(clipLoc.clipId)} (${clipLoc.kind}, notes=${clipLoc.noteCount})`,
        path: clipLoc.path,
        clipId: clipLoc.clipId,
        trackId: clipLoc.trackId,
        clipKind: clipLoc.kind,
        children: notes,
      };
    });

    return {
      kind: 'track',
      id: trackKey,
      label: `Track ${track.name} (${track.role})`,
      path: index.tracksById.get(trackKey)?.path ?? `/tracks/${track.order}`,
      trackId: track.id,
      role: track.role,
      instrumentId: track.instrumentId,
      children,
    };
  });

  return {
    kind: 'project',
    id: String(document.id),
    label: `Project ${document.metadata.title || String(document.id)}`,
    path: '/',
    documentId: document.id,
    children: [timeline, ...tracks],
  };
}
