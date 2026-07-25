import type { CorpusDocument } from '../../corpus/document/types';
import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type { NormalizationProfileIdValue } from '../profile/types';
import type { GenreId, MoodId } from '../../knowledge/primitives/ids';

/**
 * Documented defaults a profile may fill—never notes, clips, or harmony spans.
 */
export interface NormalizationDefaults {
  /** Default mood ids when metadata.moodIds is empty (training profile). */
  moodIds?: readonly MoodId[];
  /** Default genre ids when metadata.genreIds is empty. */
  genreIds?: readonly GenreId[];
  /** Default BPM when timeline has no tempo coverage. */
  defaultBpm?: number;
  /** Alias map: legacy / non-canonical instrument id → knowledge InstrumentId string. */
  instrumentIdAliases?: Readonly<Record<string, string>>;
  /** Alias map: legacy role label → MusicalRole value string. */
  roleAliases?: Readonly<Record<string, string>>;
  /** Alias map: free-form section labels → ArrangementRegionKind. */
  sectionNameAliases?: Readonly<Record<string, string>>;
}

/**
 * Read-only inputs for a normalization rule.
 */
export interface NormalizationContext {
  /** Current document state (may already include prior rules' edits in a pipeline). */
  readonly document: CorpusDocument;
  /** Knowledge registry for ID resolution / alias targets. */
  readonly knowledge: KnowledgeRegistry;
  /** Active profile id. */
  readonly profileId: NormalizationProfileIdValue;
  /** Documented defaults allowed for this run. */
  readonly defaults?: NormalizationDefaults;
  /** Opaque extensions for custom rules. */
  readonly options?: NormalizationOptions;
}

export interface NormalizationOptions {
  /**
   * When true, rules must no-op if the field is already canonical
   * (supports idempotency checks). Default intent: true.
   */
  enforceIdempotency?: boolean;
  extensions?: Record<string, unknown>;
}
