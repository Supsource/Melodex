import type { CorpusDocument } from '../../corpus/document/types';
import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type { ValidationOptions } from '../context/types';
import type { ValidationResult } from '../result/types';
import type {
  PipelineAggregationMode,
  RuleRegistration,
  ValidatorPipeline,
} from '../pipeline/types';
import type { ValidationError } from '../error/types';
import { ValidationErrorCode } from '../error/codes';
import type { ValidationContext } from '../context/types';
import { toValidationResult } from './helpers';

function sortRegistrations(
  regs: readonly RuleRegistration[]
): RuleRegistration[] {
  return [...regs].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
}

class ValidatorPipelineImpl implements ValidatorPipeline {
  readonly registrations: readonly RuleRegistration[];
  readonly aggregation: PipelineAggregationMode;

  constructor(
    registrations: readonly RuleRegistration[],
    aggregation: PipelineAggregationMode = 'collect_all'
  ) {
    this.registrations = registrations;
    this.aggregation = aggregation;
  }

  withRule(registration: RuleRegistration): ValidatorPipeline {
    const without = this.registrations.filter(
      (r) => r.rule.id !== registration.rule.id
    );
    return new ValidatorPipelineImpl(
      [...without, registration],
      this.aggregation
    );
  }

  withoutRule(ruleId: string): ValidatorPipeline {
    return new ValidatorPipelineImpl(
      this.registrations.map((r) =>
        r.rule.id === ruleId ? { ...r, enabled: false } : r
      ),
      this.aggregation
    );
  }

  withAggregation(mode: PipelineAggregationMode): ValidatorPipeline {
    return new ValidatorPipelineImpl(this.registrations, mode);
  }

  validate(
    document: CorpusDocument,
    knowledge: KnowledgeRegistry,
    options?: ValidationOptions
  ): ValidationResult {
    const context: ValidationContext = {
      document,
      knowledge,
      ...(options ? { options } : {}),
      ...(options?.expectedCorpusSchema !== undefined
        ? { expectedCorpusSchema: options.expectedCorpusSchema }
        : {}),
      ...(options?.expectedKnowledgeSchema !== undefined
        ? { expectedKnowledgeSchema: options.expectedKnowledgeSchema }
        : {}),
    };
    return this.run(context);
  }

  run(context: ValidationContext): ValidationResult {
    const ordered = sortRegistrations(this.registrations);
    const findings: ValidationError[] = [];

    for (let i = 0; i < ordered.length; i++) {
      const reg = ordered[i]!;
      if (reg.enabled === false) {
        continue;
      }
      let batch: readonly ValidationError[];
      try {
        batch = reg.rule.check(context);
      } catch (err) {
        findings.push({
          code: ValidationErrorCode.UNSPECIFIED,
          severity: 'error',
          path: '/',
          message: `Rule "${reg.rule.id}" threw: ${
            err instanceof Error ? err.message : String(err)
          }`,
          ruleId: reg.rule.id,
          suggestion: 'Fix the validation rule implementation.',
        });
        if (this.aggregation === 'fail_fast') {
          break;
        }
        continue;
      }

      let hasError = false;
      for (let j = 0; j < batch.length; j++) {
        const f = batch[j]!;
        findings.push(f);
        if (f.severity === 'error') {
          hasError = true;
        }
      }
      if (hasError && this.aggregation === 'fail_fast') {
        break;
      }
    }

    return toValidationResult(findings);
  }
}

export function createValidatorPipeline(
  registrations: readonly RuleRegistration[],
  aggregation: PipelineAggregationMode = 'collect_all'
): ValidatorPipeline {
  return new ValidatorPipelineImpl(registrations, aggregation);
}

export function registerRules(
  rules: readonly import('../rules/types').ValidationRule[],
  priorityStart = 0
): RuleRegistration[] {
  return rules.map((rule, index) => ({
    rule,
    enabled: true,
    priority: priorityStart + index,
  }));
}
