import type { CorpusDocument } from '../../corpus/document/types';
import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type { KnowledgeSchemaMeta } from '../../knowledge/schema/version';
import type { CorpusSchemaMeta } from '../../corpus/schema/version';

/**
 * Read-only inputs available to every validation rule.
 *
 * Knowledge lookups go through {@link knowledge} so rules never embed ontology data.
 * Implementations of {@link KnowledgeRegistry} are supplied by callers—not this package.
 */
export interface ValidationContext {
  /** Document under validation. */
  readonly document: CorpusDocument;
  /**
   * Knowledge registry for resolving canonical IDs
   * (instruments, roles, techniques, chords, …).
   */
  readonly knowledge: KnowledgeRegistry;
  /** Optional expected corpus schema pin for cross-checks. */
  readonly expectedCorpusSchema?: CorpusSchemaMeta['corpusSchemaVersion'];
  /** Optional expected knowledge schema pin. */
  readonly expectedKnowledgeSchema?: KnowledgeSchemaMeta['schemaVersion'];
  /**
   * Soft options that change rule strictness without forking rule code.
   * Unknown keys are reserved for custom validators.
   */
  readonly options?: ValidationOptions;
}

/**
 * Cross-cutting knobs for core and custom rules.
 */
export interface ValidationOptions {
  /** When true, overlapping clips on the same track are errors (default intent: true). */
  disallowOverlappingClips?: boolean;
  /** When true, missing default tempo without covering spans is an error. */
  requireTempoCoverage?: boolean;
  /** Allow instrumentId === null without UNKNOWN_INSTRUMENT. */
  allowUnassignedInstrument?: boolean;
  /** Optional corpus schema pin check (also settable on ValidationContext). */
  expectedCorpusSchema?: CorpusSchemaMeta['corpusSchemaVersion'];
  /** Optional knowledge schema pin check. */
  expectedKnowledgeSchema?: KnowledgeSchemaMeta['schemaVersion'];
  /** Opaque bag for custom validators. */
  extensions?: Record<string, unknown>;
}
