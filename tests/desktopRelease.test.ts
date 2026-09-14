import { describe, expect, it } from 'vitest';

import {
  coerceExportOptionsForCapabilities,
  desktopCloudLlmEnabled,
  desktopReleaseFeatures
} from '../src/common/desktopRelease';

describe('desktopReleaseFeatures', () => {
  it('enables packaged Cloud AI and keeps WAV-only export plus disabled experimental surfaces', () => {
    const features = desktopReleaseFeatures({ packaged: true, ffmpegAvailable: true });
    expect(features).toMatchObject({
      packaged: true,
      copilotLlm: true,
      plugins: false,
      audioRemix: false,
      ffmpegExport: false,
      midiCopilot: true,
      exportCodecs: ['wav24']
    });
  });

  it('keeps development FFmpeg codecs when a host binary is available', () => {
    const features = desktopReleaseFeatures({ packaged: false, ffmpegAvailable: true });
    expect(features.ffmpegExport).toBe(true);
    expect(features.exportCodecs).toEqual(['wav24', 'mp3', 'flac']);
    expect(features.copilotLlm).toBe(true);
  });
});

describe('desktopCloudLlmEnabled', () => {
  it('is false until capabilities are known', () => {
    expect(desktopCloudLlmEnabled(null)).toBe(false);
    expect(desktopCloudLlmEnabled({ packaged: true, copilotLlm: false })).toBe(false);
    expect(desktopCloudLlmEnabled({ packaged: true, copilotLlm: true })).toBe(true);
    expect(desktopCloudLlmEnabled({ packaged: false, copilotLlm: true })).toBe(true);
  });
});

describe('coerceExportOptionsForCapabilities', () => {
  it('forces WAV and skips loudnorm when FFmpeg is unavailable', () => {
    const coerced = coerceExportOptionsForCapabilities(
      {
        stems: true,
        master: true,
        masterFormat: 'mp3',
        stemFormat: 'flac',
        masterTargetLufs: -14
      },
      false
    );
    expect(coerced.ffmpegAvailable).toBe(false);
    expect(coerced.masterFormat).toBe('wav');
    expect(coerced.stemFormat).toBe('wav24');
    expect(coerced.masterTargetLufs).toBeNull();
  });
});
