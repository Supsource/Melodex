/** Parse ffmpeg loudnorm filter stderr for measured integrated loudness. */
export function parseLoudnormInputIntegrated(stderr: string): number | undefined {
  const m = stderr.match(/Input Integrated:\s*(-?\d+(?:\.\d+)?)\s*LUFS/i);
  if (!m) {
    return undefined;
  }
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : undefined;
}

export const DEFAULT_MASTER_TARGET_LUFS = -14;

/** `undefined` (omitted) → default −14; `null` → skip loudnorm. */
export function resolveMasterTargetLufs(masterTargetLufs: number | null | undefined): number | null {
  return masterTargetLufs === undefined ? DEFAULT_MASTER_TARGET_LUFS : masterTargetLufs;
}

export type ExportLoudnormCodec = 'mp3' | 'wav24' | 'flac';

/** Stereo mix encode argv. Pass `null` target to skip loudnorm. */
export function loudnormStereoMixArgs(
  inputPath: string,
  outputPath: string,
  codec: ExportLoudnormCodec,
  targetLufs: number | null
): string[] {
  const base =
    targetLufs == null
      ? ['-y', '-i', inputPath, '-ar', '44100']
      : ['-y', '-i', inputPath, '-af', `loudnorm=I=${targetLufs}:LRA=11:TP=-1`, '-ar', '44100'];

  if (codec === 'mp3') {
    return [...base, '-c:a', 'libmp3lame', '-b:a', '320k', outputPath];
  }

  if (codec === 'flac') {
    return [...base, '-c:a', 'flac', outputPath];
  }

  return [...base, '-c:a', 'pcm_s24le', outputPath];
}
