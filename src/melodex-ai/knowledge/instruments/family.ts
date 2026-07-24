/**
 * High-level instrument family taxonomy owned by the knowledge layer.
 *
 * Aligned with General MIDI family groupings for interoperability, but this
 * enum is independent of any SF2/GM catalog implementation.
 */
export enum InstrumentFamily {
  Piano = 'piano',
  ChromaticPercussion = 'chromatic_percussion',
  Organ = 'organ',
  Guitar = 'guitar',
  Bass = 'bass',
  Strings = 'strings',
  Ensemble = 'ensemble',
  Brass = 'brass',
  Reed = 'reed',
  Pipe = 'pipe',
  SynthLead = 'synth_lead',
  SynthPad = 'synth_pad',
  SynthEffects = 'synth_effects',
  Ethnic = 'ethnic',
  Percussion = 'percussion',
  SoundEffects = 'sound_effects',
  Synth = 'synth',
  Other = 'other',
}
