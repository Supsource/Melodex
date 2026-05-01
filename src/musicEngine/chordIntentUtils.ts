/**
 * Lightweight chord parsing for harmonic intent — pitch classes only (deterministic downstream use).
 */

const ROOT_NAME_TO_PC: Record<string, number> = {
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
  B: 11
};

/** Letter root pitch class (0–11), or undefined. */
export function parseChordRootPc(symbol: string): number | undefined {
  const s = symbol.trim();
  const m = s.match(/^([A-Ga-g])([#b♯♭]?)/);
  if (!m) {
    return undefined;
  }
  const letter = (m[1] ?? 'C').toUpperCase();
  let acc = (m[2] ?? '').replace('♯', '#').replace('♭', 'b');
  const key = `${letter}${acc}` as keyof typeof ROOT_NAME_TO_PC;
  if (ROOT_NAME_TO_PC[key] !== undefined) {
    return ROOT_NAME_TO_PC[key];
  }
  const letterOnly = letter as keyof typeof ROOT_NAME_TO_PC;
  return ROOT_NAME_TO_PC[letterOnly];
}

function normSym(symbol: string): string {
  return symbol.trim().replace(/♭/g, 'b').replace(/♯/g, '#');
}

/** Estimated chord pitch classes — triad, sus4, 7/maj7/m7, 9 when present in symbol. */
export function chordSymbolToPitchClasses(symbol: string): { rootPc: number; pcs: Set<number> } | undefined {
  const rootPc = parseChordRootPc(symbol);
  if (rootPc === undefined) {
    return undefined;
  }

  const stripped = symbol.trim().replace(/^([A-G][#b♯♭]?)/i, '').trim();
  const rest = stripped.toLowerCase();

  const maj7 = rest.includes('maj7') || rest.includes('maj 7') || /\u03947/.test(rest);
  const minor =
    rest.startsWith('min') ||
    /^m(?!aj)/.test(rest) ||
    rest === 'm' ||
    (/^m\d/.test(rest) && !rest.startsWith('maj'));
  const sus = rest.includes('sus4') || (/sus/.test(rest) && !rest.includes('sus2'));
  const hasNine = rest.includes('9');
  const sevenish = rest.includes('7');

  const pcs = new Set<number>();

  pcs.add(rootPc % 12);
  if (!sus) {
    pcs.add((rootPc + (minor ? 3 : 4)) % 12);
  } else {
    pcs.add((rootPc + 5) % 12);
  }
  pcs.add((rootPc + 7) % 12);

  if (maj7) {
    pcs.add((rootPc + 11) % 12);
  } else if (sevenish) {
    pcs.add((rootPc + 10) % 12);
  }
  if (hasNine) {
    pcs.add((rootPc + 2) % 12);
  }

  return { rootPc: rootPc % 12, pcs };
}

export function pitchClassFromMidi(midi: number): number {
  let m = Math.round(midi) % 12;
  if (m < 0) {
    m += 12;
  }
  return m;
}

export function chordAtGlobalBar(progression: string[], bar1Based: number): string | undefined {
  if (!progression.length) {
    return undefined;
  }
  const idx = (Math.max(1, Math.round(bar1Based)) - 1) % progression.length;
  return progression[idx];
}
