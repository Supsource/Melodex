import { describe, expect, it } from 'vitest';

import {
  DEFAULT_MASTER_TARGET_LUFS,
  loudnormStereoMixArgs,
  resolveMasterTargetLufs
} from '../src/common/exportLufs';

describe('resolveMasterTargetLufs', () => {
  it('defaults omitted field to -14', () => {
    expect(resolveMasterTargetLufs(undefined)).toBe(DEFAULT_MASTER_TARGET_LUFS);
  });

  it('treats null as Off (no loudnorm)', () => {
    expect(resolveMasterTargetLufs(null)).toBeNull();
  });
});

describe('loudnormStereoMixArgs', () => {
  it('omits loudnorm when target is null', () => {
    const argv = loudnormStereoMixArgs('/in.wav', '/out.wav', 'wav24', null);
    expect(argv.join(' ')).not.toMatch(/loudnorm/);
    expect(argv).toContain('-ar');
  });

  it('includes loudnorm when target is a number', () => {
    const argv = loudnormStereoMixArgs('/in.wav', '/out.wav', 'wav24', -9);
    expect(argv.join(' ')).toMatch(/loudnorm=I=-9/);
  });
});
