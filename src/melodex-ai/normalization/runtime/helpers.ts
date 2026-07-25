import type { CorpusDocument } from '../../corpus/document/types';
import type { NormalizationTransform } from '../transform/types';
import type { NormalizationRuleResult } from '../rules/types';

export function unchanged(document: CorpusDocument): NormalizationRuleResult {
  return { document, transforms: [] };
}

export function changed(
  document: CorpusDocument,
  transforms: readonly NormalizationTransform[],
  warnings?: NormalizationRuleResult['warnings']
): NormalizationRuleResult {
  if (transforms.length === 0) {
    return warnings ? { document, transforms: [], warnings } : unchanged(document);
  }
  const result: NormalizationRuleResult = { document, transforms };
  if (warnings && warnings.length > 0) {
    result.warnings = warnings;
  }
  return result;
}

export function transform(
  ruleId: string,
  path: string,
  before: unknown,
  after: unknown,
  reason: string
): NormalizationTransform {
  return { ruleId, path, before, after, reason };
}

/** Stable string compare for ids. */
export function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function arraysEqualShallow<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function dedupePreserveOrder<T>(items: readonly T[], keyFn: (t: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}
