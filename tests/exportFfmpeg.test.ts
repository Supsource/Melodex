import { describe, expect, it } from 'vitest';

import {
  assertExportPathsUnderJobDirectory,
  assertPathUnderJobDirectory,
  collectPathLikeArgs,
  resolveUnpackagedFfmpegBinary
} from '../src/services/exportFfmpeg';
import { parseLoudnormInputIntegrated } from '../src/common/exportLufs';
describe('collectPathLikeArgs', () => {
  it('captures FFmpeg input/output paths under -i', () => {
    const argv = ['-y', '-i', '/tmp/job/a.wav', '-c:a', 'flac', '/tmp/job/b.flac'];
    expect(collectPathLikeArgs(argv)).toEqual(['/tmp/job/a.wav', '/tmp/job/b.flac']);
  });
});

describe('path sandboxing', () => {
  it('allows paths exactly under export directory', () => {
    expect(() =>
      assertExportPathsUnderJobDirectory(
        ['-y', '-i', '/Volumes/x/out/stem.wav', '/Volumes/x/out/stem.mp3'],
        '/Volumes/x/out'
      )
    ).not.toThrow();
    expect(() =>
      assertPathUnderJobDirectory('/Volumes/x/out/cleanup.wav', '/Volumes/x/out')
    ).not.toThrow();
  });

  it('rejects path escape', () => {
    expect(() =>
      assertExportPathsUnderJobDirectory(
        ['-y', '-i', '/Volumes/other/stem.wav', '/Volumes/x/out/stem.mp3'],
        '/Volumes/x/out'
      )
    ).toThrow(/escapes/i);
    expect(() => assertPathUnderJobDirectory('/tmp/secret.wav', '/Volumes/x/out')).toThrow(/escapes/i);
  });
});

describe('resolveUnpackagedFfmpegBinary', () => {
  it('does not throw when ffmpeg-static is present or missing', () => {
    expect(() => resolveUnpackagedFfmpegBinary()).not.toThrow();
  });
});

describe('parseLoudnormInputIntegrated', () => {
  it('parses loudnorm Integrated line', () => {
    const stderr =
      '[Parsed_loudnorm_0 @ …] …\n' + 'Input Integrated:    -12.34 LUFS\n' + 'other';
    expect(parseLoudnormInputIntegrated(stderr)).toBeCloseTo(-12.34);
  });

  it('returns undefined without match', () => {
    expect(parseLoudnormInputIntegrated('no loudness')).toBeUndefined();
  });
});
