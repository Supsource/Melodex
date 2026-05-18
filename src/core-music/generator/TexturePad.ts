import type { SongIntent, SectionHarmonyPlan, PhraseNote } from '../types';

export function generateTexturePad(
  bars: number,
  sectionEnergy: number,
  harmonicPlan: SectionHarmonyPlan,
  intent: SongIntent,
  seed: string,
): PhraseNote[] {
  const notes: PhraseNote[] = [];
  if (sectionEnergy < 0.2) return notes;

  for (let bar = 0; bar < bars; bar++) {
    const chord = harmonicPlan.progression.chords[bar];
    if (!chord) continue;

    const beatOffset = bar * 4;
    const root = chord.rootMidi + 24;
    const third = chord.chordNotes[1] ?? root + 4;
    const fifth = chord.chordNotes[2] ?? root + 7;

    notes.push({
      pitch: root,
      startBeat: beatOffset,
      duration: 3.5,
      velocity: 0.35 + sectionEnergy * 0.25,
    });
    notes.push({
      pitch: third,
      startBeat: beatOffset,
      duration: 3.5,
      velocity: 0.3 + sectionEnergy * 0.2,
    });
    if (sectionEnergy > 0.5) {
      notes.push({
        pitch: fifth,
        startBeat: beatOffset,
        duration: 3.5,
        velocity: 0.3 + sectionEnergy * 0.2,
      });
    }
  }

  return notes;
}
