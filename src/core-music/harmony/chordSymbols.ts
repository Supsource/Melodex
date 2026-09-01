import type { ChordQuality } from '../types';

const ROOT_PC: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

const CHORD_SYMBOL_RE =
  /^([A-G](?:#|b)?)(maj|min|m|dim|aug|sus2|sus4|add)?(\d+)?([#b]\d+)?(?:\/([A-G](?:#|b)?))?$/i;

export interface ParsedChordSymbol {
  symbol: string;
  rootPc: number;
  quality: ChordQuality;
}

function qualityFromTokens(
  qualityToken: string,
  extensionToken: string,
  alterToken: string
): ChordQuality {
  const q = qualityToken.toLowerCase();
  const ext = extensionToken ? Number(extensionToken) : 0;
  const alter = alterToken.toLowerCase();

  if (q === 'dim') {
    return ext === 7 ? 'dim7' : 'dim';
  }
  if (q === 'aug') return 'aug';
  if (q === 'sus2') return 'sus2';
  if (q === 'sus4') return 'sus4';

  const isMinor = q === 'min' || q === 'm';
  const isMajWord = q === 'maj';

  if (alter === '#9') return '7#9';
  if (alter === 'b9') return '7b9';
  if (alter === '#11') return isMajWord ? 'maj7#11' : '7#11';

  if (q === 'add' && ext === 9) return isMinor ? 'madd9' : 'add9';

  if (ext === 13) return '13';
  if (ext === 11) return '11';
  if (ext === 9) {
    if (isMajWord) return 'maj9';
    if (isMinor) return 'm9';
    return '9';
  }
  if (ext === 7) {
    if (isMajWord) return 'maj7';
    if (isMinor) return 'm7';
    return '7';
  }
  if (ext === 6) return isMinor ? 'm6' : '6';

  if (isMinor) return 'min';
  if (isMajWord) return 'maj';
  return 'maj';
}

export function parseChordSymbol(raw: string): ParsedChordSymbol | null {
  const symbol = raw.trim();
  if (!symbol) return null;
  const match = symbol.match(CHORD_SYMBOL_RE);
  if (!match) return null;

  const rootToken = match[1] ?? '';
  const rootKey = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const rootPc = ROOT_PC[rootKey];
  if (rootPc === undefined) return null;

  const quality = qualityFromTokens(match[2] ?? '', match[3] ?? '', match[4] ?? '');
  return { symbol, rootPc, quality };
}

export function parseChordProgression(symbols: string[]):
  | { ok: true; parsed: ParsedChordSymbol[] }
  | { ok: false; reason: string } {
  if (symbols.length === 0) {
    return { ok: false, reason: 'INVALID_CHORD_PROGRESSION: empty progression' };
  }

  const parsed: ParsedChordSymbol[] = [];
  const invalid: string[] = [];
  for (const symbol of symbols) {
    const next = parseChordSymbol(symbol);
    if (!next) {
      invalid.push(symbol);
    } else {
      parsed.push(next);
    }
  }

  if (invalid.length > 0) {
    return {
      ok: false,
      reason: `INVALID_CHORD_PROGRESSION: could not parse ${invalid.map((s) => JSON.stringify(s)).join(', ')}`,
    };
  }

  return { ok: true, parsed };
}
