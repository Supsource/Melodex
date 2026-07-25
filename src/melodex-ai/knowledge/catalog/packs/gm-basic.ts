import { InstrumentFamily } from '../../instruments/family';
import type { InstrumentDefinition } from '../../instruments/types';
import { asInstrumentId } from '../../primitives/ids';
import type { KnowledgeCatalogPack } from '../types';

function gm(
  id: string,
  name: string,
  family: InstrumentFamily,
  midiProgram: number,
  playable: { min: number; max: number },
  comfortable: { min: number; max: number },
  opts?: Partial<Pick<InstrumentDefinition, 'polyphony' | 'isPercussion' | 'aliases' | 'description'>>
): InstrumentDefinition {
  const base: InstrumentDefinition = {
    id: asInstrumentId(id),
    name,
    family,
    playableRange: playable,
    comfortableRange: comfortable,
    midiProgram,
    polyphony: opts?.polyphony ?? 'unlimited',
    isPercussion: opts?.isPercussion ?? false,
  };
  if (opts?.aliases) {
    base.aliases = opts.aliases;
  }
  if (opts?.description) {
    base.description = opts.description;
  }
  return base;
}

/**
 * Representative General MIDI–aligned instruments for Melodex AI startup.
 * Not a full 128-program dump—composable packs can extend later.
 */
const INSTRUMENTS: readonly InstrumentDefinition[] = [
  gm('instrument.piano.grand', 'Acoustic Grand Piano', InstrumentFamily.Piano, 0, { min: 21, max: 108 }, { min: 36, max: 96 }, { aliases: ['Grand Piano', 'Acoustic Grand'] }),
  gm('instrument.piano.bright', 'Bright Acoustic Piano', InstrumentFamily.Piano, 1, { min: 21, max: 108 }, { min: 36, max: 96 }),
  gm('instrument.piano.electric', 'Electric Piano 1', InstrumentFamily.Piano, 4, { min: 28, max: 103 }, { min: 36, max: 96 }),
  gm('instrument.chromatic.vibraphone', 'Vibraphone', InstrumentFamily.ChromaticPercussion, 11, { min: 53, max: 89 }, { min: 60, max: 84 }),
  gm('instrument.organ.drawbar', 'Drawbar Organ', InstrumentFamily.Organ, 16, { min: 36, max: 96 }, { min: 36, max: 84 }),
  gm('instrument.guitar.nylon', 'Acoustic Guitar (nylon)', InstrumentFamily.Guitar, 24, { min: 40, max: 88 }, { min: 40, max: 76 }),
  gm('instrument.guitar.steel', 'Acoustic Guitar (steel)', InstrumentFamily.Guitar, 25, { min: 40, max: 88 }, { min: 40, max: 76 }),
  gm('instrument.guitar.electric_clean', 'Electric Guitar (clean)', InstrumentFamily.Guitar, 27, { min: 40, max: 88 }, { min: 40, max: 76 }),
  gm('instrument.guitar.electric_distortion', 'Distortion Guitar', InstrumentFamily.Guitar, 30, { min: 40, max: 88 }, { min: 40, max: 76 }),
  gm('instrument.bass.acoustic', 'Acoustic Bass', InstrumentFamily.Bass, 32, { min: 28, max: 67 }, { min: 28, max: 55 }),
  gm('instrument.bass.electric_finger', 'Electric Bass (finger)', InstrumentFamily.Bass, 33, { min: 28, max: 67 }, { min: 28, max: 55 }),
  gm('instrument.bass.electric_pick', 'Electric Bass (pick)', InstrumentFamily.Bass, 34, { min: 28, max: 67 }, { min: 28, max: 55 }),
  gm('instrument.strings.violin', 'Violin', InstrumentFamily.Strings, 40, { min: 55, max: 96 }, { min: 55, max: 88 }, { polyphony: 1 }),
  gm('instrument.strings.viola', 'Viola', InstrumentFamily.Strings, 41, { min: 48, max: 84 }, { min: 48, max: 79 }, { polyphony: 1 }),
  gm('instrument.strings.cello', 'Cello', InstrumentFamily.Strings, 42, { min: 36, max: 76 }, { min: 36, max: 72 }, { polyphony: 1 }),
  gm('instrument.strings.ensemble', 'String Ensemble 1', InstrumentFamily.Ensemble, 48, { min: 36, max: 96 }, { min: 48, max: 84 }),
  gm('instrument.brass.trumpet', 'Trumpet', InstrumentFamily.Brass, 56, { min: 52, max: 88 }, { min: 58, max: 82 }, { polyphony: 1 }),
  gm('instrument.brass.trombone', 'Trombone', InstrumentFamily.Brass, 57, { min: 40, max: 72 }, { min: 46, max: 67 }, { polyphony: 1 }),
  gm('instrument.reed.alto_sax', 'Alto Sax', InstrumentFamily.Reed, 65, { min: 49, max: 81 }, { min: 49, max: 76 }, { polyphony: 1 }),
  gm('instrument.pipe.flute', 'Flute', InstrumentFamily.Pipe, 73, { min: 60, max: 96 }, { min: 60, max: 91 }, { polyphony: 1 }),
  gm('instrument.synth.lead_square', 'Lead 1 (square)', InstrumentFamily.SynthLead, 80, { min: 36, max: 108 }, { min: 48, max: 96 }),
  gm('instrument.synth.pad_new_age', 'Pad 1 (new age)', InstrumentFamily.SynthPad, 88, { min: 36, max: 96 }, { min: 36, max: 84 }),
  gm('instrument.ethnic.sitar', 'Sitar', InstrumentFamily.Ethnic, 104, { min: 48, max: 84 }, { min: 48, max: 76 }),
  gm('instrument.percussion.kit', 'Standard Drum Kit', InstrumentFamily.Percussion, 0, { min: 35, max: 81 }, { min: 35, max: 81 }, { isPercussion: true, polyphony: 'unlimited', description: 'GM drum kit on channel 10; midiProgram is not used for routing.' }),
  gm('instrument.fx.atmosphere', 'FX 4 (atmosphere)', InstrumentFamily.SynthEffects, 99, { min: 36, max: 96 }, { min: 36, max: 84 }),
];

/** Basic GM-aligned instrument pack (composable; not a full GM dump). */
export const GM_BASIC_CATALOG: KnowledgeCatalogPack = {
  id: 'catalog.gm-basic',
  version: '1.0.0',
  description: 'Representative GM-aligned instruments for Melodex AI startup.',
  instruments: INSTRUMENTS,
};
