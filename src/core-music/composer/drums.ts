/** GM pitches matching GrooveEngine (kick 36, snare 38, hat 42, open 46). */
export const DRUM_MIDI: Record<string, number> = {
  bd: 36,
  sd: 38,
  hh: 42,
  oh: 46,
  cp: 39,
  rim: 37,
  lt: 45,
  mt: 47,
  ht: 50,
  perc: 54,
  crash: 49,
  ride: 51,
};

const DRUM_NAMES = Object.keys(DRUM_MIDI).sort((a, b) => b.length - a.length);

export function matchDrumToken(input: string, start: number): { name: string; midi: number; length: number } | null {
  for (const name of DRUM_NAMES) {
    if (input.startsWith(name, start)) {
      const next = input[start + name.length];
      if (next !== undefined && /[a-zA-Z0-9]/.test(next)) continue;
      const midi = DRUM_MIDI[name];
      if (midi === undefined) continue;
      return { name, midi, length: name.length };
    }
  }
  return null;
}
