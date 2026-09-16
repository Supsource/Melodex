const LETTER_SEMITONE: Record<string, number> = {
  c: 0,
  d: 2,
  e: 4,
  f: 5,
  g: 7,
  a: 9,
  b: 11,
};

const NOTE_RE = /^([a-gA-G])([#b])?([0-8])$/;

export function parseNoteToken(token: string): number | null {
  const match = NOTE_RE.exec(token);
  if (!match) return null;
  const letter = match[1];
  const accidental = match[2];
  const octaveRaw = match[3];
  if (!letter || octaveRaw === undefined) return null;
  const base = LETTER_SEMITONE[letter.toLowerCase()];
  if (base === undefined) return null;
  const offset = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  const octave = Number(octaveRaw);
  const midi = (octave + 1) * 12 + base + offset;
  if (midi < 0 || midi > 127) return null;
  return midi;
}

export function isDrumPitch(midi: number): boolean {
  return midi === 36 || midi === 37 || midi === 38 || midi === 39
    || midi === 42 || midi === 45 || midi === 46 || midi === 47
    || midi === 49 || midi === 50 || midi === 51 || midi === 54;
}
