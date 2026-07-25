/**
 * Deterministic 32-bit FNV-1a hash for split assignment.
 */
export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Map a string id to [0, 1) uniformly using FNV-1a. */
export function hashUnitInterval(input: string): number {
  return fnv1a32(input) / 0x1_0000_0000;
}
