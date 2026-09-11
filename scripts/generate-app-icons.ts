#!/usr/bin/env node
/**
 * Build Mac/Windows/Linux app icons from the gold-ribbon Logo.png.
 *
 * Knock out the white background, composite onto a 1024 white square, then write:
 *   assets/app-icon/icon.png       full-bleed (Linux, window icon, icns/ico source)
 *   assets/app-icon/icon.icns      via iconutil on macOS (system applies Dock squircle)
 *   assets/app-icon/icon.ico
 *   assets/app-icon/dock-icon.png  pre-masked squircle for unpackaged app.dock.setIcon
 *
 * Usage:
 *   npx vite-node scripts/generate-app-icons.ts
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'assets', 'images', 'Logo.png');
const OUT_DIR = join(ROOT, 'assets', 'app-icon');

const MASTER_SIZE = 1024;
/** Keep the gold ribbon inside the squircle, clear of the rounded edge. */
const PAD_RATIO = 0.2;
/**
 * Electron dock.setIcon draws the PNG to the full Dock slot, with no system
 * shadow inset. Native icons measure ~39px here vs ~42px for a full-canvas
 * squircle — 88% matches Music / App Store optical size.
 */
const DOCK_SCALE = 0.88;
/** iOS/macOS continuous-corner approximation. */
const SQUIRCLE_RX_RATIO = 0.224;
const GRADIENT_TOP = '#FFFFFF';
const GRADIENT_BOTTOM = '#F4F4F6';

/** Pixels this close to white become fully transparent. */
const WHITE_DIST = 8;
/** Solid gold/brown is ≥145 from white; paler than this is treated as fringe. */
const OPAQUE_DIST = 120;

const ICNS_SLOTS: { name: string; size: number }[] = [
  { name: 'icon_16x16.png', size: 16 },
  { name: 'icon_16x16@2x.png', size: 32 },
  { name: 'icon_32x32.png', size: 32 },
  { name: 'icon_32x32@2x.png', size: 64 },
  { name: 'icon_128x128.png', size: 128 },
  { name: 'icon_128x128@2x.png', size: 256 },
  { name: 'icon_256x256.png', size: 256 },
  { name: 'icon_256x256@2x.png', size: 512 },
  { name: 'icon_512x512.png', size: 512 },
  { name: 'icon_512x512@2x.png', size: 1024 }
];

const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function svgBuffer(inner: string, size = MASTER_SIZE): Buffer {
  return Buffer.from(
    `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`
  );
}

function knockOutWhite(data: Buffer): void {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const dist = 255 - Math.min(r, g, b);

    if (dist < WHITE_DIST) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
      continue;
    }

    if (dist >= OPAQUE_DIST) {
      data[i + 3] = 255;
      continue;
    }

    const alpha = Math.max(255 - r, 255 - g, 255 - b) / 255;
    if (alpha < 1 / 255) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
      continue;
    }

    data[i] = clampByte((r - 255 * (1 - alpha)) / alpha);
    data[i + 1] = clampByte((g - 255 * (1 - alpha)) / alpha);
    data[i + 2] = clampByte((b - 255 * (1 - alpha)) / alpha);
    data[i + 3] = clampByte(alpha * 255);
  }
}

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

async function resizePng(master: Buffer, size: number): Promise<Buffer> {
  return sharp(master)
    .resize(size, size, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toBuffer();
}

async function writeIcns(master: Buffer, dest: string): Promise<void> {
  const iconset = mkdtempSync(join(tmpdir(), 'melodex-iconset-'));
  try {
    const named = `${iconset}/icon.iconset`;
    mkdirSync(named);
    for (const slot of ICNS_SLOTS) {
      writeFileSync(join(named, slot.name), await resizePng(master, slot.size));
    }
    execFileSync('iconutil', ['-c', 'icns', named, '-o', dest], { stdio: 'inherit' });
  } finally {
    rmSync(iconset, { recursive: true, force: true });
  }
}

async function renderSvg(inner: string, size = MASTER_SIZE): Promise<Buffer> {
  return sharp(svgBuffer(inner, size)).png().toBuffer();
}

async function extractMark(): Promise<{ mark: Buffer; left: number; top: number }> {
  const { data, info } = await sharp(SOURCE).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  knockOutWhite(data);

  const trimmed = sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 }
  }).trim({ threshold: 0 });

  const trimmedMeta = await trimmed.metadata();
  const markWidth = trimmedMeta.width ?? info.width;
  const markHeight = trimmedMeta.height ?? info.height;
  const inner = Math.round(MASTER_SIZE * (1 - PAD_RATIO * 2));
  const scale = Math.min(inner / markWidth, inner / markHeight);
  const drawWidth = Math.max(1, Math.round(markWidth * scale));
  const drawHeight = Math.max(1, Math.round(markHeight * scale));

  const mark = await trimmed
    .resize(drawWidth, drawHeight, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toBuffer();

  return {
    mark,
    left: Math.round((MASTER_SIZE - drawWidth) / 2),
    top: Math.round((MASTER_SIZE - drawHeight) / 2)
  };
}

async function buildFullBleed(mark: Buffer, left: number, top: number): Promise<Buffer> {
  const background = await renderSvg(`
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${GRADIENT_TOP}"/>
        <stop offset="100%" stop-color="${GRADIENT_BOTTOM}"/>
      </linearGradient>
    </defs>
    <rect width="${MASTER_SIZE}" height="${MASTER_SIZE}" fill="url(#g)"/>
  `);

  return sharp(background)
    .composite([{ input: mark, left, top }])
    .png()
    .toBuffer();
}

async function buildDockIcon(fullBleed: Buffer): Promise<Buffer> {
  const inner = Math.round(MASTER_SIZE * DOCK_SCALE);
  const offset = Math.round((MASTER_SIZE - inner) / 2);
  const rx = Math.round(inner * SQUIRCLE_RX_RATIO);

  const scaled = await sharp(fullBleed)
    .resize(inner, inner, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toBuffer();

  const mask = await renderSvg(
    `<rect width="${inner}" height="${inner}" rx="${rx}" ry="${rx}" fill="#fff"/>`,
    inner
  );
  const rounded = await sharp(scaled)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();

  const highlight = await renderSvg(
    `<rect x="2" y="2" width="${inner - 4}" height="${inner - 4}"
      rx="${Math.max(0, rx - 2)}" ry="${Math.max(0, rx - 2)}"
      fill="none" stroke="#000000" stroke-opacity="0.08" stroke-width="2"/>`,
    inner
  );
  const withHighlight = await sharp(rounded)
    .composite([{ input: highlight, blend: 'over' }])
    .png()
    .toBuffer();

  return sharp({
    create: {
      width: MASTER_SIZE,
      height: MASTER_SIZE,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    }
  })
    .composite([{ input: withHighlight, left: offset, top: offset }])
    .png()
    .toBuffer();
}

async function main(): Promise<void> {
  const { mark, left, top } = await extractMark();
  const master = await buildFullBleed(mark, left, top);
  const dockIcon = await buildDockIcon(master);

  mkdirSync(OUT_DIR, { recursive: true });
  const pngPath = join(OUT_DIR, 'icon.png');
  const dockPath = join(OUT_DIR, 'dock-icon.png');
  const icoPath = join(OUT_DIR, 'icon.ico');
  const icnsPath = join(OUT_DIR, 'icon.icns');
  writeFileSync(pngPath, master);
  writeFileSync(dockPath, dockIcon);

  const icoImages = [];
  for (const size of ICO_SIZES) {
    icoImages.push({ width: size, png: await resizePng(master, size) });
  }
  writeFileSync(icoPath, pngsToIco(icoImages));

  if (process.platform === 'darwin') {
    await writeIcns(master, icnsPath);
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
