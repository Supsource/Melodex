function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function deterministicUnit(seed: string): number {
  return hashSeed(seed) / 4294967295;
}

export function deterministicRange(seed: string, min: number, max: number): number {
  const t = deterministicUnit(seed);
  return min + t * (max - min);
}

export function deterministicInt(seed: string, min: number, max: number): number {
  return Math.round(deterministicRange(seed, min, max));
}

export function deterministicBoolean(seed: string, probability = 0.5): boolean {
  return deterministicUnit(seed) < probability;
}

export function deterministicPick<T>(seed: string, items: T[]): T {
  if (items.length === 0) throw new Error('deterministicPick: empty array');
  const idx = deterministicInt(seed, 0, items.length - 1);
  return items[idx] as T;
}

export function deterministicShuffle<T>(seed: string, items: T[]): T[] {
  const result: T[] = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = deterministicInt(`${seed}:shuffle:${i}`, 0, i);
    const tempA = result[i];
    const tempB = result[j];
    if (tempA !== undefined && tempB !== undefined) {
      result[i] = tempB;
      result[j] = tempA;
    }
  }
  return result;
}

export function createGenToken(seed?: string): string {
  return seed ?? `gen-${Date.now()}`;
}
