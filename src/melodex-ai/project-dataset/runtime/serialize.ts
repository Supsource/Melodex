/**
 * Canonical JSON stringify with sorted object keys (arrays preserve order).
 */
export function canonicalStringify(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    sorted[key] = sortValue(obj[key]);
  }
  return sorted;
}

/**
 * Serialize examples as JSONL (one canonical JSON object per line).
 * Lines are sorted by example `id` for byte-identical output.
 */
export function serializeProjectExamplesJsonl(
  examples: readonly { readonly id: string }[]
): string {
  const ordered = [...examples].sort((a, b) => a.id.localeCompare(b.id));
  if (ordered.length === 0) {
    return '';
  }
  return ordered.map((ex) => canonicalStringify(ex)).join('\n') + '\n';
}
