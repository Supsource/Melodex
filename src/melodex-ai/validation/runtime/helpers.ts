import type { ValidationError, ValidationSeverity } from '../error/types';
import type { ValidationErrorCodeValue } from '../error/codes';
import type { ValidationResult } from '../result/types';

/** Build a validation finding without allocating extras when optional fields are absent. */
export function issue(
  code: ValidationErrorCodeValue,
  path: string,
  message: string,
  opts?: {
    severity?: ValidationSeverity;
    suggestion?: string;
    ruleId?: string;
  }
): ValidationError {
  const err: ValidationError = {
    code,
    severity: opts?.severity ?? 'error',
    path,
    message,
  };
  if (opts?.suggestion) {
    err.suggestion = opts.suggestion;
  }
  if (opts?.ruleId) {
    err.ruleId = opts.ruleId;
  }
  return err;
}

/** Partition findings into ValidationResult. Does not throw. */
export function toValidationResult(
  findings: readonly ValidationError[]
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];
  for (let i = 0; i < findings.length; i++) {
    const f = findings[i]!;
    if (f.severity === 'warning') {
      warnings.push(f);
    } else {
      errors.push(f);
    }
  }
  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function notesOfClip(content: {
  kind: string;
  notes?: readonly unknown[];
}): readonly { startTick: number; durationTicks: number; pitch: number; velocity: number; id: string }[] {
  if (content.kind === 'midi' || content.kind === 'hybrid') {
    return (content.notes ?? []) as readonly {
      startTick: number;
      durationTicks: number;
      pitch: number;
      velocity: number;
      id: string;
    }[];
  }
  return [];
}
