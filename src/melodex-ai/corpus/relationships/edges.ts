import type { AffinityScore } from '../../knowledge/primitives/scores';
import type { ClipId, CorpusEdgeId, RegionId, TrackId } from '../primitives/ids';
import type { CorpusEdgeKind } from './edgeKinds';

export type ClipNodeRef = { kind: 'clip'; id: ClipId };
export type TrackNodeRef = { kind: 'track'; id: TrackId };
export type RegionNodeRef = { kind: 'region'; id: RegionId };

export type CorpusNodeRef = ClipNodeRef | TrackNodeRef | RegionNodeRef;

/**
 * Compile-time endpoint constraints per {@link CorpusEdgeKind}.
 */
export interface CorpusEdgeEndpoints {
  [CorpusEdgeKind.ClipDerivedFromClip]: {
    from: ClipNodeRef;
    to: ClipNodeRef;
  };
  [CorpusEdgeKind.ClipContinuesClip]: {
    from: ClipNodeRef;
    to: ClipNodeRef;
  };
  [CorpusEdgeKind.TrackDoublesTrack]: {
    from: TrackNodeRef;
    to: TrackNodeRef;
  };
  [CorpusEdgeKind.ClipBelongsToRegion]: {
    from: ClipNodeRef;
    to: RegionNodeRef;
  };
}

/**
 * Typed directed edge within a corpus document (not KnowledgeGraph).
 */
export type CorpusEdge<K extends CorpusEdgeKind> = {
  id: CorpusEdgeId;
  kind: K;
  from: CorpusEdgeEndpoints[K]['from'];
  to: CorpusEdgeEndpoints[K]['to'];
  /** Optional strength of the structural / lineage link. */
  weight?: AffinityScore;
  metadata?: Record<string, unknown>;
};

export type AnyCorpusEdge = {
  [K in CorpusEdgeKind]: CorpusEdge<K>;
}[CorpusEdgeKind];

export function defineCorpusEdge<K extends CorpusEdgeKind>(
  edge: CorpusEdge<K>
): CorpusEdge<K> {
  return edge;
}

export interface CorpusEdgeFilter {
  kind?: CorpusEdgeKind;
  from?: CorpusNodeRef;
  to?: CorpusNodeRef;
}
