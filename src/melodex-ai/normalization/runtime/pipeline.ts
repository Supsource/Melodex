import type { CorpusDocument } from '../../corpus/document/types';
import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type {
  NormalizationContext,
  NormalizationDefaults,
  NormalizationOptions,
} from '../context/types';
import type { NormalizationProfileIdValue } from '../profile/types';
import type {
  CorpusNormalizer,
  NormalizationPipeline,
  NormalizationRuleRegistration,
} from '../pipeline/types';
import type { NormalizationResult } from '../result/types';
import type { NormalizationTransform } from '../transform/types';
import type { ValidationError } from '../../validation/error/types';
import { ValidationErrorCode } from '../../validation/error/codes';
import type { NormalizationRule } from '../rules/types';

function sortRegs(
  regs: readonly NormalizationRuleRegistration[]
): NormalizationRuleRegistration[] {
  return [...regs].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
}

class NormalizationPipelineImpl implements NormalizationPipeline {
  readonly registrations: readonly NormalizationRuleRegistration[];
  readonly profileId: NormalizationProfileIdValue;

  constructor(
    registrations: readonly NormalizationRuleRegistration[],
    profileId: NormalizationProfileIdValue
  ) {
    this.registrations = registrations;
    this.profileId = profileId;
  }

  withRule(registration: NormalizationRuleRegistration): NormalizationPipeline {
    const without = this.registrations.filter(
      (r) => r.rule.id !== registration.rule.id
    );
    return new NormalizationPipelineImpl(
      [...without, registration],
      this.profileId
    );
  }

  withoutRule(ruleId: string): NormalizationPipeline {
    return new NormalizationPipelineImpl(
      this.registrations.map((r) =>
        r.rule.id === ruleId ? { ...r, enabled: false } : r
      ),
      this.profileId
    );
  }

  withProfile(profileId: NormalizationProfileIdValue): NormalizationPipeline {
    return new NormalizationPipelineImpl(this.registrations, profileId);
  }

  normalize(
    document: CorpusDocument,
    knowledge: KnowledgeRegistry,
    defaults?: NormalizationDefaults,
    options?: NormalizationOptions
  ): NormalizationResult {
    const context: NormalizationContext = {
      document,
      knowledge,
      profileId: this.profileId,
      ...(defaults ? { defaults } : {}),
      ...(options ? { options } : {}),
    };
    return this.run(context);
  }

  run(context: NormalizationContext): NormalizationResult {
    const ordered = sortRegs(this.registrations);
    let doc = context.document;
    const transforms: NormalizationTransform[] = [];
    const warnings: ValidationError[] = [];

    for (let i = 0; i < ordered.length; i++) {
      const reg = ordered[i]!;
      if (reg.enabled === false) continue;

      const ruleContext: NormalizationContext = {
        ...context,
        document: doc,
      };

      let result;
      try {
        result = reg.rule.normalize(ruleContext);
      } catch (err) {
        warnings.push({
          code: ValidationErrorCode.UNSPECIFIED,
          severity: 'warning',
          path: '/',
          message: `Normalization rule "${reg.rule.id}" threw: ${
            err instanceof Error ? err.message : String(err)
          }`,
          ruleId: reg.rule.id,
        });
        continue;
      }

      doc = result.document;
      for (let t = 0; t < result.transforms.length; t++) {
        transforms.push(result.transforms[t]!);
      }
      if (result.warnings) {
        for (let w = 0; w < result.warnings.length; w++) {
          warnings.push(result.warnings[w]!);
        }
      }
    }

    return {
      normalized: doc,
      appliedTransforms: {
        profileId: String(this.profileId),
        transforms,
      },
      warnings,
      idempotent: true,
    };
  }
}

export function createNormalizationPipeline(
  registrations: readonly NormalizationRuleRegistration[],
  profileId: NormalizationProfileIdValue
): NormalizationPipeline {
  return new NormalizationPipelineImpl(registrations, profileId);
}

export function registerNormalizationRules(
  rules: readonly NormalizationRule[],
  priorityStart = 0
): NormalizationRuleRegistration[] {
  return rules.map((rule, index) => ({
    rule,
    enabled: true,
    priority: priorityStart + index,
  }));
}

export class BoundCorpusNormalizer implements CorpusNormalizer {
  readonly pipeline: NormalizationPipeline;
  readonly profileId: NormalizationProfileIdValue;

  constructor(pipeline: NormalizationPipeline) {
    this.pipeline = pipeline;
    this.profileId = pipeline.profileId;
  }

  normalize(context: NormalizationContext): NormalizationResult {
    return (this.pipeline as NormalizationPipelineImpl).run({
      ...context,
      profileId: this.profileId,
    });
  }
}
