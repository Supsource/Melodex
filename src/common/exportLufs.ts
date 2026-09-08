import type { MusicStyle } from './types';

/** Parse ffmpeg loudnorm filter stderr for measured integrated loudness. */
export function parseLoudnormInputIntegrated(stderr: string): number | undefined {
  const m = stderr.match(/Input Integrated:\s*(-?\d+(?:\.\d+)?)\s*LUFS/i);
  if (!m) {
    return undefined;
  }
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : undefined;
}

export interface GenreLoudnessTarget {
  /** Integrated loudness target (LUFS). */
  integratedLufs: number;
  /** True-peak ceiling (dBTP). */
  truePeakDb: number;
}

/**
 * Per-genre integrated loudness targets used at export time. Values reflect
 * commercial release medians: streaming pop lands close to -10..-12,
 * cinematic scores sit noticeably lower for dynamic range, jazz respects
 * dynamics further still. The `truePeakDb` value is passed to ffmpeg
 * `loudnorm=TP=`.
 */
export const GENRE_LOUDNESS_TARGETS: Record<string, GenreLoudnessTarget> = {
  trap: { integratedLufs: -8, truePeakDb: -1 },
  hiphop: { integratedLufs: -9, truePeakDb: -1 },
  edm: { integratedLufs: -8, truePeakDb: -0.5 },
  pop: { integratedLufs: -10, truePeakDb: -1 },
  rock: { integratedLufs: -10, truePeakDb: -1 },
  lofi: { integratedLufs: -14, truePeakDb: -1 },
  jazz: { integratedLufs: -16, truePeakDb: -1.5 },
  cinematic: { integratedLufs: -18, truePeakDb: -2 },
  ambient: { integratedLufs: -18, truePeakDb: -2 },
  world: { integratedLufs: -14, truePeakDb: -1 },
  bollywood: { integratedLufs: -10, truePeakDb: -1 }
};

const DEFAULT_TARGET: GenreLoudnessTarget = { integratedLufs: -14, truePeakDb: -1 };

export function getGenreLoudnessTarget(style?: MusicStyle | string | null): GenreLoudnessTarget {
  if (!style) return DEFAULT_TARGET;
  return GENRE_LOUDNESS_TARGETS[style] ?? DEFAULT_TARGET;
}
