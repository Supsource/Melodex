import type { AutomationLane } from '../automation/types';
import type { CorpusClip } from '../clips/types';
import type { HarmonyTimeline } from '../harmony/types';
import type { DatasetProvenance } from '../metadata/provenance';
import type { CorpusMetadata } from '../metadata/types';
import type { CorpusDocumentId } from '../primitives/ids';
import type { AnyCorpusEdge } from '../relationships/edges';
import type { CorpusSchemaMeta } from '../schema/version';
import type { CorpusTimeline } from '../timeline/types';
import type { CorpusTrack } from '../tracks/types';

/**
 * Canonical Melodex AI project document.
 *
 * This is the internal language for datasets, tokenizers, trainers,
 * inference, and AI editors. It is independent of Studio `MusicProject`.
 *
 * Clip-centric rule: notes exist only inside {@link clips} content—
 * never as a project-level stream.
 */
export interface CorpusDocument {
  /** Corpus + knowledge schema pins. */
  schema: CorpusSchemaMeta;
  id: CorpusDocumentId;
  metadata: CorpusMetadata;
  provenance: DatasetProvenance;
  timeline: CorpusTimeline;
  tracks: readonly CorpusTrack[];
  /**
   * Flat clip registry addressable by clip id.
   * Each clip places onto a track via {@link CorpusClip.trackId}.
   */
  clips: readonly CorpusClip[];
  harmony: HarmonyTimeline;
  automation: readonly AutomationLane[];
  /** Project structure / AI edit graph (not Knowledge Layer affinities). */
  relationships: readonly AnyCorpusEdge[];
  /**
   * Forward-compatible experimental fields.
   * Non-canonical until promoted into a versioned interface.
   */
  extensions?: Record<string, unknown>;
}
