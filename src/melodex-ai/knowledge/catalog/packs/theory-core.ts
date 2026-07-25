import {
  asChordId,
  asIntervalId,
  asKeyId,
  asScaleId,
  asTimeSignatureId,
} from '../../primitives/ids';
import { asNormalizedAttribute } from '../../primitives/ranges';
import {
  ChordQuality,
  HarmonicFunction,
  type ChordDefinition,
} from '../../theory/chord';
import { IntervalQuality, type IntervalDefinition } from '../../theory/interval';
import type { KeyDefinition } from '../../theory/key';
import type { ScaleDefinition } from '../../theory/scale';
import { MeterFeel, type TimeSignatureDefinition } from '../../theory/timeSignature';
import type { KnowledgeCatalogPack } from '../types';

const n = asNormalizedAttribute;

const INTERVALS: readonly IntervalDefinition[] = [
  { id: asIntervalId('interval.P1'), shortName: 'P1', name: 'Perfect Unison', semitones: 0, quality: IntervalQuality.Perfect, diatonicNumber: 1, inversionId: asIntervalId('interval.P8') },
  { id: asIntervalId('interval.m2'), shortName: 'm2', name: 'Minor Second', semitones: 1, quality: IntervalQuality.Minor, diatonicNumber: 2, inversionId: asIntervalId('interval.M7') },
  { id: asIntervalId('interval.M2'), shortName: 'M2', name: 'Major Second', semitones: 2, quality: IntervalQuality.Major, diatonicNumber: 2, inversionId: asIntervalId('interval.m7') },
  { id: asIntervalId('interval.m3'), shortName: 'm3', name: 'Minor Third', semitones: 3, quality: IntervalQuality.Minor, diatonicNumber: 3, inversionId: asIntervalId('interval.M6') },
  { id: asIntervalId('interval.M3'), shortName: 'M3', name: 'Major Third', semitones: 4, quality: IntervalQuality.Major, diatonicNumber: 3, inversionId: asIntervalId('interval.m6') },
  { id: asIntervalId('interval.P4'), shortName: 'P4', name: 'Perfect Fourth', semitones: 5, quality: IntervalQuality.Perfect, diatonicNumber: 4, inversionId: asIntervalId('interval.P5') },
  { id: asIntervalId('interval.A4'), shortName: 'A4', name: 'Augmented Fourth', semitones: 6, quality: IntervalQuality.Augmented, diatonicNumber: 4, inversionId: asIntervalId('interval.d5') },
  { id: asIntervalId('interval.d5'), shortName: 'd5', name: 'Diminished Fifth', semitones: 6, quality: IntervalQuality.Diminished, diatonicNumber: 5, inversionId: asIntervalId('interval.A4') },
  { id: asIntervalId('interval.P5'), shortName: 'P5', name: 'Perfect Fifth', semitones: 7, quality: IntervalQuality.Perfect, diatonicNumber: 5, inversionId: asIntervalId('interval.P4') },
  { id: asIntervalId('interval.m6'), shortName: 'm6', name: 'Minor Sixth', semitones: 8, quality: IntervalQuality.Minor, diatonicNumber: 6, inversionId: asIntervalId('interval.M3') },
  { id: asIntervalId('interval.M6'), shortName: 'M6', name: 'Major Sixth', semitones: 9, quality: IntervalQuality.Major, diatonicNumber: 6, inversionId: asIntervalId('interval.m3') },
  { id: asIntervalId('interval.m7'), shortName: 'm7', name: 'Minor Seventh', semitones: 10, quality: IntervalQuality.Minor, diatonicNumber: 7, inversionId: asIntervalId('interval.M2') },
  { id: asIntervalId('interval.M7'), shortName: 'M7', name: 'Major Seventh', semitones: 11, quality: IntervalQuality.Major, diatonicNumber: 7, inversionId: asIntervalId('interval.m2') },
  { id: asIntervalId('interval.P8'), shortName: 'P8', name: 'Perfect Octave', semitones: 12, quality: IntervalQuality.Perfect, diatonicNumber: 8, inversionId: asIntervalId('interval.P1') },
];

const SCALES: readonly ScaleDefinition[] = [
  { id: asScaleId('scale.major'), name: 'Major', intervalsFromTonic: [0, 2, 4, 5, 7, 9, 11], brightnessBias: n(0.75) },
  { id: asScaleId('scale.natural_minor'), name: 'Natural Minor', intervalsFromTonic: [0, 2, 3, 5, 7, 8, 10], brightnessBias: n(0.35) },
  { id: asScaleId('scale.harmonic_minor'), name: 'Harmonic Minor', intervalsFromTonic: [0, 2, 3, 5, 7, 8, 11], brightnessBias: n(0.4) },
  { id: asScaleId('scale.melodic_minor'), name: 'Melodic Minor', intervalsFromTonic: [0, 2, 3, 5, 7, 9, 11], brightnessBias: n(0.45) },
  { id: asScaleId('scale.dorian'), name: 'Dorian', intervalsFromTonic: [0, 2, 3, 5, 7, 9, 10], brightnessBias: n(0.5) },
  { id: asScaleId('scale.phrygian'), name: 'Phrygian', intervalsFromTonic: [0, 1, 3, 5, 7, 8, 10], brightnessBias: n(0.25) },
  { id: asScaleId('scale.lydian'), name: 'Lydian', intervalsFromTonic: [0, 2, 4, 6, 7, 9, 11], brightnessBias: n(0.85) },
  { id: asScaleId('scale.mixolydian'), name: 'Mixolydian', intervalsFromTonic: [0, 2, 4, 5, 7, 9, 10], brightnessBias: n(0.65) },
  { id: asScaleId('scale.locrian'), name: 'Locrian', intervalsFromTonic: [0, 1, 3, 5, 6, 8, 10], brightnessBias: n(0.15) },
  { id: asScaleId('scale.pentatonic_major'), name: 'Major Pentatonic', intervalsFromTonic: [0, 2, 4, 7, 9], brightnessBias: n(0.7) },
  { id: asScaleId('scale.pentatonic_minor'), name: 'Minor Pentatonic', intervalsFromTonic: [0, 3, 5, 7, 10], brightnessBias: n(0.4) },
];

const CHORDS: readonly ChordDefinition[] = [
  { id: asChordId('chord.maj'), symbol: 'maj', name: 'Major Triad', quality: ChordQuality.Major, intervalsFromRoot: [0, 4, 7], commonFunctions: [HarmonicFunction.Tonic, HarmonicFunction.Subdominant] },
  { id: asChordId('chord.min'), symbol: 'min', name: 'Minor Triad', quality: ChordQuality.Minor, intervalsFromRoot: [0, 3, 7], commonFunctions: [HarmonicFunction.Tonic, HarmonicFunction.Submediant] },
  { id: asChordId('chord.dim'), symbol: 'dim', name: 'Diminished Triad', quality: ChordQuality.Diminished, intervalsFromRoot: [0, 3, 6], commonFunctions: [HarmonicFunction.LeadingTone] },
  { id: asChordId('chord.aug'), symbol: 'aug', name: 'Augmented Triad', quality: ChordQuality.Augmented, intervalsFromRoot: [0, 4, 8], commonFunctions: [HarmonicFunction.Other] },
  { id: asChordId('chord.sus2'), symbol: 'sus2', name: 'Suspended 2', quality: ChordQuality.Suspended, intervalsFromRoot: [0, 2, 7] },
  { id: asChordId('chord.sus4'), symbol: 'sus4', name: 'Suspended 4', quality: ChordQuality.Suspended, intervalsFromRoot: [0, 5, 7] },
  { id: asChordId('chord.power'), symbol: '5', name: 'Power Chord', quality: ChordQuality.Power, intervalsFromRoot: [0, 7] },
  { id: asChordId('chord.maj7'), symbol: 'maj7', name: 'Major Seventh', quality: ChordQuality.Major, intervalsFromRoot: [0, 4, 7, 11], commonFunctions: [HarmonicFunction.Tonic] },
  { id: asChordId('chord.min7'), symbol: 'min7', name: 'Minor Seventh', quality: ChordQuality.Minor, intervalsFromRoot: [0, 3, 7, 10], commonFunctions: [HarmonicFunction.Submediant, HarmonicFunction.Predominant] },
  { id: asChordId('chord.dom7'), symbol: '7', name: 'Dominant Seventh', quality: ChordQuality.Dominant, intervalsFromRoot: [0, 4, 7, 10], commonFunctions: [HarmonicFunction.Dominant] },
  { id: asChordId('chord.m7b5'), symbol: 'm7b5', name: 'Half-Diminished Seventh', quality: ChordQuality.HalfDiminished, intervalsFromRoot: [0, 3, 6, 10], commonFunctions: [HarmonicFunction.LeadingTone, HarmonicFunction.Predominant] },
  { id: asChordId('chord.dim7'), symbol: 'dim7', name: 'Diminished Seventh', quality: ChordQuality.Diminished, intervalsFromRoot: [0, 3, 6, 9], commonFunctions: [HarmonicFunction.LeadingTone] },
];

const KEYS: readonly KeyDefinition[] = [
  { id: asKeyId('key.C_major'), name: 'C Major', tonic: 0, scaleId: asScaleId('scale.major'), relativeKeyId: asKeyId('key.A_minor'), parallelKeyId: asKeyId('key.C_minor') },
  { id: asKeyId('key.A_minor'), name: 'A Minor', tonic: 9, scaleId: asScaleId('scale.natural_minor'), relativeKeyId: asKeyId('key.C_major'), parallelKeyId: asKeyId('key.A_major') },
  { id: asKeyId('key.C_minor'), name: 'C Minor', tonic: 0, scaleId: asScaleId('scale.natural_minor'), parallelKeyId: asKeyId('key.C_major') },
  { id: asKeyId('key.A_major'), name: 'A Major', tonic: 9, scaleId: asScaleId('scale.major'), parallelKeyId: asKeyId('key.A_minor') },
  { id: asKeyId('key.G_major'), name: 'G Major', tonic: 7, scaleId: asScaleId('scale.major') },
  { id: asKeyId('key.F_major'), name: 'F Major', tonic: 5, scaleId: asScaleId('scale.major') },
  { id: asKeyId('key.D_major'), name: 'D Major', tonic: 2, scaleId: asScaleId('scale.major') },
  { id: asKeyId('key.E_minor'), name: 'E Minor', tonic: 4, scaleId: asScaleId('scale.natural_minor') },
  { id: asKeyId('key.D_minor'), name: 'D Minor', tonic: 2, scaleId: asScaleId('scale.natural_minor') },
];

const TIME_SIGNATURES: readonly TimeSignatureDefinition[] = [
  { id: asTimeSignatureId('time_signature.2_4'), numerator: 2, denominator: 4, meterFeel: MeterFeel.Simple, label: '2/4', commonPulseSubdivision: 0.25 },
  { id: asTimeSignatureId('time_signature.3_4'), numerator: 3, denominator: 4, meterFeel: MeterFeel.Simple, label: '3/4', commonPulseSubdivision: 0.25 },
  { id: asTimeSignatureId('time_signature.4_4'), numerator: 4, denominator: 4, meterFeel: MeterFeel.Simple, label: '4/4', commonPulseSubdivision: 0.25 },
  { id: asTimeSignatureId('time_signature.5_4'), numerator: 5, denominator: 4, meterFeel: MeterFeel.Irregular, label: '5/4', commonPulseSubdivision: 0.25 },
  { id: asTimeSignatureId('time_signature.6_8'), numerator: 6, denominator: 8, meterFeel: MeterFeel.Compound, label: '6/8', commonPulseSubdivision: 0.333 },
  { id: asTimeSignatureId('time_signature.7_8'), numerator: 7, denominator: 8, meterFeel: MeterFeel.Irregular, label: '7/8' },
  { id: asTimeSignatureId('time_signature.9_8'), numerator: 9, denominator: 8, meterFeel: MeterFeel.Compound, label: '9/8' },
  { id: asTimeSignatureId('time_signature.12_8'), numerator: 12, denominator: 8, meterFeel: MeterFeel.Compound, label: '12/8' },
];

/** Core theory objects for Melodex AI startup. */
export const THEORY_CORE_CATALOG: KnowledgeCatalogPack = {
  id: 'catalog.theory-core',
  version: '1.0.0',
  description: 'Core intervals, scales, chords, keys, and time signatures.',
  intervals: INTERVALS,
  scales: SCALES,
  chords: CHORDS,
  keys: KEYS,
  timeSignatures: TIME_SIGNATURES,
};
