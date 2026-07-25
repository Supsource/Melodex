import type { CountDistribution, NumericSummary } from '../metrics/types';

/** Build a lexicographically sorted CountDistribution from a Map. */
export function buildCountDistribution(map: Map<string, number>): CountDistribution {
  const keys = [...map.keys()].sort();
  const counts: Record<string, number> = {};
  let total = 0;
  for (const key of keys) {
    const n = map.get(key) ?? 0;
    counts[key] = n;
    total += n;
  }
  return { counts, total, unique: keys.length };
}

export function incrementCount(map: Map<string, number>, key: string, by = 1): void {
  map.set(key, (map.get(key) ?? 0) + by);
}

export function summarizeNumbers(values: readonly number[]): NumericSummary {
  if (values.length === 0) {
    return { count: 0 };
  }
  let min = values[0]!;
  let max = values[0]!;
  let sum = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  return {
    count: values.length,
    min,
    max,
    sum,
    mean: sum / values.length,
  };
}

/** Stable mean for averages (0 when count is 0). */
export function safeMean(sum: number, count: number): number {
  return count === 0 ? 0 : sum / count;
}

export function emptyDistribution(): CountDistribution {
  return { counts: {}, total: 0, unique: 0 };
}
