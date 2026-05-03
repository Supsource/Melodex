/** Parse ffmpeg loudnorm filter stderr for measured integrated loudness. */
export function parseLoudnormInputIntegrated(stderr: string): number | undefined {
  const m = stderr.match(/Input Integrated:\s*(-?\d+(?:\.\d+)?)\s*LUFS/i);
  if (!m) {
    return undefined;
  }
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : undefined;
}
