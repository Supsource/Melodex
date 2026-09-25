import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { DESKTOP_UPDATE_FEED_URL } from '../src/common/desktopUpdates';
import { compareSemver, isNewerVersion, parseSemver } from '../src/common/semver';

describe('semver comparison', () => {
  it('parses dotted versions including a v prefix', () => {
    expect(parseSemver('1.0.7')).toEqual([1, 0, 7]);
    expect(parseSemver('v1.1.0')).toEqual([1, 1, 0]);
  });

  it('treats a newer patch as greater than an older patch', () => {
    expect(isNewerVersion('1.0.7', '1.0.6')).toBe(true);
    expect(compareSemver('1.0.9', '1.0.8')).toBeGreaterThan(0);
  });

  it('does not treat equal versions as newer', () => {
    expect(isNewerVersion('1.1.0', '1.1.0')).toBe(false);
    expect(compareSemver('1.0.7', '1.0.7')).toBe(0);
  });

  it('does not treat an older version as newer', () => {
    expect(isNewerVersion('1.0.6', '1.0.7')).toBe(false);
    expect(compareSemver('1.0.8', '1.0.9')).toBeLessThan(0);
  });

  it('compares numeric segments instead of strings', () => {
    expect(isNewerVersion('1.0.10', '1.0.9')).toBe(true);
    expect(isNewerVersion('1.1.0', '1.0.10')).toBe(true);
    expect(isNewerVersion('1.0.9', '1.0.10')).toBe(false);
  });

  it('keeps the electron-builder feed URL aligned with the runtime constant', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      build?: { publish?: { url?: string } };
    };
    expect(pkg.build?.publish?.url).toBe(DESKTOP_UPDATE_FEED_URL);
  });
});
