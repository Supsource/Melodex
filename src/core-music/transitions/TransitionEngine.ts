import type { SongIntent, SectionIntent, PhraseNote } from '../types';
import { deterministicUnit, deterministicRange, deterministicPick } from '../prng';

export function generateTransitionNotes(
  fromSection: SectionIntent,
  toSection: SectionIntent,
  transitionType: string,
  scale: number[],
  seed: string,
): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const transitionEndBar = toSection.startBar;
  const transitionStartBar = transitionEndBar - 1;

  switch (transitionType) {
    case 'buildup': {
      for (let i = 0; i < 8; i++) {
        const beat = transitionStartBar * 4 + (i / 8) * 4;
        const scaleNote = scale[Math.floor(i / 2) % scale.length] ?? 0;
        const pitch = scaleNote + 60;
        const vel = 0.4 + (i / 8) * 0.5;
        notes.push({ pitch, startBeat: beat, duration: 0.25, velocity: vel });
      }
      break;
    }
    case 'lift': {
      const rootNote = scale[0] ?? 0;
      notes.push({ pitch: rootNote + 60, startBeat: transitionEndBar * 4 - 0.5, duration: 0.5, velocity: 0.6 });
      notes.push({ pitch: rootNote + 64, startBeat: transitionEndBar * 4 - 0.25, duration: 0.25, velocity: 0.7 });
      break;
    }
    case 'breakdown': {
      for (let i = 0; i < 4; i++) {
        const beat = transitionStartBar * 4 + i * 1;
        const scaleNote = scale[i % scale.length] ?? 0;
        const probeNote = 60 + scaleNote + 12;
        notes.push({ pitch: probeNote, startBeat: beat, duration: 0.8, velocity: 0.3 + i * 0.1 });
      }
      break;
    }
    case 'fill': {
      for (let i = 0; i < 4; i++) {
        const beat = transitionEndBar * 4 - 1 + i * 0.25;
        notes.push({ pitch: 36, startBeat: beat, duration: 0.15, velocity: 0.5 + i * 0.1 });
        notes.push({ pitch: 38, startBeat: beat + 0.125, duration: 0.15, velocity: 0.4 + i * 0.1 });
      }
      break;
    }
    case 'drop': {
      notes.push({ pitch: 36, startBeat: transitionEndBar * 4 - 1, duration: 0.5, velocity: 0.9 });
      break;
    }
    case 'cut':
    case 'crossfade':
    default:
      break;
  }

  return notes;
}
