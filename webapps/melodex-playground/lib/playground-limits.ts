export const PLAYGROUND_MIN_BARS = 8;
export const PLAYGROUND_MAX_BARS = 16;
export const PLAYGROUND_MAX_TRACKS = 6;

export const PLAYGROUND_ROLE_PRIORITY = [
  "rhythm",
  "bass",
  "harmony",
  "melody",
  "texture",
  "fx",
] as const;

export function clampPlaygroundBars(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return PLAYGROUND_MAX_BARS;
  }
  return Math.min(PLAYGROUND_MAX_BARS, Math.max(PLAYGROUND_MIN_BARS, Math.round(value)));
}
