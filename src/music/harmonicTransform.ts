/**
 * ≤10 progression presets per genre + deterministic harmonic transforms:
 * slash inversions, 7/9/13 extensions, tritone substitutes, secondary dominants,
 * diminished passing chords, optional half-bar (2 chords per bar) pacing.
 */

import type { ArrangementSection } from '../common/types';
import type { MusicStyle } from '../common/types';
import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';

/** Local copy — avoid import cycle with `productionMidi`. */
const SYM_NOTE_TO_SEMITONE: Record<string, number> = {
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

const SYM_NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

function symSplitSlash(symbol: string): { main: string; bass?: string } {
  const trimmed = symbol.trim();
  const idx = trimmed.lastIndexOf('/');
  if (idx <= 0) return { main: trimmed };
  const bassPart = trimmed.slice(idx + 1).trim();
  if (!/^[A-G](?:#|b)?$/i.test(bassPart)) return { main: trimmed };
  return { main: trimmed.slice(0, idx).trim(), bass: bassPart };
}

function symNormNote(token: string): string {
  const t = token.trim();
  return t.length ? t[0]!.toUpperCase() + t.slice(1) : 'C';
}

function symParseChordRoot(symbol: string): string {
  const { main } = symSplitSlash(symbol);
  const m = main.match(/^([A-G](?:#|b)?)/i);
  return m ? symNormNote(m[1] ?? 'C') : 'C';
}

function symTransposeRoot(rootToken: string, semitones: number): string {
  const name = symNormNote(rootToken);
  const pc = SYM_NOTE_TO_SEMITONE[name];
  if (pc === undefined) return rootToken;
  const next = (pc + semitones + 120) % 12;
  return SYM_NOTE_NAMES[next] ?? 'C';
}

function symTransposeChord(symbol: string, semis: number): string {
  const { main, bass } = symSplitSlash(symbol);
  const mm = main.match(/^([A-G](?:#|b)?)(.*)$/i);
  if (!mm) return symbol;
  const newRoot = symTransposeRoot(mm[1] ?? 'C', semis);
  const body = mm[2] ?? '';
  const left = `${newRoot}${body}`;
  if (!bass) return left;
  return `${left}/${symTransposeRoot(bass, semis)}`;
}

/** Flat names for harmonic transforms (readable dominants/passing chords). */
const PC_TO_NAME: readonly string[] = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'Gb',
  'G',
  'Ab',
  'A',
  'Bb',
  'B'
] as const;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function normRoot(tok: string): string {
  const t = tok.trim();
  return t.length ? (t[0]!.toUpperCase() + t.slice(1)) as string : 'C';
}

/** Presets: each style capped at ≤10 loops. */
export const SYMBOLIC_PROGRESSION_PRESETS: Record<string, readonly (readonly string[])[]> = {
  lofi: [
    ['Am9', 'Dm9', 'G13', 'Cmaj9'],
    ['Am7', 'Em7', 'Fmaj7', 'G13'],
    ['Dm9', 'G13', 'Cmaj9', 'Am7'],
    ['Am7', 'Dm7', 'G7', 'Cmaj7'],
    ['Fm7', 'Bb7', 'Ebmaj7', 'Dm7']
  ],
  ambient: [['Am9', 'Fmaj7', 'Cmaj7', 'Gsus4'], ['Dm9', 'G13', 'Cmaj9'], ['Cm7', 'Abmaj7', 'Ebmaj7']],
  hiphop: [['Am7', 'Fmaj7', 'Cmaj7', 'G7'], ['Dm7', 'G7', 'Cmaj7'], ['Em9', 'Cmaj9', 'G13']],
  cinematic: [['Am', 'F', 'C', 'G'], ['Dm', 'Bb', 'F'], ['Em', 'C', 'G']],
  edm: [['Am', 'F', 'C', 'G'], ['Dm', 'Am', 'Bb'], ['Em', 'C', 'G']],
  jazz: [['Dm7', 'G7', 'Cmaj7', 'Am7'], ['Am9', 'D13', 'Gmaj9', 'Cmaj9']],
  bollywood: [['Am', 'F', 'C', 'G'], ['Em', 'C', 'Dm'], ['Dm', 'Bb', 'F']],
  rock: [['Am', 'G', 'F'], ['C', 'G', 'Am'], ['Dm', 'C', 'Bb']],
  world: [['Am7', 'Dm7', 'Em7'], ['Dm7', 'Gm7', 'C7']]
};

function presetPool(style: MusicStyle | string): readonly (readonly string[])[] {
  return (
    (SYMBOLIC_PROGRESSION_PRESETS[style] ??
      SYMBOLIC_PROGRESSION_PRESETS.lofi) as readonly (readonly string[])[]
  );
}

export function pickSymbolicPresetProgression(
  tonic: string,
  token: string,
  style: MusicStyle | string,
  discriminator = 'pst'
): string[] {
  const pool = presetPool(style);
  const ix =
    Math.floor(deterministicUnit(`${token}:${discriminator}:p`) * pool.length) % Math.max(pool.length, 1);
  const choice = pool[ix] ?? pool[0]!;
  const tonicLetterRaw = tonic.trim().split(/\s+/)[0] ?? 'A';
  /** Strip non-note junk from keys like \"A Minor\" → \"A\" */
  const tonicLetterMatch = tonicLetterRaw.match(/^([A-G](?:#|b)?)/i);
  const tonicLetter = tonicLetterMatch?.[1] ?? 'A';
  const referenceRootPc = SYM_NOTE_TO_SEMITONE[normRoot(tonicLetter)] ?? 9;
  const fromPc =
    SYM_NOTE_TO_SEMITONE[normRoot(symParseChordRoot((choice[0] ?? 'Am').trim()))] ?? 0;
  const sem = (referenceRootPc - fromPc + 120) % 12;
  return choice.map((s) => symTransposeChord(s, sem));
}

function splitSlash(s: string): { main: string; bass?: string } {
  const t = s.trim();
  const i = t.lastIndexOf('/');
  if (i <= 0) return { main: t };
  const bass = t.slice(i + 1).trim();
  if (!/^[A-G](?:#|b)?$/i.test(bass)) return { main: t };
  return { main: t.slice(0, i).trim(), bass };
}

function parseMain(main: string): { rootNorm: string; suffix: string } {
  const m = main.trim().match(/^([A-G](?:#|b)?)(.*)$/i);
  if (!m) return { rootNorm: 'C', suffix: '' };
  return {
    rootNorm: normRoot(m[1] ?? 'C'),
    suffix: (m[2] ?? '').trim()
  };
}

function buildChord(rootNorm: string, suffix: string, bass?: string): string {
  const c = `${rootNorm}${suffix}`;
  return bass ? `${c}/${normRoot(bass)}` : c;
}

function pcName(pc: number): string {
  return PC_TO_NAME[((pc % 12) + 12) % 12]!;
}

/** Dominant root (V of target chord root). */
function domRootNameFor(targetSym: string): string {
  const rPc = SYM_NOTE_TO_SEMITONE[normRoot(symParseChordRoot(targetSym.trim()))] ?? 0;
  return pcName(rPc + 7);
}

function simplifyChord(sym: string, seed: string, p: number): string {
  if (deterministicUnit(`${seed}:sp`) > p) return sym;
  const { main, bass } = splitSlash(sym);
  let { rootNorm, suffix } = parseMain(main);
  suffix = suffix
    .replace(/maj\d*|m\d+|dim7|aug|add\d+|sus\d+/gi, '')
    .replace(/\d+/g, '');
  if (!suffix.length && deterministicUnit(`${seed}:sm`) > 0.48) suffix = 'm';
  else if (/maj/i.test(main) || /major/i.test(main)) suffix = '';
  else if (/^m(?!aj)/i.test(main) || /\bmin\b/i.test(main)) suffix = suffix || 'm';
  return buildChord(rootNorm, suffix, bass);
}

function extendChord(sym: string, seed: string, p: number): string {
  if (deterministicUnit(`${seed}:ex`) > p) return sym;
  const { main, bass } = splitSlash(sym);
  const { rootNorm, suffix } = parseMain(main);
  const suf = suffix.toLowerCase();
  if (/13/.test(suf) || /\b(m9|m11|maj9)\b/.test(suf)) return sym;
  if (/^m/.test(suf + main) || /^\bm(?![a])/i.test(main)) {
    const next = suf.includes('7') || /\dm7\b/i.test(sym) ? 'm9' : 'm7';
    return buildChord(rootNorm, next, bass);
  }
  if (/maj/.test(sym)) return buildChord(rootNorm, deterministicUnit(`${seed}:mj`) > 0.5 ? 'maj9' : 'maj13', bass);
  if (/\d/.test(sym) && /\b7\b/.test(sym) && !/(maj|m)7/i.test(sym)) {
    const ext = deterministicUnit(`${seed}:d`) > 0.5 ? '9' : '13';
    return buildChord(rootNorm, `${suf.includes('13') ? suf : suf + ext}`.replace(/77/g, '7'), bass);
  }
  if (!/\d/.test(sym)) {
    const ext = suf.includes('m') || /^m(?![a])/i.test(main) ? 'm9' : deterministicUnit(`${seed}:tr`) > 0.55 ? 'maj9' : '9';
    return buildChord(rootNorm, ext, bass);
  }
  return sym;
}

function isLikelyDom7(sym: string): boolean {
  const { main } = splitSlash(sym);
  const suf = parseMain(main).suffix.toLowerCase();
  /** bare 9/13 imply extensions on dominant-ish function */
  if (/^[^m]*(9|13)(?!m)/i.test(main) && !/maj/i.test(main)) return true;
  return /\d/.test(sym) && /(^|[^a-z])7($|[^\d])/i.test(suf) && !/^m\d/i.test(main) && !/maj/i.test(sym);
}

function maybeTritoneSub(sym: string, seed: string, threshold: number): string {
  if (!isLikelyDom7(sym) || deterministicUnit(`${seed}:tts`) > threshold) return sym;
  const { main, bass } = splitSlash(sym);
  const { rootNorm, suffix } = parseMain(main);
  const tr = symTransposeRoot(rootNorm, 6);
  return buildChord(tr, suffix, bass ? symTransposeRoot(bass, 6) : undefined);
}

function maybeSlashInvert(sym: string, seed: string, threshold: number): string {
  if (splitSlash(sym).bass || deterministicUnit(`${seed}:bv`) > threshold) return sym;
  const { main } = splitSlash(sym);
  const { rootNorm, suffix } = parseMain(main);
  const rPc = SYM_NOTE_TO_SEMITONE[rootNorm] ?? 0;
  const pick = deterministicRange(`${seed}:iv`, 0, 4);
  const off = pick <= 1 ? 3 : pick === 2 ? 4 : 7;
  return buildChord(rootNorm, suffix, pcName(rPc + off));
}

function insertSecondaries(
  chords: readonly string[],
  seed: string,
  strength: number,
  arrangementSection: ArrangementSection
): string[] {
  const n = chords.length;
  /** Chorus / build: dominant tension toward transitions more often */
  const secGateBoost = arrangementSection === 'chorus' || arrangementSection === 'build' ? 0.72 : 0.54;
  if (n <= 1 || deterministicUnit(`${seed}:sec`) > strength * secGateBoost + 0.08) return [...chords];
  const v7GateBoost = arrangementSection === 'chorus' || arrangementSection === 'build' ? 0.62 : 0.48;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const cur = chords[i]!;
    const nxt = chords[(i + 1) % n]!;
    out.push(cur);
    if (deterministicUnit(`${seed}:v7:${i}`) < strength * v7GateBoost + 0.06) {
      const dr = domRootNameFor(nxt);
      out.push(`${dr}7`);
    }
  }
  return out;
}

function insertDimPasses(
  chords: readonly string[],
  seed: string,
  strength: number,
  arrangementSection: ArrangementSection
): string[] {
  const n = chords.length;
  const dpGate = arrangementSection === 'chorus' || arrangementSection === 'build' ? 0.38 : 0.48;
  if (n <= 1 || deterministicUnit(`${seed}:dp`) > strength * dpGate + 0.06) return [...chords];
  const dimGateBoost = arrangementSection === 'chorus' || arrangementSection === 'build' ? 0.42 : 0.34;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const cur = chords[i]!;
    const nxt = chords[(i + 1) % n]!;
    out.push(cur);
    if (deterministicUnit(`${seed}:di:${i}`) < dimGateBoost * strength + 0.06) {
      const step = deterministicUnit(`${seed}:ds:${i}`) > 0.52 ? -1 : -3;
      const rp = symTransposeRoot(symParseChordRoot(nxt), step);
      out.push(`${rp}dim7`);
    }
  }
  return out;
}

/** Pivot + harmonic push chord per harmonic slot (doubled pacing). */
export function expandHalfBarRhythm(chords: readonly string[], seed: string, strength: number): string[] {
  const n = chords.length;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = chords[i]!;
    const b = chords[(i + 1) % n]!;
    out.push(a);
    const gate = deterministicUnit(`${seed}:${i}`);
    if (gate < strength * 0.74 + 0.1) {
      out.push(`${domRootNameFor(b)}7`);
    } else if (gate < strength * 0.88) {
      out.push(`${symTransposeRoot(symParseChordRoot(b), gate > strength * 0.8 ? -1 : -2)}dim7`);
    } else {
      out.push(`${symTransposeRoot(symParseChordRoot(a), deterministicUnit(`${seed}:st:${i}`) > 0.53 ? -5 : -7)}m7`);
    }
  }
  return out;
}

export function sectionTransformStrength(sec: ArrangementSection): number {
  switch (sec) {
    case 'intro':
      return 0.13;
    case 'outro':
    case 'break':
      return 0.21;
    case 'verse':
      return 0.44;
    case 'bridge':
      return 0.55;
    case 'build':
      return 0.72;
    case 'chorus':
      return 0.93;
    default:
      return 0.41;
  }
}

export interface HarmonicTransformInput {
  base: readonly string[];
  section: ArrangementSection;
  tonic: string;
  isMinor: boolean;
  seed: string;
  allowTransforms?: boolean;
}

export interface HarmonicTransformResult {
  progression: string[];
  slotsPerBar: 1 | 2;
}

export function fallbackProgressionChord(tonic: string, isMinor: boolean): string[] {
  const tonicLetterMatch = tonic.trim().split(/\s+/)[0]?.match(/^([A-G](?:#|b)?)/i);
  const letter = tonicLetterMatch?.[1] ?? 'A';
  const r = normRoot(letter);
  return [isMinor ? `${r}m7` : `${r}maj7`];
}

export function applySectionHarmonicTransforms(input: HarmonicTransformInput): HarmonicTransformResult {
  let work = [...input.base].filter((t) => t.trim().length > 0);
  if (!work.length) work = fallbackProgressionChord(input.tonic, input.isMinor);

  if (input.allowTransforms === false) {
    return { progression: work, slotsPerBar: 1 };
  }

  const sd = `${input.seed}:ht:${input.section}`;
  const str = sectionTransformStrength(input.section);

  if (input.section === 'intro' || input.section === 'break' || input.section === 'outro') {
    work = work.map((c, i) => simplifyChord(c, `${sd}:sim:${i}`, clamp01(str + (input.section === 'intro' ? 0.16 : 0.08))));
  }

  const extGate = clamp01(str * (input.section === 'chorus' || input.section === 'build' ? 1.02 : 0.78));
  work = work.map((c, i) => extendChord(c, `${sd}:xc:${i}`, extGate + 0.04));

  work = work.map((c, i) => maybeTritoneSub(c, `${sd}:tt:${i}`, clamp01(str * 0.92 + 0.04)));

  work = insertSecondaries(work, `${sd}:sd`, str, input.section);
  work = insertDimPasses(work, `${sd}:dims`, str, input.section);

  if (str >= 0.28) work = work.map((c, i) => maybeSlashInvert(c, `${sd}:sl:${i}`, clamp01(str * 0.92)));

  let slots: 1 | 2 = 1;
  const chorusFamily = input.section === 'chorus' || input.section === 'build';
  const chorusDoubleRoll = deterministicUnit(`${sd}:hbr-ch`);
  /** Chorus/build: reliably allow half-bar harmonic grid at musical peaks. */
  const wantDoubledHarmonic =
    chorusFamily && chorusDoubleRoll < clamp01(str * 0.94 + 0.05)
      ? true
      : !chorusFamily && str >= 0.46 && deterministicUnit(`${sd}:hbr`) < str * 0.75 + 0.07;
  if (wantDoubledHarmonic) {
    work = expandHalfBarRhythm(work, `${sd}:exp`, clamp01(str + (chorusFamily ? 0.14 : 0)));
    slots = 2;
  }

  if (!work.length) work = fallbackProgressionChord(input.tonic, input.isMinor);

  return { progression: work, slotsPerBar: slots };
}
