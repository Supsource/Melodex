import type { PhraseNote } from '../types/motif';
import type { Hook, HookSet } from '../types/hook';
import type { SongStructurePlan } from '../types/structurePlan';
import type {
  MotifTransformationType,
  MotifTransformationOptions,
  MotifStructurePlan,
  SectionMotifAssignment,
} from '../types/motifEngine';
import { deterministicUnit } from '../prng';

export class MotifEngine {
  /**
   * Transposes all pitches in a phrase by N semitones.
   */
  public transpose(notes: PhraseNote[], semitones: number): PhraseNote[] {
    return notes.map((n) => ({
      ...n,
      pitch: Math.min(127, Math.max(0, n.pitch + semitones)),
    }));
  }

  /**
   * Inverts pitch intervals around an axis pitch.
   */
  public invert(notes: PhraseNote[], axisPitch?: number): PhraseNote[] {
    if (notes.length === 0) return [];
    const axis = axisPitch ?? notes[0]?.pitch ?? 60;
    return notes.map((n) => ({
      ...n,
      pitch: Math.min(127, Math.max(0, axis - (n.pitch - axis))),
    }));
  }

  /**
   * Reverses note sequence and rhythmic order in time (Retrograde).
   */
  public retrograde(notes: PhraseNote[]): PhraseNote[] {
    if (notes.length === 0) return [];
    const reversedPitches = [...notes.map((n) => n.pitch)].reverse();
    return notes.map((n, i) => ({
      ...n,
      pitch: reversedPitches[i] ?? n.pitch,
    }));
  }

  /**
   * Applies rhythmic variation (augment, diminish, syncopate).
   */
  public rhythmicVariation(notes: PhraseNote[], factor: number = 1.5): PhraseNote[] {
    let currentBeat = notes[0]?.startBeat ?? 0;
    return notes.map((n) => {
      const newDur = Math.max(0.15, Number((n.duration * factor).toFixed(2)));
      const start = Number(currentBeat.toFixed(2));
      currentBeat += newDur;
      return {
        ...n,
        startBeat: start,
        duration: newDur,
      };
    });
  }

  /**
   * Adds ornamentation / passing notes between pitch steps.
   */
  public ornamentation(notes: PhraseNote[], seed: string = 'ornament'): PhraseNote[] {
    const ornamented: PhraseNote[] = [];
    for (let i = 0; i < notes.length; i++) {
      const note = notes[i]!;
      ornamented.push(note);

      if (i < notes.length - 1 && deterministicUnit(`${seed}:orn-${i}`) < 0.3) {
        const nextNote = notes[i + 1]!;
        const midPitch = Math.round((note.pitch + nextNote.pitch) / 2);
        const midBeat = Number((note.startBeat + note.duration * 0.5).toFixed(2));
        ornamented.push({
          pitch: midPitch,
          startBeat: midBeat,
          duration: Number((note.duration * 0.4).toFixed(2)),
          velocity: Math.max(0.2, note.velocity * 0.7),
        });
      }
    }
    return processedSort(ornamented);
  }

  /**
   * Shifts pitches by full octaves (Octave Displacement).
   */
  public octaveDisplacement(notes: PhraseNote[], octaves: number = 1): PhraseNote[] {
    return notes.map((n) => ({
      ...n,
      pitch: Math.min(127, Math.max(0, n.pitch + octaves * 12)),
    }));
  }

  /**
   * Applies a specific transformation type to a Hook object.
   */
  public transformHook(
    hook: Hook,
    transformation: MotifTransformationType,
    options: MotifTransformationOptions = {}
  ): Hook {
    let newMelody = [...hook.melody];
    let newIntervals = [...hook.intervalPattern];
    let newRhythm = [...hook.rhythm];

    switch (transformation) {
      case 'transpose': {
        const semi = options.semitones ?? 2;
        newMelody = this.transpose(newMelody, semi);
        break;
      }
      case 'invert': {
        newMelody = this.invert(newMelody, options.axisPitch);
        newIntervals = newIntervals.map((i) => -i);
        break;
      }
      case 'retrograde': {
        newMelody = this.retrograde(newMelody);
        newIntervals = [...newIntervals].reverse();
        newRhythm = [...newRhythm].reverse();
        break;
      }
      case 'rhythmic_variation': {
        const factor = options.rhythmFactor ?? 1.25;
        newMelody = this.rhythmicVariation(newMelody, factor);
        newRhythm = newRhythm.map((r) => Number((r * factor).toFixed(2)));
        break;
      }
      case 'ornamentation': {
        const seedStr = String(options.seed ?? 'orn');
        newMelody = this.ornamentation(newMelody, seedStr);
        break;
      }
      case 'octave_displacement': {
        const oct = options.octaves ?? 1;
        newMelody = this.octaveDisplacement(newMelody, oct);
        break;
      }
    }

    return {
      id: `${hook.id}_${transformation}`,
      melody: newMelody,
      contour: hook.contour,
      rhythm: newRhythm,
      intervalPattern: newIntervals,
    };
  }

  /**
   * Plans thematic motif assignments across all sections:
   * Target structure: A -> A -> B -> A' (instead of A -> C -> D -> F)
   */
  public buildMotifStructurePlan(
    structure: SongStructurePlan,
    hooks: HookSet
  ): MotifStructurePlan {
    const assignments: SectionMotifAssignment[] = [];
    const mainId = hooks.mainHook.id;
    const subId = hooks.supportingHook.id;
    const counterId = hooks.counterMelody.id;

    let verseCount = 0;
    let chorusCount = 0;

    structure.sections.forEach((sec) => {
      let baseHookId = mainId;
      let transformation: MotifTransformationType | undefined = undefined;
      let label = 'A';

      if (sec.type === 'verse') {
        verseCount++;
        if (verseCount === 1) {
          baseHookId = mainId;
          label = 'A';
        } else if (verseCount === 2) {
          baseHookId = mainId;
          transformation = 'ornamentation';
          label = "A'";
        } else {
          baseHookId = subId;
          label = 'B';
        }
      } else if (sec.type === 'chorus' || sec.type === 'drop') {
        chorusCount++;
        if (chorusCount === 1) {
          baseHookId = mainId;
          label = 'A';
        } else if (sec.isClimax) {
          baseHookId = mainId;
          transformation = 'octave_displacement';
          label = "A''";
        } else {
          baseHookId = mainId;
          transformation = 'rhythmic_variation';
          label = "A'";
        }
      } else if (sec.type === 'bridge' || sec.type === 'break') {
        baseHookId = counterId;
        transformation = 'invert';
        label = 'B';
      } else {
        baseHookId = mainId;
        transformation = 'transpose';
        label = "A'";
      }

      const assignment: SectionMotifAssignment = {
        sectionId: sec.id,
        sectionName: sec.name,
        sectionType: sec.type,
        baseHookId,
        motifLabel: label,
      };
      if (transformation !== undefined) {
        assignment.transformation = transformation;
      }
      assignments.push(assignment);
    });

    const sequenceLabel = assignments.map((a) => a.motifLabel).join(' - ');

    return {
      assignments,
      motifSequenceLabel: sequenceLabel,
    };
  }
}

function processedSort(notes: PhraseNote[]): PhraseNote[] {
  return notes.sort((a, b) => a.startBeat - b.startBeat);
}

export function generateMotifStructurePlan(
  structure: SongStructurePlan,
  hooks: HookSet
): MotifStructurePlan {
  const engine = new MotifEngine();
  return engine.buildMotifStructurePlan(structure, hooks);
}
