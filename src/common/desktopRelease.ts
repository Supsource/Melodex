import type { ExportMasterFormat, ExportProjectOptions, ExportStemFormat } from './types';

export type ExportCodecId = 'wav24' | 'mp3' | 'flac';

export interface DesktopReleaseFeatures {
  packaged: boolean;
  copilotLlm: boolean;
  plugins: boolean;
  audioRemix: boolean;
  ffmpegExport: boolean;
  midiCopilot: boolean;
  exportCodecs: ExportCodecId[];
}

export const PACKAGED_CLOUD_AI_SIGN_IN = 'Sign in to use Cloud AI.';

export const PACKAGED_PLUGINS_UNAVAILABLE =
  'VST/AU plugin hosting is not included in this desktop build.';

export const PACKAGED_REMIX_UNAVAILABLE =
  'Audio remix analysis is not included in this desktop build.';

export const PACKAGED_EXPORT_WAV_ONLY =
  'This desktop build exports 24-bit WAV only. MP3, FLAC, and loudness normalization are not included.';

export const PACKAGED_TANSEN_UNAVAILABLE =
  'Local Tansen / Producer Brain inference is not included in this desktop build.';

export function desktopCloudLlmEnabled(
  info: { packaged?: boolean; copilotLlm?: boolean } | null | undefined
): boolean {
  return info?.copilotLlm === true;
}

export function desktopReleaseFeatures(input: {
  packaged: boolean;
  ffmpegAvailable: boolean;
}): DesktopReleaseFeatures {
  if (input.packaged) {
    return {
      packaged: true,
      copilotLlm: true,
      plugins: false,
      audioRemix: false,
      ffmpegExport: false,
      midiCopilot: true,
      exportCodecs: ['wav24']
    };
  }
  return {
    packaged: false,
    copilotLlm: true,
    plugins: true,
    audioRemix: true,
    ffmpegExport: input.ffmpegAvailable,
    midiCopilot: true,
    exportCodecs: input.ffmpegAvailable ? ['wav24', 'mp3', 'flac'] : ['wav24']
  };
}

export function coerceExportOptionsForCapabilities(
  options: ExportProjectOptions,
  ffmpegExport: boolean
): ExportProjectOptions {
  if (ffmpegExport) {
    return { ...options, ffmpegAvailable: true };
  }
  return {
    ...options,
    ffmpegAvailable: false,
    masterFormat: 'wav' satisfies ExportMasterFormat,
    stemFormat: 'wav24' satisfies ExportStemFormat,
    masterTargetLufs: null
  };
}
