import { asTechniqueId } from '../../primitives/ids';
import { asNormalizedAttribute } from '../../primitives/ranges';
import type { TechniqueDefinition } from '../../techniques/types';
import type { KnowledgeCatalogPack } from '../types';

const n = asNormalizedAttribute;

const TECHNIQUES: readonly TechniqueDefinition[] = [
  { id: asTechniqueId('technique.articulation.staccato'), name: 'Staccato', category: 'articulation', midiExpressible: true, typicalIntensity: n(0.6) },
  { id: asTechniqueId('technique.articulation.legato'), name: 'Legato', category: 'articulation', midiExpressible: true, typicalIntensity: n(0.5) },
  { id: asTechniqueId('technique.articulation.accent'), name: 'Accent', category: 'articulation', midiExpressible: true, typicalIntensity: n(0.7) },
  { id: asTechniqueId('technique.articulation.marcato'), name: 'Marcato', category: 'articulation', midiExpressible: true, typicalIntensity: n(0.75) },
  { id: asTechniqueId('technique.pedal.sustain'), name: 'Sustain Pedal', category: 'pedal', midiExpressible: true, typicalIntensity: n(0.5) },
  { id: asTechniqueId('technique.keyboard.arpeggio'), name: 'Arpeggio', category: 'performance', midiExpressible: true, typicalIntensity: n(0.55) },
  { id: asTechniqueId('technique.keyboard.broken_chords'), name: 'Broken Chords', category: 'performance', midiExpressible: true, typicalIntensity: n(0.5) },
  { id: asTechniqueId('technique.guitar.bend'), name: 'Bend', category: 'performance', midiExpressible: true, typicalIntensity: n(0.65) },
  { id: asTechniqueId('technique.guitar.slide'), name: 'Slide', category: 'performance', midiExpressible: true, typicalIntensity: n(0.55) },
  { id: asTechniqueId('technique.guitar.palm_mute'), name: 'Palm Mute', category: 'performance', midiExpressible: true, typicalIntensity: n(0.6) },
  { id: asTechniqueId('technique.guitar.hammer_on'), name: 'Hammer-on', category: 'performance', midiExpressible: false, typicalIntensity: n(0.5) },
  { id: asTechniqueId('technique.guitar.pull_off'), name: 'Pull-off', category: 'performance', midiExpressible: false, typicalIntensity: n(0.5) },
  { id: asTechniqueId('technique.bowed.pizzicato'), name: 'Pizzicato', category: 'performance', midiExpressible: false, typicalIntensity: n(0.55) },
  { id: asTechniqueId('technique.bowed.tremolo'), name: 'Tremolo', category: 'expression', midiExpressible: false, typicalIntensity: n(0.7) },
  { id: asTechniqueId('technique.brass.fall'), name: 'Fall', category: 'expression', midiExpressible: false, typicalIntensity: n(0.65) },
  { id: asTechniqueId('technique.brass.swell'), name: 'Swell', category: 'expression', midiExpressible: true, typicalIntensity: n(0.6) },
];

/** Core playing techniques / articulations for Melodex AI startup. */
export const TECHNIQUES_CORE_CATALOG: KnowledgeCatalogPack = {
  id: 'catalog.techniques-core',
  version: '1.0.0',
  description: 'Core articulations and performance techniques.',
  techniques: TECHNIQUES,
};
