import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type {
  DiscoverMaestroOptions,
  MaestroDiscoveryResult,
  MaestroMetadataRow,
} from './types';

/**
 * Minimal CSV parser that handles quoted fields (MAESTRO titles may contain commas).
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') {
        rows.push(row);
      }
      row = [];
    } else if (ch === '\r') {
      // ignore
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function headerIndex(headers: string[], name: string): number {
  const i = headers.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  if (i < 0) {
    throw new Error(`MAESTRO CSV missing required column: ${name}`);
  }
  return i;
}

export function parseMaestroMetadataCsv(text: string): MaestroMetadataRow[] {
  const table = parseCsv(text.trim());
  if (table.length < 2) {
    throw new Error('MAESTRO CSV is empty or missing header');
  }
  const headers = table[0]!.map((h) => h.trim());
  const composer = headerIndex(headers, 'canonical_composer');
  const title = headerIndex(headers, 'canonical_title');
  const split = headerIndex(headers, 'split');
  const year = headerIndex(headers, 'year');
  const midi = headerIndex(headers, 'midi_filename');
  const audio = headers.findIndex((h) => h.toLowerCase() === 'audio_filename');
  const duration = headers.findIndex((h) => h.toLowerCase() === 'duration');

  const rows: MaestroMetadataRow[] = [];
  for (let r = 1; r < table.length; r++) {
    const cells = table[r]!;
    if (cells.every((c) => c.trim() === '')) continue;
    const row: MaestroMetadataRow = {
      canonicalComposer: cells[composer]?.trim() ?? '',
      canonicalTitle: cells[title]?.trim() ?? '',
      split: cells[split]?.trim() ?? '',
      year: Number(cells[year] ?? 0),
      midiFilename: cells[midi]?.trim() ?? '',
    };
    if (audio >= 0 && cells[audio]?.trim()) {
      row.audioFilename = cells[audio]!.trim();
    }
    if (duration >= 0 && cells[duration]?.trim()) {
      const d = Number(cells[duration]);
      if (Number.isFinite(d)) row.durationSeconds = d;
    }
    rows.push(row);
  }
  return rows;
}

function detectMetadataCsv(rootDir: string, override?: string): string {
  if (override) {
    const p = join(rootDir, override);
    if (!existsSync(p)) {
      throw new Error(`MAESTRO metadata CSV not found: ${p}`);
    }
    return p;
  }

  const entries = readdirSync(rootDir);
  const preferred = entries
    .filter((name) => /^maestro(-v[\d.]+)?\.csv$/i.test(name))
    .sort()
    .reverse();
  if (preferred[0]) {
    return join(rootDir, preferred[0]);
  }

  throw new Error(
    `No MAESTRO metadata CSV found in ${rootDir} (expected maestro-v*.csv or maestro.csv)`
  );
}

function inferVersionFromCsvName(csvPath: string): string {
  const m = /maestro-v([\d.]+)\.csv$/i.exec(csvPath);
  return m?.[1] ?? 'unknown';
}

/**
 * Locate MAESTRO root metadata and parse the official CSV.
 */
export function discoverMaestroDataset(
  options: DiscoverMaestroOptions
): MaestroDiscoveryResult {
  const rootDir = resolve(options.rootDir);
  if (!existsSync(rootDir) || !statSync(rootDir).isDirectory()) {
    throw new Error(`MAESTRO root directory not found: ${rootDir}`);
  }

  const metadataCsvPath = detectMetadataCsv(rootDir, options.metadataCsvName);
  const text = readFileSync(metadataCsvPath, 'utf8');
  const rows = parseMaestroMetadataCsv(text);

  return {
    rootDir,
    metadataCsvPath,
    datasetVersion: inferVersionFromCsvName(metadataCsvPath),
    rows,
  };
}

/**
 * Resolve a MIDI path relative to the MAESTRO root.
 */
export function resolveMaestroMidiPath(rootDir: string, midiFilename: string): string {
  return join(rootDir, midiFilename);
}

/**
 * Filter metadata rows by split / limit for import.
 */
export function filterMaestroRows(
  rows: readonly MaestroMetadataRow[],
  options: { splits?: readonly string[]; limit?: number }
): MaestroMetadataRow[] {
  let out = [...rows];
  if (options.splits && options.splits.length > 0) {
    const allowed = new Set(options.splits.map((s) => s.toLowerCase()));
    out = out.filter((r) => allowed.has(r.split.toLowerCase()));
  }
  if (options.limit !== undefined && options.limit >= 0) {
    out = out.slice(0, options.limit);
  }
  return out;
}
