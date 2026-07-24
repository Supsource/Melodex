import type { ScaleId } from '../primitives/ids';
import type { NormalizedAttribute, Semitones } from '../primitives/ranges';

/**
 * Abstract scale / mode definition as pitch-class intervals from the tonic.
 */
export interface ScaleDefinition {
  id: ScaleId;
  name: string;
  /**
   * Semitone offsets from tonic including `0`, ascending within an octave.
   * Example major: `[0, 2, 4, 5, 7, 9, 11]`.
   */
  intervalsFromTonic: Semitones[];
  /** Related mode / parent scale IDs when applicable. */
  relatedScaleIds?: ScaleId[];
  /**
   * Perceptual brightness bias: `0` = dark, `1` = bright.
   * Guidance for mood / harmony association—not a physical unit.
   */
  brightnessBias?: NormalizedAttribute;
  description?: string;
}
