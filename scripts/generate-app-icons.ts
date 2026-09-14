#!/usr/bin/env node
/**
 * Compile platform app icons from the designed sources:
 *   assets/app-icon/AppIcon.appiconset  → macOS .icns (and Dock PNG)
 *   assets/app-icon/Windows             → Windows .ico
 *
 * Also writes Linux/window PNG plus renderer favicons.
 *
 *   npx vite-node scripts/generate-app-icons.ts
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

import { MAC_ICNS_SLOTS, WINDOWS_ICO_SLOTS } from './appIconSources';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'assets', 'app-icon');
const MAC_DIR = join(OUT_DIR, 'AppIcon.appiconset');
const WIN_DIR = join(OUT_DIR, 'Windows');
const PUBLIC_DIR = join(ROOT, 'public');

function pngsToIco(images: { width: number; png: Buffer }[]): Buffer {
  const count = images.length;
  const headerSize = 6 + count * 16;
  let offset = headerSize;
  const entries = images.map((image) => {
    const entry = { width: image.width, png: image.png, offset, size: image.png.length };
    offset += image.png.length;
    return entry;
  });

  const out = Buffer.alloc(offset);
  out.writeUInt16LE(0, 0);
  out.writeUInt16LE(1, 2);
  out.writeUInt16LE(count, 4);

  let cursor = 6;
  for (const entry of entries) {
    out.writeUInt8(entry.width >= 256 ? 0 : entry.width, cursor);
    out.writeUInt8(entry.width >= 256 ? 0 : entry.width, cursor + 1);
    out.writeUInt8(0, cursor + 2);
    out.writeUInt8(0, cursor + 3);
    out.writeUInt16LE(1, cursor + 4);
    out.writeUInt16LE(32, cursor + 6);
    out.writeUInt32LE(entry.size, cursor + 8);
    out.writeUInt32LE(entry.offset, cursor + 12);
    entry.png.copy(out, entry.offset);
    cursor += 16;
  }

  return out;
}

async function readPngAtSize(path: string, size: number): Promise<Buffer> {
  return sharp(path)
    .resize(size, size, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toBuffer();
}

async function writeIcns(dest: string): Promise<void> {
  const iconset = mkdtempSync(join(tmpdir(), 'melodex-iconset-'));
  try {
    const named = join(iconset, 'icon.iconset');
    mkdirSync(named);
    for (const slot of MAC_ICNS_SLOTS) {
      const png = await readPngAtSize(join(MAC_DIR, slot.file), slot.size);
      writeFileSync(join(named, slot.name), png);
    }
    execFileSync('iconutil', ['-c', 'icns', named, '-o', dest], { stdio: 'inherit' });
  } finally {
    rmSync(iconset, { recursive: true, force: true });
  }
}

async function writeIco(dest: string): Promise<void> {
  const images = [];
  for (const slot of WINDOWS_ICO_SLOTS) {
    images.push({
      width: slot.size,
      png: await readPngAtSize(join(WIN_DIR, slot.file), slot.size)
    });
  }
  const png128 = await sharp(join(WIN_DIR, 'Square44x44Logo.targetsize-256.png'))
    .resize(128, 128, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toBuffer();
  images.splice(5, 0, { width: 128, png: png128 });
  writeFileSync(dest, pngsToIco(images));
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(PUBLIC_DIR, { recursive: true });

  const macMaster = join(MAC_DIR, '1024-mac.png');
  const pngPath = join(OUT_DIR, 'icon.png');
  const dockPath = join(OUT_DIR, 'dock-icon.png');
  const icoPath = join(OUT_DIR, 'icon.ico');
  const icnsPath = join(OUT_DIR, 'icon.icns');

  await sharp(macMaster).png().toFile(pngPath);
  await sharp(macMaster).png().toFile(dockPath);

  await writeIco(icoPath);
  copyFileSync(icoPath, join(PUBLIC_DIR, 'favicon.ico'));
  copyFileSync(join(WIN_DIR, 'Square44x44Logo.targetsize-16.png'), join(PUBLIC_DIR, 'favicon-16x16.png'));
  copyFileSync(join(WIN_DIR, 'Square44x44Logo.targetsize-32.png'), join(PUBLIC_DIR, 'favicon-32x32.png'));
  copyFileSync(join(WIN_DIR, 'Square44x44Logo.targetsize-96.png'), join(PUBLIC_DIR, 'favicon-96x96.png'));
  await sharp(join(MAC_DIR, '256-mac.png')).png().toFile(join(PUBLIC_DIR, 'apple-touch-icon.png'));
  await sharp(join(MAC_DIR, '256-mac.png')).png().toFile(join(PUBLIC_DIR, 'icon.png'));
  await sharp(join(MAC_DIR, '256-mac.png'))
    .resize(192, 192, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toFile(join(PUBLIC_DIR, 'web-app-manifest-192x192.png'));
  await sharp(join(MAC_DIR, '512-mac.png')).png().toFile(join(PUBLIC_DIR, 'web-app-manifest-512x512.png'));

  if (process.platform === 'darwin') {
    await writeIcns(icnsPath);
  } else {
    console.warn('Skipping icon.icns (iconutil is macOS-only).');
  }

  console.log(`Wrote ${pngPath}`);
  console.log(`Wrote ${dockPath}`);
  console.log(`Wrote ${icoPath}`);
  if (process.platform === 'darwin') {
    console.log(`Wrote ${icnsPath}`);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
