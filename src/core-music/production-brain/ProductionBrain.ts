import type { SongDNA } from '../types/songDNA';
import type { SongStructurePlan } from '../types/structurePlan';
import type {
  ProductionPlan,
  ProductionTransition,
  ProductionElement,
} from '../types/production';
import type { PhraseNote } from '../types/motif';

export class ProductionBrain {
  /**
   * ProductionBrain plans all production transitions based on SongStructure:
   * - risers
   * - reverse crashes
   * - drum fills
   * - filter sweeps & volume automation
   * - impacts
   * - silence before drops
   * - cymbal swells
   *
   * Planned directly from SongStructurePlan boundaries rather than randomly inserted.
   */
  public generateProductionPlan(
    structure: SongStructurePlan,
    dna?: SongDNA
  ): ProductionPlan {
    const songId = structure.songId;
    const transitions: ProductionTransition[] = [];
    let hasSilenceBeforeDrop = false;
    let totalElementsCount = 0;

    for (const transPlan of structure.transitions) {
      const fromSec = structure.sections.find((s) => s.id === transPlan.fromSectionId);
      const toSec = structure.sections.find((s) => s.id === transPlan.toSectionId);
      if (!fromSec || !toSec) continue;

      const boundaryBar = toSec.startBar;
      const elements: ProductionElement[] = [];

      // 1. Major Drop / Chorus / Climax Transitions
      if (toSec.type === 'chorus' || toSec.type === 'drop' || toSec.isClimax) {
        hasSilenceBeforeDrop = true;

        elements.push({
          id: `silence-${boundaryBar}`,
          type: 'silence_before_drop',
          startBar: boundaryBar - 1,
          durationBars: 0.5,
          silenceBeats: toSec.isClimax ? 2 : 1,
        });

        elements.push({
          id: `riser-${boundaryBar}`,
          type: 'riser',
          startBar: Math.max(1, boundaryBar - 2),
          durationBars: 2,
          notes: this.createRiserNotes(boundaryBar - 2, 2),
        });

        elements.push({
          id: `rev-crash-${boundaryBar}`,
          type: 'reverse_crash',
          startBar: boundaryBar - 1,
          durationBars: 1,
          notes: [
            { pitch: 49, startBeat: (boundaryBar - 1) * 4 + 3, duration: 1.0, velocity: 0.95 },
          ],
        });

        elements.push({
          id: `filter-sweep-${boundaryBar}`,
          type: 'filter_sweep',
          startBar: Math.max(1, boundaryBar - 2),
          durationBars: 2,
          automation: {
            targetParam: 'filterCutoff',
            startVal: 0.15,
            endVal: 1.0,
            curve: 'exponential',
          },
        });

        elements.push({
          id: `impact-${boundaryBar}`,
          type: 'impact',
          startBar: boundaryBar,
          durationBars: 2,
          notes: [
            { pitch: 36, startBeat: (boundaryBar - 1) * 4, duration: 2.0, velocity: 1.0 },
            { pitch: 49, startBeat: (boundaryBar - 1) * 4, duration: 3.0, velocity: 1.0 },
            { pitch: 57, startBeat: (boundaryBar - 1) * 4 + 0.02, duration: 2.5, velocity: 0.9 },
          ],
        });
      }
      // 2. Pre-Chorus / Buildup Transitions
      else if (toSec.type === 'pre_chorus' || toSec.type === 'build') {
        elements.push({
          id: `swell-${boundaryBar}`,
          type: 'cymbal_swell',
          startBar: boundaryBar - 1,
          durationBars: 1,
          notes: [
            { pitch: 51, startBeat: (boundaryBar - 1) * 4 + 2, duration: 2.0, velocity: 0.75 },
          ],
        });

        elements.push({
          id: `fill-${boundaryBar}`,
          type: 'fill',
          startBar: boundaryBar - 1,
          durationBars: 1,
          notes: this.createTomFillNotes(boundaryBar - 1),
        });

        elements.push({
          id: `filter-sweep-${boundaryBar}`,
          type: 'filter_sweep',
          startBar: boundaryBar - 1,
          durationBars: 1,
          automation: {
            targetParam: 'filterCutoff',
            startVal: 0.3,
            endVal: 0.85,
            curve: 'linear',
          },
        });
      }
      // 3. Bridge / Breakdown Transitions
      else if (toSec.type === 'bridge' || toSec.type === 'break') {
        elements.push({
          id: `rev-crash-${boundaryBar}`,
          type: 'reverse_crash',
          startBar: boundaryBar - 1,
          durationBars: 1,
        });

        elements.push({
          id: `impact-soft-${boundaryBar}`,
          type: 'impact',
          startBar: boundaryBar,
          durationBars: 2,
          notes: [
            { pitch: 36, startBeat: (boundaryBar - 1) * 4, duration: 1.5, velocity: 0.6 },
          ],
        });

        elements.push({
          id: `filter-down-${boundaryBar}`,
          type: 'automation',
          startBar: boundaryBar - 1,
          durationBars: 1,
          automation: {
            targetParam: 'filterCutoff',
            startVal: 0.9,
            endVal: 0.3,
            curve: 'logarithmic',
          },
        });
      }
      // 4. Standard Section Transitions
      else {
        elements.push({
          id: `fill-std-${boundaryBar}`,
          type: 'fill',
          startBar: boundaryBar - 1,
          durationBars: 1,
          notes: this.createTomFillNotes(boundaryBar - 1),
        });
      }

      totalElementsCount += elements.length;
      transitions.push({
        id: transPlan.id,
        fromSectionId: transPlan.fromSectionId,
        toSectionId: transPlan.toSectionId,
        boundaryBar,
        transitionType: transPlan.type,
        elements,
      });
    }

    return {
      songId,
      transitions,
      totalElementsCount,
      hasSilenceBeforeDrop,
    };
  }

  private createRiserNotes(startBar: number, durationBars: number): PhraseNote[] {
    const notes: PhraseNote[] = [];
    const totalHits = durationBars * 8;
    const startBeat = (startBar - 1) * 4;

    for (let i = 0; i < totalHits; i++) {
      const phase = i / totalHits;
      const beat = startBeat + i * 0.5;
      notes.push({
        pitch: 38,
        startBeat: Number(beat.toFixed(2)),
        duration: 0.15,
        velocity: Number((0.3 + phase * 0.65).toFixed(2)),
      });
    }
    return notes;
  }

  private createTomFillNotes(startBar: number): PhraseNote[] {
    const notes: PhraseNote[] = [];
    const startBeat = (startBar - 1) * 4 + 2;
    const toms = [47, 45, 43, 41];

    for (let i = 0; i < toms.length; i++) {
      notes.push({
        pitch: toms[i]!,
        startBeat: startBeat + i * 0.5,
        duration: 0.3,
        velocity: 0.7 + i * 0.05,
      });
    }
    return notes;
  }
}

export function generateProductionPlan(
  structure: SongStructurePlan,
  dna?: SongDNA
): ProductionPlan {
  const brain = new ProductionBrain();
  return brain.generateProductionPlan(structure, dna);
}
