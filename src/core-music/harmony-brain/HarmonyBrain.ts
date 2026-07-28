import type { SongDNA } from '../types/songDNA';
import type { SongStructurePlan } from '../types/structurePlan';
import type { HookSet } from '../types/hook';
import type { SectionHarmonyPlan } from '../types/chord';
import type {
  HarmonyPlan,
  SectionHarmony,
  VoiceLeadingConnection,
} from '../types/harmonyPlan';
import {
  buildProgressionForSection,
} from '../harmony/HarmonicArchitect';

function parseKeyInfo(keyStr: string): { tonic: number; isMinor: boolean } {
  const NOTE_MAP: Record<string, number> = {
    'C': 60, 'C#': 61, 'Db': 61, 'D': 62, 'D#': 63, 'Eb': 63,
    'E': 64, 'F': 65, 'F#': 66, 'Gb': 66, 'G': 67, 'G#': 68,
    'Ab': 68, 'A': 69, 'A#': 70, 'Bb': 70, 'B': 71,
  };
  const name = keyStr.trim();
  const isMinor = /minor|min$/i.test(name);
  const rootName = name.replace(/\s+(minor|min|major|maj).*/i, '').trim();
  const tonic = NOTE_MAP[rootName] ?? 60;
  return { tonic, isMinor };
}

export class HarmonyBrain {
  /**
   * HarmonyBrain consumes SongDNA, SongStructurePlan, and HookSet.
   * Generates harmonic progressions, tension/release profiles, borrowed chords/modal interchange,
   * chord inversions, and voice leading.
   *
   * CRITICAL: HarmonyBrain NEVER generates melody notes.
   */
  public generateHarmonyPlan(
    dna: SongDNA,
    structure: SongStructurePlan,
    hooks: HookSet
  ): HarmonyPlan {
    const { tonic, isMinor } = parseKeyInfo(dna.key);
    const seed = `harmonybrain-${dna.seed}`;

    const sectionHarmonies: SectionHarmony[] = [];
    const voiceLeadingSummary: VoiceLeadingConnection[] = [];
    let modalInterchangeCount = 0;
    let totalTensionSum = 0;
    let totalBarCount = 0;

    let previousChordNotes: number[] | null = null;
    let globalBarCounter = 1;

    for (const sec of structure.sections) {
      const energyNorm = sec.energyTarget / 100;
      const progression = buildProgressionForSection(
        sec.type,
        sec.lengthBars,
        tonic,
        isMinor,
        energyNorm,
        dna.genre,
        `${seed}:${sec.id}`
      );

      const romanNumerals = progression.map((p) => p.chord);
      const borrowedChordsUsed: string[] = [];
      const tensionProfile: number[] = [];
      const releasePoints: number[] = [];
      const inversionsUsed: number[] = [];

      progression.forEach((step, idx) => {
        const barNumber = sec.startBar + idx;

        // Track modal interchange / borrowed chords
        if (step.chord.startsWith('b') || step.chord === 'iv' || step.chord.includes('#')) {
          borrowedChordsUsed.push(step.chord);
          modalInterchangeCount++;
        }

        // Shape tension & release profile
        const phase = sec.lengthBars > 1 ? idx / (sec.lengthBars - 1) : 0.5;
        let tension = step.tension;

        if (sec.role === 'build_up') {
          tension = Math.min(1, tension * 0.7 + phase * 0.4);
        } else if (sec.isClimax) {
          tension = Math.min(1, 0.6 + 0.3 * Math.sin(phase * Math.PI));
        }

        tensionProfile.push(Number(tension.toFixed(2)));
        totalTensionSum += tension;
        totalBarCount++;

        // Release points: resolution to tonic or cadential points at end of phrase
        if (step.chord === 'I' || step.chord === 'i' || (idx === sec.lengthBars - 1 && tension < 0.4)) {
          releasePoints.push(barNumber);
        }

        // Inversion assignment (0 = root, 1 = 1st inv, 2 = 2nd inv)
        let inv = 0;
        if (idx % 2 === 1 && energyNorm > 0.4) inv = 1;
        if (sec.isClimax && idx % 4 === 3) inv = 2;
        inversionsUsed.push(inv);

        // Voice leading connection calculations
        if (previousChordNotes && previousChordNotes.length > 0) {
          const distances = step.chordNotes.map((note, nIdx) => {
            const prevNote = previousChordNotes![nIdx % previousChordNotes!.length]!;
            return Math.abs(note - prevNote);
          });
          const avgDist = distances.reduce((a, b) => a + b, 0) / (distances.length || 1);

          voiceLeadingSummary.push({
            fromBar: globalBarCounter - 1,
            toBar: globalBarCounter,
            voiceDistances: distances,
            averageDistance: Number(avgDist.toFixed(2)),
          });
        }

        previousChordNotes = step.chordNotes;
        globalBarCounter++;
      });

      sectionHarmonies.push({
        sectionId: sec.id,
        sectionName: sec.name,
        chords: progression,
        romanNumerals,
        borrowedChordsUsed: [...new Set(borrowedChordsUsed)],
        tensionProfile,
        releasePoints,
        inversionsUsed,
      });
    }

    // Build fullHarmonicPlans for downstream generators (Bass, Chords, Texture, Melody)
    const fullHarmonicPlans: SectionHarmonyPlan[] = sectionHarmonies.map((sh) => {
      const densityMap = { Sparse: 'sparse', Medium: 'medium', Dense: 'dense' } as const;
      const sec = structure.sections.find((s) => s.id === sh.sectionId);
      const densityKey = sec?.densityTarget ?? 'Medium';

      return {
        sectionId: sh.sectionId,
        progression: {
          romanNumerals: sh.romanNumerals,
          chords: sh.chords,
          key: dna.key,
          tonic,
          isMinor,
        },
        voicingDensity: densityMap[densityKey],
        tensionArc: sh.tensionProfile,
      };
    });

    const avgTension = totalBarCount > 0 ? Number((totalTensionSum / totalBarCount).toFixed(2)) : 0.5;

    return {
      key: dna.key,
      tonic,
      isMinor,
      sections: sectionHarmonies,
      fullHarmonicPlans,
      voiceLeadingSummary,
      modalInterchangeCount,
      averageTension: avgTension,
    };
  }
}

export function generateHarmonyPlan(
  dna: SongDNA,
  structure: SongStructurePlan,
  hooks: HookSet
): HarmonyPlan {
  const brain = new HarmonyBrain();
  return brain.generateHarmonyPlan(dna, structure, hooks);
}
