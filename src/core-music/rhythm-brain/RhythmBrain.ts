import { isChillElectronicGenre } from '../taste/genreFamily';
import type { SongDNA } from '../types/songDNA';
import type { SongStructurePlan, PlannedSection } from '../types/structurePlan';
import type { HookSet } from '../types/hook';
import type {
  RhythmPlan,
  SectionGroovePlan,
  DrumPatternDNA,
  SubdivisionType,
  RhythmIdentity,
} from '../types/rhythmPlan';

export class RhythmBrain {
  /**
   * RhythmBrain determines all groove characteristics for a song:
   * - drum patterns (kick, snare, hihat, openhat, ghost notes)
   * - syncopation (off-beat emphasis)
   * - swing (microtiming offsets)
   * - subdivision (8th, 16th, triplet)
   * - accents (16th-note velocity profiles)
   * - rhythmic motifs (reusable rhythmic patterns)
   *
   * Ensures rhythm evolves between sections (e.g. Verse vs Chorus) while preserving identity.
   */
  public generateRhythmPlan(
    dna: SongDNA,
    structure: SongStructurePlan,
    hooks: HookSet
  ): RhythmPlan {
    const seed = `rhythmbrain-${dna.seed}`;

    // 1. Determine Global Swing & Subdivision based on genre
    const { globalSwing, globalSubdivision } = this.determineGlobalGroove(dna.genre);

    // 2. Build Rhythm Identity (Core Rhythmic Motif & Common Accents)
    const coreMotif = hooks.mainHook.rhythm.length > 0 ? hooks.mainHook.rhythm : [1, 1, 0.5, 0.5, 1];
    const commonAccents = [1, 0.6, 0.85, 0.55, 0.95, 0.6, 0.8, 0.5, 0.9, 0.6, 0.8, 0.55, 0.9, 0.6, 0.8, 0.5];

    const rhythmIdentity: RhythmIdentity = {
      coreMotif,
      commonAccents,
    };

    // 3. Evolve Section Grooves
    const sectionGrooves: SectionGroovePlan[] = structure.sections.map((sec) => {
      return this.planSectionGroove(sec, dna.genre, globalSwing, globalSubdivision, rhythmIdentity, `${seed}:${sec.id}`);
    });

    return {
      genre: dna.genre,
      tempo: dna.tempo,
      globalSubdivision,
      globalSwing,
      sectionGrooves,
      rhythmIdentity,
    };
  }

  private determineGlobalGroove(genre: string): { globalSwing: number; globalSubdivision: SubdivisionType } {
    const g = genre.toLowerCase();
    if (g.includes('lofi') || g.includes('lo-fi')) {
      return { globalSwing: 0.08, globalSubdivision: '16th' };
    }
    if (g.includes('jazz')) {
      return { globalSwing: 0.16, globalSubdivision: 'triplet' };
    }
    if (g.includes('hiphop') || g.includes('hip hop') || g.includes('trap')) {
      return { globalSwing: 0.06, globalSubdivision: '16th' };
    }
    if (g.includes('rock')) {
      return { globalSwing: 0.02, globalSubdivision: '8th' };
    }
    if (g.includes('cinematic') || g.includes('ambient')) {
      return { globalSwing: 0.0, globalSubdivision: '8th' };
    }
    return { globalSwing: 0.0, globalSubdivision: '16th' };
  }

  private planSectionGroove(
    sec: PlannedSection,
    genre: string,
    baseSwing: number,
    baseSubdivision: SubdivisionType,
    identity: RhythmIdentity,
    token: string
  ): SectionGroovePlan {
    const energyNorm = sec.energyTarget / 100;
    const type = sec.type;
    const chill = isChillElectronicGenre(genre);

    let drumPattern: DrumPatternDNA;
    let syncopation = 0.4;
    let evolution = '';
    let subdivision = baseSubdivision;

    if (type === 'verse') {
      drumPattern = {
        kickHits: [0, 6, 10],
        snareHits: [4, 12],
        hihatPositions: [0, 4, 8, 12],
        openhatPositions: [14],
        ghostNotePositions: chill ? [7] : [3, 7],
      };
      syncopation = 0.35;
      evolution = 'Verse groove: Laid-back sparse 8th-note hi-hats with syncopated kick foundation';
    } else if (type === 'pre_chorus' || type === 'build') {
      drumPattern = chill
        ? {
          kickHits: [0, 6, 10],
          snareHits: [4, 12],
          hihatPositions: [0, 4, 8, 12],
          openhatPositions: [14],
          ghostNotePositions: [7],
        }
        : {
          kickHits: [0, 4, 8, 12],
          snareHits: [4, 12],
          hihatPositions: [0, 2, 4, 6, 8, 10, 12, 14],
          openhatPositions: [6, 14],
          ghostNotePositions: [3, 7, 11, 15],
        };
      syncopation = chill ? 0.4 : 0.55;
      evolution = chill
        ? 'Pre-Chorus groove: Keep the bed, lift velocity — do not flood 16th hats'
        : 'Pre-Chorus / Build groove: Accelerated 16th-note hi-hats building tension toward chorus';
      if (!chill) subdivision = '16th';
    } else if (type === 'chorus' || type === 'drop') {
      drumPattern = chill
        ? {
          kickHits: [0, 6, 10],
          snareHits: [4, 12],
          hihatPositions: [0, 4, 8, 12],
          openhatPositions: [14],
          ghostNotePositions: [7],
        }
        : {
          kickHits: [0, 4, 8, 12, 14],
          snareHits: [4, 12],
          hihatPositions: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
          openhatPositions: [2, 6, 10, 14],
          ghostNotePositions: [3, 7, 11, 15],
        };
      syncopation = chill ? 0.42 : 0.75;
      evolution = chill
        ? 'Chorus groove: Same kick/snare grid, slightly fuller hats — supporting, not dominating'
        : 'Chorus / Drop groove: Driving full-energy 16th-note groove with open hi-hat accents';
      if (!chill) subdivision = '16th';
    } else if (type === 'bridge' || type === 'break') {
      drumPattern = {
        kickHits: [0, 10],
        snareHits: [8],
        hihatPositions: [0, 8],
        openhatPositions: [12],
        ghostNotePositions: [5],
      };
      syncopation = 0.45;
      evolution = 'Bridge / Breakdown groove: Half-time breakdown providing contrast before final climax';
    } else {
      drumPattern = {
        kickHits: [0, 8],
        snareHits: [4, 12],
        hihatPositions: [0, 4, 8, 12],
        openhatPositions: [14],
        ghostNotePositions: [7],
      };
      syncopation = 0.3;
      evolution = `${sec.name} groove: Atmospheric intro/outro pulse`;
    }

    const swing = Number((baseSwing + (sec.isClimax ? 0.02 : 0)).toFixed(2));

    const accents = identity.commonAccents.map((acc, i) => {
      const isStrong = i % 4 === 0;
      const mult = isStrong ? 1.0 : energyNorm * 0.4 + 0.6;
      return Number(Math.min(1, Math.max(0.1, acc * mult)).toFixed(2));
    });

    const rhythmicMotif = identity.coreMotif.map((dur) => {
      if (type === 'chorus' && dur > 1) return dur * 0.5;
      return dur;
    });

    return {
      sectionId: sec.id,
      sectionName: sec.name,
      sectionType: sec.type,
      drumPattern,
      syncopation,
      swing,
      subdivision,
      accents,
      rhythmicMotif,
      evolution,
    };
  }
}

export function generateRhythmPlan(
  dna: SongDNA,
  structure: SongStructurePlan,
  hooks: HookSet
): RhythmPlan {
  const brain = new RhythmBrain();
  return brain.generateRhythmPlan(dna, structure, hooks);
}
