import type { CorpusDocument } from '../../corpus/document/types';
import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type {
  NormalizationContext,
  NormalizationDefaults,
  NormalizationOptions,
} from '../context/types';
import type { NormalizationProfileIdValue } from '../profile/types';
import type { NormalizationResult } from '../result/types';
import type { NormalizationRule } from '../rules/types';

/**
 * Registration of a normalization rule into a pipeline.
 */
export interface NormalizationRuleRegistration {
  rule: NormalizationRule;
  enabled?: boolean;
  /** Lower runs earlier. Default: 0. */
  priority?: number;
}

/**
 * Modular normalization pipeline—rules compose independently.
 *
 * Interface only; runtimes implement sequencing and document threading.
 *
 * Idempotency: after a successful pass, a second `normalize` with the same
 * profile and defaults must produce an empty transform log.
 */
export interface NormalizationPipeline {
  readonly registrations: readonly NormalizationRuleRegistration[];
  readonly profileId: NormalizationProfileIdValue;

  withRule(registration: NormalizationRuleRegistration): NormalizationPipeline;
  withoutRule(ruleId: string): NormalizationPipeline;
  withProfile(profileId: NormalizationProfileIdValue): NormalizationPipeline;

  /**
   * Run enabled rules in priority order, threading the document.
   * Architecture declares the signature only.
   */
  normalize(
    document: CorpusDocument,
    knowledge: KnowledgeRegistry,
    defaults?: NormalizationDefaults,
    options?: NormalizationOptions
  ): NormalizationResult;
}

/**
 * Façade for trainers / inference / editors.
 */
export interface CorpusNormalizer {
  readonly pipeline: NormalizationPipeline;
  readonly profileId: NormalizationProfileIdValue;

  normalize(context: NormalizationContext): NormalizationResult;
}

export interface NormalizationPipelineFactory {
  create(args: {
    profileId: NormalizationProfileIdValue;
    registrations?: readonly NormalizationRuleRegistration[];
  }): NormalizationPipeline;
}
