import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type { InstrumentId } from '../../knowledge/primitives/ids';
import { asInstrumentId } from '../../knowledge/primitives/ids';
import { MusicalRole } from '../../knowledge/roles/types';
import {
  defaultRoleForInstrument,
  resolveInstrumentId,
} from '../shared/knowledgeResolve';

/**
 * Resolve Slakh GM program → Knowledge instrument id.
 * Exact program match first; then GM-family catalog fallbacks (never invents defs).
 */
export function resolveSlakhInstrumentId(
  knowledge: KnowledgeRegistry,
  options: { programNum: number; isDrum: boolean }
): InstrumentId | null {
  if (options.isDrum) {
    return resolveInstrumentId(knowledge, {
      midiProgram: 0,
      isPercussion: true,
    });
  }

  const exact = resolveInstrumentId(knowledge, {
    midiProgram: options.programNum,
    isPercussion: false,
  });
  if (exact) return exact;

  const program = options.programNum;
  const fallbacks: Array<{ min: number; max: number; id: string }> = [
    { min: 0, max: 7, id: 'instrument.piano.grand' },
    { min: 8, max: 15, id: 'instrument.chromatic.vibraphone' },
    { min: 16, max: 23, id: 'instrument.organ.drawbar' },
    { min: 24, max: 26, id: 'instrument.guitar.nylon' },
    { min: 27, max: 29, id: 'instrument.guitar.electric_clean' },
    { min: 30, max: 31, id: 'instrument.guitar.electric_distortion' },
    { min: 32, max: 39, id: 'instrument.bass.electric_finger' },
    { min: 40, max: 47, id: 'instrument.strings.violin' },
    { min: 48, max: 55, id: 'instrument.strings.ensemble' },
    { min: 56, max: 63, id: 'instrument.brass.trumpet' },
    { min: 64, max: 71, id: 'instrument.reed.alto_sax' },
    { min: 72, max: 79, id: 'instrument.pipe.flute' },
    { min: 80, max: 87, id: 'instrument.synth.lead_square' },
    { min: 88, max: 95, id: 'instrument.synth.pad_new_age' },
    { min: 96, max: 103, id: 'instrument.fx.atmosphere' },
  ];

  for (const fb of fallbacks) {
    if (program >= fb.min && program <= fb.max) {
      const id = asInstrumentId(fb.id);
      if (knowledge.getInstrument(id)) return id;
    }
  }

  return null;
}

/**
 * Map Slakh `inst_class` / program name → Melodex musical role.
 */
export function roleForSlakhStem(
  knowledge: KnowledgeRegistry,
  options: {
    instClass: string;
    midiProgramName: string;
    isDrum: boolean;
    instrumentId: InstrumentId | null;
  }
): MusicalRole {
  if (options.isDrum || /drum/i.test(options.instClass)) {
    return MusicalRole.Drums;
  }

  const c = options.instClass.toLowerCase();
  const name = options.midiProgramName.toLowerCase();

  if (c.includes('bass') || name.includes('bass')) return MusicalRole.Bass;
  if (c.includes('pad') || name.includes('pad')) return MusicalRole.Pad;
  if (c.includes('lead') || /lead|solo/.test(name)) return MusicalRole.Lead;
  if (c.includes('guitar')) {
    if (/distortion|overdrive|lead/.test(name)) return MusicalRole.Lead;
    return MusicalRole.Harmony;
  }
  if (c.includes('piano') || c.includes('organ') || c.includes('chromatic')) {
    return MusicalRole.Harmony;
  }
  if (c.includes('string') || c.includes('ensemble')) return MusicalRole.Pad;
  if (c.includes('brass') || c.includes('reed') || c.includes('pipe')) {
    return MusicalRole.Lead;
  }
  if (c.includes('fx') || c.includes('effect') || c.includes('synth effects')) {
    return MusicalRole.FX;
  }
  if (c.includes('perc')) return MusicalRole.Rhythm;

  return defaultRoleForInstrument(knowledge, options.instrumentId);
}

/**
 * Human-facing track label preserving instrument identity.
 * Examples: "Piano", "Distortion Guitar", "Drum Kit", "Electric Bass (finger)"
 */
export function slakhTrackDisplayName(stem: {
  stemId: string;
  midiProgramName: string;
  instClass: string;
  isDrum: boolean;
}): string {
  if (stem.isDrum) {
    return stem.midiProgramName || 'Drums';
  }
  return stem.midiProgramName || stem.instClass || stem.stemId;
}
