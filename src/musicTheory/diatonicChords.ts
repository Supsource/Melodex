import { NOTE_TO_SEMITONE, SCALE_INTERVALS, type ScaleType } from '../music/harmonicContext';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export interface DiatonicChordDef {
  degree: number;
  roman: string;
  /** Short symbol for triad e.g. `Cmaj`, `Dm` */
  symbol: string;
  /** Symbol with seventh for jazz voicing e.g. `Cmaj7`, `G7` */
  symbolWith7: string;
  rootPc: number;
  thirdPc: number;
  fifthPc: number;
  seventhPc: number;
}

function pcName(pc: number): string {
  return NOTE_NAMES[((pc % 12) + 12) % 12] ?? 'C';
}

/** Close voicing: root near `rootMidiHint`, thirds stacked upward. */
export function voiceCloseChordMidis(
  rootPc: number,
  thirdPc: number,
  fifthPc: number,
  seventhPc: number | null,
  rootMidiHint = 60
): number[] {
  let rootMidi = rootMidiHint + (((rootPc - (rootMidiHint % 12)) + 12) % 12);
  if (rootMidi < 52) {
    rootMidi += 12;
  }

  const pcs = [thirdPc, fifthPc, ...(seventhPc !== null ? [seventhPc] : [])];
  const midis: number[] = [rootMidi];
  let prev = rootMidi;

  for (const pc of pcs) {
    let m = rootMidi + ((pc - rootPc + 12) % 12);
    if (m <= prev) {
      m += 12;
    }
    midis.push(m);
    prev = m;
  }

  return midis;
}

function chordSymbols(
  rootPc: number,
  thirdPc: number,
  fifthPc: number,
  seventhPc: number | null
): { triad: string; with7: string } {
  const r = pcName(rootPc);
  const t = (thirdPc - rootPc + 12) % 12;
  const f = (fifthPc - rootPc + 12) % 12;
  const sev =
    seventhPc !== null ? ((seventhPc - rootPc + 12) % 12) : null;

  const isMin = t === 3;
  const isDim = t === 3 && f === 6;
  const isAug = t === 4 && f === 8;

  let triadSym: string;
  if (isDim) {
    triadSym = `${r}dim`;
  } else if (isAug) {
    triadSym = `${r}aug`;
  } else if (isMin) {
    triadSym = `${r}m`;
  } else {
    triadSym = `${r}maj`;
  }

  if (sev === null) {
    return { triad: triadSym, with7: triadSym };
  }

  let with7: string;
  if (isDim && sev === 10) {
    with7 = `${r}m7b5`;
  } else if (!isMin && sev === 11) {
    with7 = `${r}maj7`;
  } else if (!isMin && sev === 10) {
    with7 = `${r}7`;
  } else if (isMin && sev === 10) {
    with7 = `${r}m7`;
  } else {
    with7 = triadSym;
  }

  return { triad: triadSym, with7 };
}

export function getDiatonicChords(tonic: string, scaleType: ScaleType): DiatonicChordDef[] {
  const tonicPc = NOTE_TO_SEMITONE[tonic] ?? 0;
  const intervals: readonly number[] =
    SCALE_INTERVALS[scaleType] ?? SCALE_INTERVALS.major ?? [0, 2, 4, 5, 7, 9, 11];
  const scalePcs = intervals.map((i) => (tonicPc + i) % 12);

  const isMinorMode =
    scaleType === 'minor' || scaleType === 'dorian' || scaleType === 'phrygian';

  const romansMajor = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'] as const;
  const romansMinor = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'] as const;
  const romans = isMinorMode ? romansMinor : romansMajor;

  return Array.from({ length: 7 }, (_, degree) => {
    const rootPc = scalePcs[degree]!;
    const thirdPc = scalePcs[(degree + 2) % 7]!;
    const fifthPc = scalePcs[(degree + 4) % 7]!;
    const seventhPc = scalePcs[(degree + 6) % 7]!;
    const { triad, with7 } = chordSymbols(rootPc, thirdPc, fifthPc, seventhPc);

    return {
      degree,
      roman: romans[degree] ?? '?',
      symbol: triad,
      symbolWith7: with7,
      rootPc,
      thirdPc,
      fifthPc,
      seventhPc
    };
  });
}

/** Map AI / user roman label to scale degree 0–6. */
export function matchRomanToDegree(roman: string, scaleType: ScaleType): number | null {
  const raw = roman.trim();
  const n = raw.replace(/[°º]/g, '°');
  const isMinorMode =
    scaleType === 'minor' || scaleType === 'dorian' || scaleType === 'phrygian';

  if (isMinorMode) {
    const m: [string, number][] = [
      ['i', 0],
      ['ii°', 1],
      ['ii', 1],
      ['III', 2],
      ['iii', 2],
      ['iv', 3],
      ['v', 4],
      ['VI', 5],
      ['vi', 5],
      ['VII', 6],
      ['VII°', 6]
    ];
    const hit = m.find(([k]) => n.toLowerCase() === k.toLowerCase());
    return hit?.[1] ?? null;
  }

  const m: [string, number][] = [
    ['I', 0],
    ['i', 0],
    ['II', 1],
    ['ii', 1],
    ['III', 2],
    ['iii', 2],
    ['IV', 3],
    ['iv', 3],
    ['V', 4],
    ['v', 4],
    ['VI', 5],
    ['vi', 5],
    ['VII°', 6],
    ['vii°', 6],
    ['VII', 6],
    ['vii', 6]
  ];
  const hit = m.find(([k]) => n === k || n.toLowerCase() === k.toLowerCase());
  return hit?.[1] ?? null;
}
