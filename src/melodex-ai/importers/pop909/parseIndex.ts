import JSZip from 'jszip';

import type { Pop909IndexRow } from './types';

/**
 * Minimal CSV parser (quoted fields supported).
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

function headerIndex(headers: string[], ...names: string[]): number {
  const lowered = headers.map((h) => h.trim().toLowerCase());
  for (const name of names) {
    const i = lowered.indexOf(name.toLowerCase());
    if (i >= 0) return i;
  }
  throw new Error(`POP909 index missing required column: ${names.join(' | ')}`);
}

function padSongId(raw: string): string {
  const t = raw.trim();
  if (/^\d+$/.test(t)) {
    return t.padStart(3, '0');
  }
  return t;
}

function rowFromCells(
  cells: string[],
  idx: {
    songId: number;
    name: number;
    artist: number;
    modify: number;
    beats: number;
    quavers: number;
  }
): Pop909IndexRow | null {
  if (cells.every((c) => c.trim() === '')) return null;
  const songId = padSongId(cells[idx.songId] ?? '');
  if (!songId) return null;
  return {
    songId,
    name: (cells[idx.name] ?? '').trim(),
    artist: (cells[idx.artist] ?? '').trim(),
    modifyTimes: Number(cells[idx.modify] ?? 0) || 0,
    numBeatsPerMeasure: Number(cells[idx.beats] ?? 4) || 4,
    numQuaversPerBeat: Number(cells[idx.quavers] ?? 2) || 2,
  };
}

function indexFromTable(table: string[][]): Pop909IndexRow[] {
  if (table.length < 2) {
    throw new Error('POP909 index is empty or missing header');
  }
  const headers = table[0]!.map((h) => h.trim());
  const idx = {
    songId: headerIndex(headers, 'song_id', 'id'),
    name: headerIndex(headers, 'name', 'title'),
    artist: headerIndex(headers, 'artist'),
    modify: headerIndex(headers, 'modify_times', 'modify_time'),
    beats: headerIndex(headers, 'num_beats_per_measure', 'beats_per_measure'),
    quavers: headerIndex(headers, 'num_quavers_per_beat', 'quavers_per_beat'),
  };

  const rows: Pop909IndexRow[] = [];
  for (let r = 1; r < table.length; r++) {
    const parsed = rowFromCells(table[r]!, idx);
    if (parsed) rows.push(parsed);
  }
  return rows;
}

/**
 * Parse POP909 `index.csv` (exported or synthetic).
 */
export function parsePop909IndexCsv(text: string): Pop909IndexRow[] {
  return indexFromTable(parseCsv(text.trim()));
}

/**
 * Extract cell values from OOXML sheet XML without DOMParser.
 * Handles `<v>` numerics and inlineStr `<t>` text used by POP909 index.xlsx.
 */
export function parseOoxmlSheetRows(xml: string): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(xml)) !== null) {
    const rowXml = rowMatch[1]!;
    const cells: string[] = [];
    const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowXml)) !== null) {
      const attrs = cellMatch[1] ?? cellMatch[3] ?? '';
      const body = cellMatch[2] ?? '';
      const typeMatch = /\bt="([^"]*)"/.exec(attrs);
      const t = typeMatch?.[1];
      if (t === 'inlineStr') {
        const texts = [...body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gi)].map(
          (m) => decodeXmlEntities(m[1] ?? '')
        );
        cells.push(texts.join(''));
      } else {
        const v = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/i.exec(body);
        cells.push(v ? decodeXmlEntities(v[1] ?? '') : '');
      }
    }
    if (cells.length > 0) {
      rows.push(cells);
    }
  }
  return rows;
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Parse official POP909 `index.xlsx`.
 */
export async function parsePop909IndexXlsx(
  bytes: ArrayBuffer | Uint8Array
): Promise<Pop909IndexRow[]> {
  const zip = await JSZip.loadAsync(bytes);
  const sheetFile = zip.file('xl/worksheets/sheet1.xml');
  if (!sheetFile) {
    throw new Error('POP909 index.xlsx missing xl/worksheets/sheet1.xml');
  }
  const xml = await sheetFile.async('text');
  return indexFromTable(parseOoxmlSheetRows(xml));
}
