import type { ClipId, NoteEventId, TrackId, CorpusDocumentId } from '../../corpus/primitives/ids';
import type { Tick } from '../../corpus/primitives/time';
import type { ClipKind } from '../../corpus/clips/content';
import type { MusicalRole } from '../../knowledge/roles/types';
import type { InstrumentId } from '../../knowledge/primitives/ids';

/** Navigation tree node kinds for Project → Timeline → Track → Clip → Note. */
export type NavigationNodeKind =
  | 'project'
  | 'timeline'
  | 'track'
  | 'clip'
  | 'note';

export interface NavigationNodeBase {
  readonly kind: NavigationNodeKind;
  readonly id: string;
  readonly label: string;
  readonly path: string;
}

export interface ProjectNavNode extends NavigationNodeBase {
  readonly kind: 'project';
  readonly documentId: CorpusDocumentId;
  readonly children: readonly (TimelineNavNode | TrackNavNode)[];
}

export interface TimelineNavNode extends NavigationNodeBase {
  readonly kind: 'timeline';
  readonly ppq: number;
  readonly lengthTicks?: Tick;
}

export interface TrackNavNode extends NavigationNodeBase {
  readonly kind: 'track';
  readonly trackId: TrackId;
  readonly role: MusicalRole;
  readonly instrumentId: InstrumentId | null;
  readonly children: readonly ClipNavNode[];
}

export interface ClipNavNode extends NavigationNodeBase {
  readonly kind: 'clip';
  readonly clipId: ClipId;
  readonly trackId: TrackId;
  readonly clipKind: ClipKind;
  readonly children: readonly NoteNavNode[];
}

export interface NoteNavNode extends NavigationNodeBase {
  readonly kind: 'note';
  readonly noteId: NoteEventId;
  readonly clipId: ClipId;
  readonly trackId: TrackId;
  readonly pitch: number;
  readonly startTick: Tick;
}

export type NavigationNode =
  | ProjectNavNode
  | TimelineNavNode
  | TrackNavNode
  | ClipNavNode
  | NoteNavNode;
