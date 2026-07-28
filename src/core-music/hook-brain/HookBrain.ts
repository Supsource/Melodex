import type { PhraseNote, ContourType } from '../types/motif';
import type { Hook, HookSet, HookBrainInput } from '../types/hook';
import { deterministicPick, deterministicRange } from '../prng';

function parseKeyToTonicAndScale(keyStr?: string): { tonic: number; scale: number[] } {
  const NOTE_MAP: Record<string, number> = {
    'C': 60, 'C#': 61, 'Db': 61, 'D': 62, 'D#': 63, 'Eb': 63,
    'E': 64, 'F': 65, 'F#': 66, 'Gb': 66, 'G': 67, 'G#': 68,
    'Ab': 68, 'A': 69, 'A#': 70, 'Bb': 70, 'B': 71,
  };
  const name = (keyStr ?? 'C Major').trim();
  const isMinor = /minor|min$/i.test(name);
  const rootName = name.replace(/\s+(minor|min|major|maj).*/i, '').trim();
  const tonic = NOTE_MAP[rootName] ?? 60;

  const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
  const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
  const intervals = isMinor ? MINOR_SCALE : MAJOR_SCALE;
  const scale = intervals.map((i) => (tonic + i) % 12);

  return { tonic, scale };
}

function snapToScale(pitch: number, scale: number[]): number {
  if (scale.length === 0) return pitch;
  const pc = ((pitch % 12) + 12) % 12;
  const octave = Math.floor(pitch / 12);
  if (scale.includes(pc)) return pitch;

  let closest = scale[0] ?? 0;
  let minDist = 12;
  for (const s of scale) {
    const dist = Math.min(Math.abs(pc - s), 12 - Math.abs(pc - s));
    if (dist < minDist) {
      minDist = dist;
      closest = s;
    }
  }
  return octave * 12 + closest;
}

const RHYTHM_TEMPLATES: number[][] = [
  [1, 1, 0.5, 0.5, 1],
  [0.5, 0.5, 1, 1, 1],
  [1.5, 0.5, 1, 1],
  [2, 1, 0.5, 0.5],
  [1, 0.5, 0.5, 2],
  [0.5, 1, 0.5, 1, 1],
];

export class HookBrain {
  /**
   * Generates memorable, reusable motifs (Main Hook, Supporting Hook, Counter Melody).
   *
   * CRITICAL: HookBrain NEVER generates an entire song.
   * It only creates reusable Hook objects.
   */
  public generateHooks(input: HookBrainInput = {}): HookSet {
    const seed = `${input.seed ?? Date.now()}:hookbrain`;
    const { tonic, scale } = parseKeyToTonicAndScale(input.key);

    const mainHook = this.createHook('main_hook', tonic + 12, scale, 'arch', `${seed}:main`);
    const supportingHook = this.createHook('supporting_hook', tonic, scale, 'wave', `${seed}:supp`);
    const counterMelody = this.createHook('counter_melody', tonic + 19, scale, 'ascending', `${seed}:counter`);

    return {
      mainHook,
      supportingHook,
      counterMelody,
      allHooks: [mainHook, supportingHook, counterMelody],
    };
  }

  private createHook(
    id: string,
    rootPitch: number,
    scale: number[],
    defaultContour: ContourType,
    token: string
  ): Hook {
    const contours: ContourType[] = ['ascending', 'descending', 'arch', 'wave', 'jagged'];
    const contour = deterministicPick(`${token}:contour`, contours) ?? defaultContour;
    const rhythmTemplate = deterministicPick(`${token}:rhythm`, RHYTHM_TEMPLATES) ?? [1, 1, 1, 1];

    const noteCount = rhythmTemplate.length;
    const intervalPattern: number[] = [0];
    let cumulative = 0;

    const INTERVAL_STEPS = [-5, -3, -2, -1, 1, 2, 3, 4, 5];
    for (let i = 1; i < noteCount; i++) {
      const step = deterministicPick(`${token}:step-${i}`, INTERVAL_STEPS);
      if (Math.abs(cumulative + step) <= 7) {
        intervalPattern.push(step);
        cumulative += step;
      } else {
        const correction = cumulative > 0 ? -2 : 2;
        intervalPattern.push(correction);
        cumulative += correction;
      }
    }

    const melody: PhraseNote[] = [];
    let currentBeat = 0;
    let currentPitch = rootPitch;

    for (let i = 0; i < noteCount; i++) {
      const duration = rhythmTemplate[i] ?? 1;
      const step = intervalPattern[i] ?? 0;
      currentPitch = snapToScale(currentPitch + step, scale);

      const velocity = Number((0.7 + deterministicRange(`${token}:vel-${i}`, -0.1, 0.15)).toFixed(2));
      melody.push({
        pitch: currentPitch,
        startBeat: Number(currentBeat.toFixed(2)),
        duration: Number(duration.toFixed(2)),
        velocity: Math.min(1, Math.max(0.2, velocity)),
      });

      currentBeat += duration;
    }

    return {
      id,
      melody,
      contour,
      rhythm: rhythmTemplate,
      intervalPattern,
    };
  }
}

export function generateHooks(input: HookBrainInput = {}): HookSet {
  const brain = new HookBrain();
  return brain.generateHooks(input);
}
