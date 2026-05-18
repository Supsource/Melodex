import type { SongIntent, SectionHarmonyPlan, PhraseNote } from '../types';
import { deterministicUnit, deterministicRange, deterministicPick } from '../prng';

export function generateBassLine(
  bars: number,
  sectionEnergy: number,
  harmonicPlan: SectionHarmonyPlan,
  intent: SongIntent,
  seed: string,
): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const isActive = sectionEnergy > 0.15;
  if (!isActive) return notes;

  const sectionStartBar = 0;

  for (let bar = 0; bar < bars; bar++) {
    const chord = harmonicPlan.progression.chords[bar];
    if (!chord) continue;

    const root = chord.rootMidi;
    const beatOffset = bar * 4;

    const pattern = sectionEnergy > 0.6 ? 'eighth' : sectionEnergy > 0.3 ? 'half' : 'whole';

    switch (pattern) {
      case 'whole': {
        notes.push({
          pitch: root - 12,
          startBeat: beatOffset,
          duration: 3.5,
          velocity: 0.7 + sectionEnergy * 0.2,
        });
        break;
      }
      case 'half': {
        notes.push({
          pitch: root - 12,
          startBeat: beatOffset,
          duration: 1.5,
          velocity: 0.75 + sectionEnergy * 0.2,
        });
        const hasFifth = deterministicUnit(`${seed}:bass-fifth-${bar}`) < 0.4;
        if (hasFifth) {
          const fifthPitch = root - 5;
          notes.push({
            pitch: fifthPitch,
            startBeat: beatOffset + 2,
            duration: 1.5,
            velocity: 0.65 + sectionEnergy * 0.15,
          });
        } else {
          notes.push({
            pitch: root - 12,
            startBeat: beatOffset + 2,
            duration: 1.5,
            velocity: 0.6 + sectionEnergy * 0.15,
          });
        }
        break;
      }
      case 'eighth': {
        const patternType = deterministicPick(`${seed}:bass-pat-${bar}`, ['root_five', 'walking', 'octave']);
        switch (patternType) {
          case 'root_five': {
            for (let beat = 0; beat < 4; beat++) {
              const isRoot = beat % 2 === 0;
              const pitch = isRoot ? root - 12 : root - 5;
              notes.push({
                pitch,
                startBeat: beatOffset + beat,
                duration: 0.9,
                velocity: 0.7 + sectionEnergy * 0.2,
              });
            }
            break;
          }
          case 'walking': {
            for (let beat = 0; beat < 4; beat++) {
              const step = deterministicPick(`${seed}:walk-${bar}-${beat}`, [-2, -1, 0, 1, 2, 3, 5]);
              const pitch = root - 12 + step;
              notes.push({
                pitch,
                startBeat: beatOffset + beat,
                duration: 0.7 + deterministicUnit(`${seed}:walk-dur-${bar}-${beat}`) * 0.3,
                velocity: 0.65 + sectionEnergy * 0.25,
              });
            }
            break;
          }
          case 'octave': {
            for (let beat = 0; beat < 4; beat += 2) {
              notes.push({
                pitch: root - 12,
                startBeat: beatOffset + beat,
                duration: 0.4,
                velocity: 0.8 + sectionEnergy * 0.15,
              });
              notes.push({
                pitch: root - 12,
                startBeat: beatOffset + beat + 0.5,
                duration: 0.4,
                velocity: 0.6 + sectionEnergy * 0.15,
              });
            }
            break;
          }
        }
        break;
      }
    }
  }

  return notes;
}
