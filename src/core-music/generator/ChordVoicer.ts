import type { SongIntent, SectionHarmonyPlan, PhraseNote } from '../types';
import { deterministicUnit, deterministicRange } from '../prng';

export function generateChordVoicing(
  bars: number,
  sectionEnergy: number,
  harmonicPlan: SectionHarmonyPlan,
  intent: SongIntent,
  octave: number,
  seed: string,
): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const density = sectionEnergy > 0.7 ? 'dense' : sectionEnergy > 0.4 ? 'medium' : 'sparse';
  const chordDuration = density === 'sparse' ? 3.5 : density === 'medium' ? 1.5 : 0.9;

  for (let bar = 0; bar < bars; bar++) {
    const chord = harmonicPlan.progression.chords[bar];
    if (!chord) continue;

    const beatOffset = bar * 4;
    const chordPitches = chord.chordNotes.map(n => n + 12 * octave);

    if (density === 'sparse') {
      for (const pitch of chordPitches) {
        notes.push({
          pitch,
          startBeat: beatOffset,
          duration: chordDuration,
          velocity: 0.55 + sectionEnergy * 0.2,
        });
      }
    } else if (density === 'medium') {
      for (const pitch of chordPitches) {
        notes.push({
          pitch,
          startBeat: beatOffset,
          duration: chordDuration,
          velocity: 0.6 + sectionEnergy * 0.2,
        });
      }
      if (sectionEnergy > 0.5) {
        for (const pitch of chordPitches) {
          notes.push({
            pitch,
            startBeat: beatOffset + 2,
            duration: chordDuration,
            velocity: 0.5 + sectionEnergy * 0.15,
          });
        }
      }
    } else {
      const arpStyle = deterministicUnit(`${seed}:arp-${bar}`) < 0.4;
      if (arpStyle) {
        const sorted = [...chordPitches].sort((a, b) => a - b);
        if (sorted.length === 0) continue;
        for (let i = 0; i < 8; i++) {
          const pitch = sorted[i % sorted.length];
          if (pitch === undefined) continue;
          notes.push({
            pitch,
            startBeat: beatOffset + i * 0.5,
            duration: 0.4,
            velocity: 0.6 + sectionEnergy * 0.25 - (i % 2) * 0.1,
          });
        }
      } else {
        for (let half = 0; half < 2; half++) {
          const halfOffset = beatOffset + half * 2;
          for (const pitch of chordPitches) {
            notes.push({
              pitch,
              startBeat: halfOffset,
              duration: 1.8,
              velocity: 0.55 + sectionEnergy * 0.25,
            });
          }
        }
      }
    }
  }

  return notes;
}
