import type { ClipId, NoteEventId, TrackId } from '../../corpus/primitives/ids';
import type { Tick } from '../../corpus/primitives/time';
import type { InstrumentId } from '../../knowledge/primitives/ids';
import type { MusicalRole } from '../../knowledge/roles/types';
import type { ArrangementRegionKind } from '../../corpus/timeline/types';
import type { ClipKind } from '../../corpus/clips/content';

/** JSON Pointer–style path into a CorpusDocument. */
export type CorpusPath = string;

/** Located note inside a clip. */
export interface NoteLocation {
  readonly noteId: NoteEventId;
  readonly clipId: ClipId;
  readonly trackId: TrackId;
  readonly clipIndex: number;
  readonly noteIndex: number;
  readonly path: CorpusPath;
  readonly startTick: Tick;
  readonly durationTicks: Tick;
  readonly pitch: number;
  readonly velocity: number;
}

/** Located clip on a track. */
export interface ClipLocation {
  readonly clipId: ClipId;
  readonly trackId: TrackId;
  readonly clipIndex: number;
  readonly path: CorpusPath;
  readonly startTick: Tick;
  readonly lengthTicks: Tick;
  readonly kind: ClipKind;
  readonly noteCount: number;
}

/** Located track. */
export interface TrackLocation {
  readonly trackId: TrackId;
  readonly trackIndex: number;
  readonly path: CorpusPath;
  readonly name: string;
  readonly role: MusicalRole;
  readonly instrumentId: InstrumentId | null;
  readonly order: number;
  readonly clipCount: number;
}
