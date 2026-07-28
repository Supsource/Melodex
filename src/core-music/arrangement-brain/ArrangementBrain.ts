import type { SongDNA } from '../types/songDNA';
import type { SongStructurePlan, PlannedSection } from '../types/structurePlan';
import type {
  ArrangementTimeline,
  SectionArrangement,
} from '../types/arrangementTimeline';

const STANDARD_PALETTE = [
  'Kick',
  'Drums',
  'Bass',
  'Pad',
  'Lead Vocal',
  'Piano',
  'Strings',
  'Guitar',
  'FX',
  'Wide Pads',
];

export class ArrangementBrain {
  /**
   * ArrangementBrain determines instrument entrances, exits, layering, octave doubling,
   * active vs muted instruments per section to MAXIMIZE CONTRAST and create emotional impact.
   *
   * Replaces constant full-instrumentation with dynamic section orchestration:
   * - Verse: Kick, Bass, Pad, Lead Vocal
   * - Pre-Chorus: + Piano
   * - Chorus: + Strings, Guitar, FX, Wide Pads (with Octave Doubling)
   * - Verse 2: Dropped contrast back to sparse instrumentation
   * - Bridge: Drums removed completely
   * - Final Chorus: EVERYTHING returns (Full layering & maximum contrast)
   */
  public generateArrangementTimeline(
    dna: SongDNA,
    structure: SongStructurePlan
  ): ArrangementTimeline {
    const rawPalette = dna.instrumentPalette ?? [];
    const allInstruments: string[] = rawPalette.length > 0
      ? rawPalette.map((inst: any) => typeof inst === 'string' ? inst : String(inst.name || inst.id || 'Instrument'))
      : STANDARD_PALETTE;

    const sectionArrangements: SectionArrangement[] = [];
    let previousActive: string[] = [];

    structure.sections.forEach((sec, idx) => {
      const active = this.determineActiveInstrumentsForSection(sec, idx, structure.sections.length, allInstruments);
      const muted = allInstruments.filter((inst) => !active.includes(inst));

      const entrances = active.filter((inst) => !previousActive.includes(inst));
      const exits = previousActive.filter((inst) => !active.includes(inst));

      const layering = this.determineLayeringInstruments(sec, active);
      const octaveDoubling = this.determineOctaveDoubling(sec, active);

      const changeCount = entrances.length + exits.length;
      const contrastScore = previousActive.length > 0
        ? Number((changeCount / (allInstruments.length || 1)).toFixed(2))
        : 0.5;

      sectionArrangements.push({
        sectionId: sec.id,
        sectionName: sec.name,
        sectionType: sec.type,
        activeInstruments: active,
        mutedInstruments: muted,
        entrances,
        exits,
        layering,
        octaveDoubling,
        contrastScore,
      });

      previousActive = active;
    });

    return {
      songId: dna.id,
      totalSections: structure.sections.length,
      sectionArrangements,
      allInstruments,
      maxContrast: true,
    };
  }

  private determineActiveInstrumentsForSection(
    sec: PlannedSection,
    index: number,
    totalSections: number,
    palette: string[]
  ): string[] {
    const type = sec.type;

    if (type === 'intro') {
      return palette.filter((p) => p.toLowerCase().includes('pad') || p.toLowerCase().includes('vocal') || p.toLowerCase().includes('piano'));
    }

    if (type === 'verse') {
      return palette.filter((p) =>
        p.toLowerCase().includes('kick') ||
        p.toLowerCase().includes('drum') ||
        p.toLowerCase().includes('bass') ||
        p.toLowerCase().includes('pad') ||
        p.toLowerCase().includes('vocal')
      );
    }

    if (type === 'pre_chorus' || type === 'build') {
      return palette.filter((p) =>
        p.toLowerCase().includes('kick') ||
        p.toLowerCase().includes('drum') ||
        p.toLowerCase().includes('bass') ||
        p.toLowerCase().includes('pad') ||
        p.toLowerCase().includes('vocal') ||
        p.toLowerCase().includes('piano')
      );
    }

    if (type === 'chorus' || type === 'drop') {
      return [...palette];
    }

    if (type === 'bridge' || type === 'break') {
      // Bridge: REMOVE DRUMS for dramatic breakdown contrast!
      return palette.filter((p) =>
        !p.toLowerCase().includes('kick') &&
        !p.toLowerCase().includes('drum') &&
        !p.toLowerCase().includes('perc')
      );
    }

    if (type === 'outro') {
      return palette.filter((p) => p.toLowerCase().includes('pad') || p.toLowerCase().includes('piano'));
    }

    return palette.slice(0, Math.max(2, Math.floor(palette.length * 0.6)));
  }

  private determineLayeringInstruments(sec: PlannedSection, active: string[]): string[] {
    if (sec.type === 'chorus' || sec.type === 'drop' || sec.isClimax) {
      return active.filter((inst) =>
        inst.toLowerCase().includes('strings') ||
        inst.toLowerCase().includes('guitar') ||
        inst.toLowerCase().includes('wide') ||
        inst.toLowerCase().includes('fx') ||
        inst.toLowerCase().includes('piano')
      );
    }
    if (sec.type === 'pre_chorus') {
      return active.filter((inst) => inst.toLowerCase().includes('piano'));
    }
    return [];
  }

  private determineOctaveDoubling(sec: PlannedSection, active: string[]): string[] {
    if (sec.isClimax || (sec.type === 'chorus' && sec.energyTarget > 80)) {
      return active.filter((inst) =>
        inst.toLowerCase().includes('vocal') ||
        inst.toLowerCase().includes('lead') ||
        inst.toLowerCase().includes('bass') ||
        inst.toLowerCase().includes('strings')
      );
    }
    return [];
  }
}

export function generateArrangementTimeline(
  dna: SongDNA,
  structure: SongStructurePlan
): ArrangementTimeline {
  const brain = new ArrangementBrain();
  return brain.generateArrangementTimeline(dna, structure);
}
