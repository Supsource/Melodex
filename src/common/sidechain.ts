export interface SidechainRoute {
  enabled: boolean;
  sourceTrackId: string;
  destTrackId: string;
  depth: number;
  attackMs: number;
  releaseMs: number;
}

export interface SidechainHit {
  timeSeconds: number;
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

/**
 * Envelope follower ducking: each hit pulls gain down by `depth` with linear attack
 * then exponential-like release. Does not require a true compressor sidechain input.
 */
export function duckingGainAt(
  timeSeconds: number,
  hits: SidechainHit[],
  route: Pick<SidechainRoute, 'depth' | 'attackMs' | 'releaseMs'>
): number {
  const depth = clamp01(route.depth);
  if (depth <= 0 || hits.length === 0) {
    return 1;
  }
  const attack = Math.max(0.001, route.attackMs / 1000);
  const release = Math.max(0.01, route.releaseMs / 1000);
  let duck = 0;
  for (const hit of hits) {
    const dt = timeSeconds - hit.timeSeconds;
    if (dt < 0) {
      continue;
    }
    let env = 0;
    if (dt <= attack) {
      env = dt / attack;
    } else {
      const rel = (dt - attack) / release;
      env = Math.exp(-3 * rel);
    }
    duck = Math.max(duck, env * depth);
  }
  return Math.max(0, 1 - duck);
}

export function defaultKickSidechain(sourceTrackId: string, destTrackId: string): SidechainRoute {
  return {
    enabled: true,
    sourceTrackId,
    destTrackId,
    depth: 0.55,
    attackMs: 12,
    releaseMs: 180
  };
}
