import type { TechniqueId } from '../primitives/ids';
import type { NormalizedAttribute } from '../primitives/ranges';
import type { TechniqueCategory } from './categories';

/**
 * Controllable parameter on a technique (schema only—no runtime engine).
 *
 * Example: guitar bend depth, tremolo rate, pedal amount.
 */
export interface TechniqueParameterSpec {
  /** Stable parameter key, e.g. `depth`, `rate`, `amount`. */
  key: string;
  label?: string;
  /** Unit hint for consumers, e.g. `semitones`, `hz`, `normalized`. */
  unit?: string;
  /** Inclusive numeric domain when applicable. */
  min?: number;
  max?: number;
  /** Default in the same unit as min/max. */
  defaultValue?: number;
  /**
   * If true, values are expected in `[0, 1]` regardless of min/max display mapping.
   */
  normalized?: boolean;
}

/**
 * Unified playing-technique / articulation / expression definition.
 *
 * One extensible hierarchy covers note articulations (staccato, legato),
 * performance gestures (bend, pizzicato, palm mute), expression (swell, fall),
 * and production-oriented techniques. New entries are new registry IDs—never
 * a closed enum of every technique name.
 *
 * Canonical IDs (immutable, not derived from display names):
 * - `technique.articulation.staccato`
 * - `technique.guitar.palm_mute`
 * - `technique.violin.pizzicato`
 * - `technique.brass.fall`
 *
 * Instrument / family / genre / role support live exclusively as graph edges.
 */
export interface TechniqueDefinition {
  id: TechniqueId;
  name: string;
  category: TechniqueCategory;
  description?: string;

  /**
   * Whether standard MIDI (notes, velocity, CC, pitch bend) can approximate
   * the technique without proprietary extensions.
   */
  midiExpressible?: boolean;

  /** Optional controllable parameters for expressive models. */
  parameters?: TechniqueParameterSpec[];

  /**
   * Typical expressive intensity when the technique is fully applied `[0, 1]`.
   * Guidance only—not a performance instruction.
   */
  typicalIntensity?: NormalizedAttribute;
}
