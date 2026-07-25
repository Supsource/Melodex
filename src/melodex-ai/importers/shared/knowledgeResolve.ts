import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type { InstrumentId, TimeSignatureId } from '../../knowledge/primitives/ids';
import { asInstrumentId, asTimeSignatureId } from '../../knowledge/primitives/ids';
import { MusicalRole } from '../../knowledge/roles/types';
import { InstrumentFamily } from '../../knowledge/instruments/family';

/**
 * Resolve a GM program / percussion channel to a Knowledge instrument id.
 * Never invents instrument definitions—only looks up the catalog.
 */
export function resolveInstrumentId(
  knowledge: KnowledgeRegistry,
  options: {
    midiProgram: number;
    isPercussion: boolean;
    /** Preferred fallback when program is not in the catalog (must exist in knowledge). */
    fallbackInstrumentId?: InstrumentId;
  }
): InstrumentId | null {
  if (options.isPercussion) {
    const kit = knowledge.listInstruments({ isPercussion: true })[0];
    if (kit) return kit.id;
  }

  const instruments = knowledge.listInstruments();
  const exact = instruments.find(
    (i) => !i.isPercussion && i.midiProgram === options.midiProgram
  );
  if (exact) return exact.id;

  if (options.fallbackInstrumentId) {
    const fb = knowledge.getInstrument(options.fallbackInstrumentId);
    if (fb) return fb.id;
  }

  return null;
}

/**
 * Map instrument family (from knowledge) to a default musical role.
 */
export function defaultRoleForInstrument(
  knowledge: KnowledgeRegistry,
  instrumentId: InstrumentId | null
): MusicalRole {
  if (!instrumentId) return MusicalRole.Other;
  const inst = knowledge.getInstrument(instrumentId);
  if (!inst) return MusicalRole.Other;
  if (inst.isPercussion) return MusicalRole.Drums;

  switch (inst.family) {
    case InstrumentFamily.Piano:
    case InstrumentFamily.Organ:
    case InstrumentFamily.Guitar:
    case InstrumentFamily.ChromaticPercussion:
      return MusicalRole.Harmony;
    case InstrumentFamily.Bass:
      return MusicalRole.Bass;
    case InstrumentFamily.Strings:
    case InstrumentFamily.Ensemble:
    case InstrumentFamily.Brass:
    case InstrumentFamily.Reed:
    case InstrumentFamily.Pipe:
    case InstrumentFamily.SynthLead:
      return MusicalRole.Lead;
    case InstrumentFamily.SynthPad:
      return MusicalRole.Pad;
    case InstrumentFamily.SynthEffects:
    case InstrumentFamily.SoundEffects:
      return MusicalRole.FX;
    case InstrumentFamily.Percussion:
      return MusicalRole.Drums;
    default:
      return MusicalRole.Other;
  }
}

/**
 * Resolve meter to a Knowledge time-signature id, preferring catalog matches.
 */
export function resolveTimeSignatureId(
  knowledge: KnowledgeRegistry,
  numerator: number,
  denominator: number
): TimeSignatureId {
  const match = knowledge
    .listTimeSignatures()
    .find((ts) => ts.numerator === numerator && ts.denominator === denominator);
  if (match) return match.id;
  return asTimeSignatureId(`time_signature.${numerator}_${denominator}`);
}

/** Well-known piano fallback used by piano-centric datasets (must exist in GM pack). */
export const KNOWN_PIANO_GRAND_ID = asInstrumentId('instrument.piano.grand');
