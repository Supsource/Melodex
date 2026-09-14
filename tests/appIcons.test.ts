import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { MAC_ICNS_SLOTS, WINDOWS_ICO_SLOTS } from '../scripts/appIconSources';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MAC_DIR = join(ROOT, 'assets', 'app-icon', 'AppIcon.appiconset');
const WIN_DIR = join(ROOT, 'assets', 'app-icon', 'Windows');

describe('app icons', () => {
  it('has every macOS AppIcon.appiconset PNG used for icon.icns', () => {
    const contents = JSON.parse(readFileSync(join(MAC_DIR, 'Contents.json'), 'utf8')) as {
      images: Array<{ filename: string }>;
    };
    const listed = new Set(contents.images.map((image) => image.filename));
    for (const slot of MAC_ICNS_SLOTS) {
      expect(listed.has(slot.file), slot.file).toBe(true);
      expect(existsSync(join(MAC_DIR, slot.file)), slot.file).toBe(true);
    }
  });

  it('has every Windows targetsize PNG used for icon.ico', () => {
    for (const slot of WINDOWS_ICO_SLOTS) {
      expect(existsSync(join(WIN_DIR, slot.file)), slot.file).toBe(true);
    }
  });

  it('compiles icon.icns and icon.ico for packaging', () => {
    expect(existsSync(join(ROOT, 'assets', 'app-icon', 'icon.icns'))).toBe(true);
    expect(existsSync(join(ROOT, 'assets', 'app-icon', 'icon.ico'))).toBe(true);
    expect(existsSync(join(ROOT, 'assets', 'app-icon', 'icon.png'))).toBe(true);
  });
});
